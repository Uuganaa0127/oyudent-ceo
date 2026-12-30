"""Run with python3 -B -m unittest -v test_server. Uses isolated temporary data, never the office DB."""
import base64
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock
from uuid import uuid4

import server


def key():
    return str(uuid4())


def sample():
    rows = [("teacher", "Instructor", 1, 2, 900000), ("staff", "Coordinator", 1, 16, 25000),
            ("staff", "Assistant", 1, 16, 20000), ("food", "Lunch", 23, 2, 20000),
            ("flight", "Round trip", 1, 1, 1600000), ("hotel", "Hotel nights", 1, 3, 200000),
            ("materials", "Practice kits", 20, 1, 18000)]
    lines = [dict(category=c, name=n, qty=q, factor=f, price=p, currency="MNT", fx=1) for c, n, q, f, p in rows]
    return dict(dept="Сургалт", title="Dental CAD", kind="course", date="2027-05-01", purpose="Hands-on practice",
                location="UB", goal="both", benefit="New clinic contacts", targets=10, paid=20, free=0,
                fee=350000, days=2, overseas=True, lines=lines)


class Wire:
    """Pass real HTTP bytes through BaseHTTPRequestHandler without opening a network port."""
    def __init__(self, payload, local):
        self.request = BytesIO(payload)
        self.response = BytesIO()
        self.local = local

    def makefile(self, *args):
        return self.request

    def sendall(self, chunk):
        self.response.write(chunk)

    def getsockname(self):
        return self.local, 8732

    def settimeout(self, duration):
        pass


class AppTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.srv = SimpleNamespace(db_file=server.initialize(self.directory.name), tls=False, dns="", lan=True,
                                   lan_url="http://192.168.1.5:8732/", server_port=8732, limits=server.RateLimit())
        self.auth = dict(name="Owner", email="owner@example.test", password="Example only 123!")
        self.patcher = mock.patch.object(server, "KDF_ROUNDS", 3500)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)

    def send(self, data=None, path=None, cookie="", remote=False, origin=None, host=None, mime="application/json",
             revision=None):
        ip = "192.168.1.5" if remote else "127.0.0.1"
        host = host or ip + ":8732"
        payload = json.dumps(data).encode() if data is not None else b""
        method = "POST" if data is not None else "GET"
        path = path or ("/api/action" if data is not None else "/api/state")
        tags = [f"{method} {path} HTTP/1.1", "Host: " + host]
        if cookie:
            tags.append("Cookie: " + cookie)
        if revision is not None:
            tags.append("X-Oyudent-Revision: " + str(revision))
        if data is not None:
            tags += ["Content-Type: " + mime, "Content-Length: " + str(len(payload))]
            if origin is None:
                origin = ("https" if self.srv.tls else "http") + "://" + host
            if origin:
                tags.append("Origin: " + origin)
        wire = Wire(("\r\n".join(tags) + "\r\n\r\n").encode() + payload, ip)
        server.Handler(wire, ("192.168.1.24" if remote else ip, 50500), self.srv)
        head, body = wire.response.getvalue().split(b"\r\n\r\n", 1)
        first, *rest = head.decode().split("\r\n")
        headers = dict(line.split(": ", 1) for line in rest)
        self.assertEqual(int(headers["Content-Length"]), len(body))
        if headers["Content-Type"].startswith("application/json"):
            body = json.loads(body)
        return SimpleNamespace(status=int(first.split()[1]), body=body, headers=headers,
                               cookie=headers.get("Set-Cookie", "").split(";")[0])

    def act(self, cookie, action, expected=200, **kw):
        result = self.send(dict(action=action, **kw), cookie=cookie)
        self.assertEqual(result.status, expected, str(result.body))
        self.assertTrue(result.body.get("ok" if expected == 200 else "error"))
        return result

    def state(self, cookie=""):
        return self.send(cookie=cookie).body

    def owner(self):
        return self.act("", "setup", **self.auth).cookie

    def staff(self, owner, email="staff@example.test", dept="Сургалт"):
        code = self.act(owner, "invite", email=email, dept=dept).body["code"]
        return self.act("", "join", email=email, name="Staff", password="Training 456!", code=code).cookie

    def test_setup_origin_sessions_and_logout(self):
        self.assertTrue(self.state()["setup"])
        self.assertFalse(self.send(remote=True).body["setup"])
        setup = dict(action="setup", **self.auth)
        for kwargs in ({"origin": "https://foreign.test"}, {"origin": ""}, {"host": "foreign.test:8732"},
                       {"remote": True}, {"remote": True, "host": "localhost:8732"}):
            self.assertEqual(self.send(setup, **kwargs).status, 403)
        self.assertEqual(self.send(setup, mime="text/plain").status, 415)
        self.assertEqual(self.send({**setup, "password": "short"}).status, 400)
        created = self.send(setup, host="localhost:8732")
        self.assertEqual(created.status, 200)
        for flag in ("HttpOnly", "SameSite=Strict", "Max-Age=43200"):
            self.assertIn(flag, created.headers["Set-Cookie"])
        self.assertFalse(self.state()["setup"])
        self.assertIsNone(self.state()["user"])
        self.assertTrue(self.state(created.cookie)["user"]["admin"])
        self.assertEqual(self.send(setup).status, 409)
        self.act(created.cookie, "logout")
        self.assertIsNone(self.state(created.cookie)["user"])
        self.srv.tls = True
        login = self.act("", "login", **self.auth)
        self.assertIn("; Secure", login.headers["Set-Cookie"])
        self.assertTrue(login.cookie.startswith("__Host-"))
        with server.database(self.srv.db_file, True) as db:
            db.execute("UPDATE sessions SET expires=1")
        self.assertIsNone(self.state(login.cookie)["user"])

    def test_auth_rate_limit(self):
        for i in range(11):
            self.act("", "login", 401 if i < 10 else 429, **self.auth)

    def test_production_password_and_lan_access(self):
        self.patcher.stop()
        self.assertGreaterEqual(server.KDF_ROUNDS, 600000)
        owner = self.owner()
        self.act(owner, "logout")
        bad = {**self.auth, "action": "login", "password": "A different password"}
        self.assertEqual(self.send(bad, remote=True).status, 401)
        self.srv.lan = False
        login = {**self.auth, "action": "login"}
        self.assertEqual(self.send(login, remote=True).status, 403)
        self.srv.lan = self.srv.tls = True
        self.srv.dns = "budget.example.test"
        signed_in = self.send(login, remote=True, host="budget.example.test:8732")
        self.assertEqual(signed_in.status, 200)
        self.assertTrue(self.state(signed_in.cookie)["user"]["admin"])
        with server.database(self.srv.db_file) as db:
            row = db.execute("SELECT verifier, salt, rounds FROM accounts").fetchone()
            self.assertEqual(len(row["verifier"]), 32)
            self.assertEqual(len(row["salt"]), 16)
            self.assertEqual(row["rounds"], server.KDF_ROUNDS)

    def test_invites_permissions_and_revocation(self):
        owner = self.owner()
        account = dict(email="name@example.test", name="Staff", password="Demo password")
        code = self.act(owner, "invite", email=account["email"], dept=" Sales ").body["code"]
        invitation = self.state(owner)["members"][0]
        self.assertTrue(invitation["pending"])
        self.assertNotIn(code, str(invitation))
        self.act("", "join", 403, code=code, **{**account, "email": "wrong@example.test"})
        staff = self.act("", "join", code=code, dept="Management", admin=True, **account).cookie
        self.act("", "join", 403, code=code, **account)
        state = self.state(staff)
        self.assertFalse(state["user"]["admin"])
        self.assertEqual(state["user"]["dept"], "Sales")
        self.assertEqual(state["members"], [])
        self.act(staff, "invite", 403, email="new@example.test", dept="Other")
        self.act(staff, "remove", 403, id=state["user"]["id"])
        self.act(owner, "remove", 404, id=self.state(owner)["user"]["id"])
        self.act(owner, "remove", id=state["user"]["id"])
        self.assertIsNone(self.state(staff)["user"])
        self.act("", "login", 401, **account)
        new = self.act(owner, "invite", email=account["email"], dept="Sales").body["code"]
        self.act(owner, "remove", id=self.state(owner)["members"][0]["id"])
        self.act("", "join", 403, code=new, **account)
        new = self.act(owner, "invite", email=account["email"], dept="Sales").body["code"]
        with server.database(self.srv.db_file, True) as db:
            db.execute("UPDATE invites SET expires=1")
        self.act("", "join", 403, code=new, **account)
        self.assertEqual(self.state(owner)["members"], [])

    def test_financial_rules(self):
        p = sample()
        self.assertEqual(server.validate_plan(p)[1], 6000000)
        line = dict(category="hotel", name="Overnight", qty=1.25, factor=2, price=4.5, currency="USD", fx=3402)
        self.assertEqual(server.validate_plan({**p, "lines": [line]})[1], 38273)
        for changes in (dict(dept=" "), dict(paid=0), dict(targets=0), dict(benefit=""), dict(fee=-1),
                        dict(days=0), dict(paid=1.1), dict(free=True), dict(date="2027-02-29"), dict(lines=[]),
                        dict(goal="typo"), dict(overseas=1), dict(lines=[line] * 61)):
            with self.subTest(changes=changes), self.assertRaises(server.Problem):
                server.validate_plan({**p, **changes})
        for changes in (dict(name=""), dict(qty=0), dict(factor=-1), dict(price=0), dict(price=0.001),
                        dict(fx=0), dict(fx=1.12345), dict(currency="MNT"), dict(currency="QQQ"), dict(qty=2.333)):
            with self.subTest(changes=changes), self.assertRaises(server.Problem):
                server.validate_plan({**p, "lines": [{**line, **changes}]})

    def test_course_approval_actuals_receipts_and_close(self):
        owner = self.owner()
        staff = self.staff(owner)
        other = self.staff(owner, "other@example.test", "Sales")
        request = key()
        self.act("", "submit", 401, id=request, plan=sample())
        self.act(other, "submit", 403, id=request, plan=sample())
        self.act(staff, "submit", id=request, plan=sample(), by="Spoof", status="approved")
        self.act(staff, "submit", 409, id=request, plan=sample())
        self.assertEqual(self.state(other)["requests"], [])
        record = self.state(owner)["requests"][0]
        self.assertEqual((record["by"], record["status"], record["approved"]), ("Staff", "pending", 0))
        content = b"%PDF-1.4\n%%EOF"
        receipt = "data:application/pdf;base64," + base64.b64encode(content).decode()
        e = dict(id=key(), line=4, amount=1700000, date="2027-05-01", payee="Airline",
                 detail="Visiting teacher flight", receipt=receipt, by="Spoof", void="Not real")
        self.act(staff, "spend", 409, id=request, expense=e)
        self.act(staff, "decide", 403, id=request, status="approved", approved=5900000)
        self.act(owner, "decide", 400, id=request, status="approved", approved=6000001)
        self.act(owner, "decide", id=request, status="approved", approved=5900000, decision="Partial")
        self.act(owner, "decide", 409, id=request, status="rejected", decision="Retry")
        self.act(other, "spend", 404, id=request, expense=e)
        for changes in (dict(line=-2), dict(line=7), dict(amount=0), dict(payee=""), dict(detail=" "),
                        dict(amount=1.5), dict(receipt="data:image/png;base64,AAAA"), dict(receipt="no")):
            self.act(staff, "spend", 400, id=request, expense={**e, **changes})
        self.act(staff, "spend", id=request, expense=e)
        self.act(owner, "spend", 409, id=request, expense=e)
        url = "/api/receipt?id=" + e["id"]
        self.assertEqual(self.send(path=url).status, 401)
        self.assertEqual(self.send(path=url, cookie=other).status, 404)
        for c in (owner, staff):
            got = self.send(path=url, cookie=c)
            self.assertEqual(got.body, content)
            self.assertIn("attachment", got.headers["Content-Disposition"])
        other_bill = {**e, "id": key(), "line": -1, "amount": 4340000, "receipt": None}
        self.act(staff, "spend", id=request, expense=other_bill)
        self.srv.db_file = server.initialize(self.directory.name)
        record = self.state(owner)["requests"][0]
        self.assertEqual(sum(x["amount"] for x in record["expenses"]), 6040000)
        self.assertEqual(record["approved"], 5900000)
        self.assertEqual(record["expenses"][0]["by"], "Staff")
        self.assertIs(record["expenses"][0]["receipt"], True)
        self.assertEqual(record["expenses"][0]["void"], "")
        fix = dict(id=request, expenseId=other_bill["id"], reason="Entered in error")
        self.act(staff, "void", 403, **fix)
        self.act(owner, "void", **fix)
        self.act(owner, "void", 409, **fix)
        closed = dict(paid=20, free=0, revenue=7000000, contacts=15, notes="Lab completed")
        self.act(other, "close", 404, id=request, result=closed)
        self.act(staff, "close", 400, id=request, result={**closed, "notes": " "})
        self.act(staff, "close", id=request, result=closed)
        self.assertEqual(self.state(owner)["requests"][0]["result"], closed)
        self.act(staff, "spend", 409, id=request, expense=e)
        self.act(staff, "reopen", 403, id=request)
        self.act(owner, "reopen", id=request)
        self.assertEqual(self.state(staff)["requests"][0]["status"], "approved")
        with server.database(self.srv.db_file) as db:
            entries = list(db.execute("SELECT user_id,action FROM audit WHERE object_id=? ORDER BY id", (request,)))
        self.assertEqual([r["action"] for r in entries], ["submit", "decide", "spend", "spend", "void", "close", "reopen"])
        self.assertEqual(entries[1]["user_id"], self.state(owner)["user"]["id"])

    def test_rejected_requests_and_simultaneous_review(self):
        owner = self.owner()
        request = key()
        self.act(owner, "submit", id=request, plan=sample())
        self.act(owner, "decide", 400, id=request, status="rejected", decision=" ")
        decision = dict(action="decide", id=request, status="rejected", decision="Please revise")
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.send(decision, cookie=owner).status, range(2)))
        self.assertEqual(sorted(results), [200, 409])
        self.assertEqual(self.state(owner)["requests"][0]["status"], "rejected")
        self.act(owner, "spend", 409, id=request, expense={})
        self.act(owner, "reopen", 409, id=request)

    def test_two_department_members_can_add_expenses_without_overwriting(self):
        owner = self.owner()
        first = self.staff(owner)
        second = self.staff(owner, "two@example.test", " Сургалт ")
        budget_id = key()
        self.act(first, "submit", id=budget_id, plan=sample())
        self.assertEqual(self.state(second)["requests"][0]["id"], budget_id)
        self.act(owner, "decide", id=budget_id, status="approved", approved=6000000)
        def log(item):
            member, price = item
            e = dict(id=key(), amount=price, date="2027-05-01", line=3, payee="Caterer", detail="Lunch")
            return self.send(dict(action="spend", id=budget_id, expense=e), cookie=member).status
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(list(pool.map(log, [(first, 450000), (second, 470000)])), [200, 200])
        for viewer in (owner, first, second):
            charges = self.state(viewer)["requests"][0]["expenses"]
            self.assertEqual(sorted(c["amount"] for c in charges), [450000, 470000])

    def test_static_assets_and_receipt_types(self):
        public = Path(self.directory.name).resolve() / "public"
        public.mkdir()
        (public / "index.html").write_text("home", encoding="utf8")
        (public / "app.js").write_text("start()", encoding="utf8")
        with mock.patch.object(server, "PUBLIC", public):
            self.assertEqual(self.send(path="/").body, b"home")
            self.assertEqual(self.send(path="/app.js").body, b"start()")
            for path in ("/server.py", "/.env", "/../oyudent.sqlite3", "/%2e%2e/oyudent.sqlite3",
                         "/%2e%2e/secret.js", "/api/nope"):
                self.assertEqual(self.send(path=path).status, 404)
        for mime, sig in (("image/png", b"\x89PNG\r\n\x1a\n"), ("image/jpeg", b"\xff\xd8\xff")):
            self.assertEqual(server.receipt("data:" + mime + ";base64," + base64.b64encode(sig).decode()), (mime, sig))
        with self.assertRaises(server.Problem):
            server.receipt("data:application/pdf;base64," + base64.b64encode(b"%PDF-" + b"x" * server.MAX_RECEIPT).decode())


if __name__ == "__main__":
    unittest.main()
