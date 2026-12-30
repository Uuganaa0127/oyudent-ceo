"""Employee portal isolation over real HTTP handlers and temporary local databases."""
import json
from pathlib import Path
import re
from types import SimpleNamespace
import unittest
from unittest import mock

import server
import test_server
import worker_access


class WorkerAccessTests(unittest.TestCase):
    ip = "192.168.1.5"
    client = "192.168.1.24"
    period = "2026-02"

    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.protected = self.app.srv.db_file
        self.local_ips = mock.patch.object(server, "local_ips", return_value=[self.ip])
        self.local_ips.start()
        self.addCleanup(self.local_ips.stop)
        self.use_database(self.protected)

    def use_database(self, path):
        self.app.srv.db_file = path
        self.access = worker_access.Access(path)
        self.app.srv.worker_access = self.access
        self.addCleanup(self.access.stop)

    def manage(self, action, expected=200, **data):
        response = self.app.send(dict(action="workers." + action, **data), cookie=self.owner)
        self.assertEqual(response.status, expected, response.body)
        return response.body

    def start(self, local=False):
        # Exercise address selection and both HTTP handlers without opening sockets.
        ip = "127.0.0.1" if local else self.ip
        self.listener = SimpleNamespace(server_address=(ip, worker_access.PORT), server_port=worker_access.PORT,
                                        serve_forever=mock.Mock(), shutdown=mock.Mock(), server_close=mock.Mock())
        with mock.patch.object(server, "ThreadingHTTPServer", return_value=self.listener) as start, \
                mock.patch("worker_access.threading.Thread"):
            info = self.manage("start", ip=ip)
        start.assert_called_once_with(self.listener.server_address, worker_access.WorkerHandler)
        self.assertEqual(info["local"], local)
        self.assertEqual(info["url"], f"http://{ip}:{worker_access.PORT}/")
        return info

    def send(self, action=None, cookie="", expected=200, *, path=None, origin=None, host=None,
             client=None, site="same-origin", **fields):
        address, port = self.listener.server_address
        host = host or f"{address}:{port}"
        payload = json.dumps(dict(action=action, **fields)).encode() if action else b""
        method = "POST" if action else "GET"
        path = path or ("/worker" if action else "/me")
        headers = [f"{method} {path} HTTP/1.1", "Host: " + host, "Sec-Fetch-Site: " + site]
        if action:
            headers += ["Content-Type: application/json", f"Content-Length: {len(payload)}",
                        "Origin: " + ("http://" + host if origin is None else origin)]
        if cookie:
            headers.append("Cookie: " + cookie)
        wire = test_server.Wire(("\r\n".join(headers) + "\r\n\r\n").encode() + payload, address)
        worker_access.WorkerHandler(wire, (client or self.client, 50500), self.listener)
        head, body = wire.response.getvalue().split(b"\r\n\r\n", 1)
        status, *rest = head.decode().split("\r\n")
        metadata = dict(line.split(": ", 1) for line in rest)
        self.assertEqual(int(status.split()[1]), expected, body[:200])
        self.assertEqual(metadata["Cache-Control"], "no-store")
        if metadata["Content-Type"].startswith("application/json"):
            body = json.loads(body)
        return SimpleNamespace(body=body, headers=metadata, cookie=metadata.get("Set-Cookie", "").split(";")[0])

    def employee(self, code="A", **changes):
        data = dict(rev=0, code=code, name="Person " + code, dept="Office", mode="monthly", contract="full",
                    scheduled=160, rate=3000000, overtimeRate=30000, taxEnabled=True, taxBase=2500000,
                    mealRate=10000, secondPayment=755255, notes="CEO only", bankName="Test Bank",
                    bankAccount="0011223344")
        return self.app.act(self.owner, "hr.save", **{**data, **changes}).body["id"]

    def configure(self, person, code="A", pin="0042"):
        info = self.manage("setPin", person=person, pin=pin)
        self.assertIn(person, info["configured"])
        self.assertEqual(info["pinDigits"],4)
        self.assertNotIn("pin", info)
        return dict(employee=code, pin=pin)

    def test_live_manual_hr_worker_requests_correction_owner_compares_and_approves(self):
        self.app.srv.lan = False
        self.app.srv.personal = self.app.srv.live = True
        self.app.srv.lan_url = ""
        self.owner = ""
        self.use_database(server.initialize(Path(self.app.directory.name) / "live", personal=True))
        worker = self.employee()
        other = self.employee("B")
        rows = [dict(date=f"{self.period}-{n:02}", hours=8) for n in range(1, 21)]
        # Include a pre-existing dated branch entry. The new total counts it once.
        rows.append(dict(date=self.period + "-21", otherBranch=True, branchName="West"))
        item = dict(person=worker, rows=rows, advancePaid=1250000, advanceDate=self.period + "-15")
        plan = dict(period=self.period, workdays=20, hoursPerDay=8)
        def local(action, **data):
            return self.app.act(self.owner, action, **data).body
        local("payroll.schedule", rev=0, **plan)
        result, = local("payroll.attendancePreview", items=[item], **plan)["items"]
        item["proof"] = result["proof"]
        saved, = local("payroll.attendanceSave", items=[item], **plan)["items"]
        entry = saved["entry"]
        other_sheet = local("timesheets.submit", person=other, period=self.period, rows=rows, rev=0)
        self.start()
        self.assertEqual(self.app.send(remote=True).status, 403)
        signed = self.send("enter", **self.configure(worker))
        self.assertIn("HttpOnly", signed.headers["Set-Cookie"])
        self.assertIn("SameSite=Strict", signed.headers["Set-Cookie"])
        cookie = signed.cookie
        self.assertEqual(signed.body["name"], "Person A")
        sheet, = signed.body["sheets"]
        self.assertEqual(sheet["otherBranchDays"], 1)
        self.assertFalse(sheet["locked"])
        self.assertEqual(self.send(cookie=cookie).body, signed.body)
        self.send("sheet", cookie, 404, id=other_sheet["id"])
        source = self.send("sheet", cookie, id=sheet["id"]).body
        self.assertTrue(source["rows"][-1]["otherBranch"])
        data = dict(sheetId=sheet["id"], rev=sheet["rev"], rows=source["rows"][1:],
                    otherBranchDays=3, reason="Three days at West")
        preview = self.send("time_requests.preview", cookie, **data).body
        self.assertEqual((preview["days"], preview["hours"], preview["mealDays"]), (22, 152, 19))
        self.assertEqual(len(preview["rows"]), 20)
        sent = self.send("time_requests.submit", cookie, **data).body
        self.assertEqual(sent["status"], "pending")
        self.assertEqual(self.send("sheet", cookie, id=sheet["id"]).body, source)
        self.assertEqual(self.app.state()["payroll"]["entries"][0]["net"], entry["net"])
        self.send("time_requests.submit", cookie, 409, **data)
        other_cookie = self.send("enter", **self.configure(other, "B")).cookie
        self.send("time_requests.detail", other_cookie, 404, id=sent["id"])
        self.assertFalse(self.send(cookie=other_cookie).body["requests"])
        owner = local("time_requests.detail", id=sent["id"])
        self.assertEqual(owner["currentPay"]["hours"], 160)
        self.assertEqual(owner["proposedPay"]["hours"], 152)
        self.assertEqual(owner["proposedPay"]["net"], entry["net"] - 160000)
        local("time_requests.approve", id=sent["id"], proof=owner["proof"], response="Verified")
        self.assertEqual(self.app.state()["payroll"]["entries"][0]["net"], entry["net"] - 160000)
        refreshed = self.send(cookie=cookie).body
        self.assertEqual(refreshed["requests"][0]["response"], "Verified")
        self.assertEqual(refreshed["sheets"][0]["otherBranchDays"], 3)
        self.assertEqual(refreshed["sheets"][0]["days"], 22)
        view = self.send("time_requests.detail", cookie, id=sent["id"]).body
        self.assertEqual(view["status"], "approved")
        for response in (signed.body, source, preview, sent, refreshed, view):
            for secret in ("CEO only", "Person B", "0011223344", "3000000", "1250000",
                           "currentPay", "proposedPay", "taxBase", "salary", "actorId", "proof"):
                self.assertNotIn(secret, server.dump(response))
        local("payroll.finalize", id=entry["id"], version=2)
        self.assertTrue(self.send(cookie=cookie).body["sheets"][0]["locked"])
        self.send("time_requests.submit", cookie, 409, **dict(data, rev=sheet["rev"] + 1))

    def test_reuse_restart_replacement_revocation_and_stop(self):
        person = self.employee()
        data = self.configure(person)
        self.start()
        first = self.send("enter", **data).cookie
        second = self.send("enter", **data).cookie
        self.send(cookie=first, expected=401)
        self.assertIn(person, self.manage("status")["connected"])
        self.send("exit", second)
        self.send(cookie=second, expected=401)
        third = self.send("enter", **data).cookie
        with mock.patch.object(worker_access.time, "monotonic", return_value=10**12):
            self.send(cookie=third, expected=401)
        fourth = self.send("enter", **data).cookie
        self.manage("stop")
        self.assertFalse(self.access.sessions)
        self.listener.shutdown.assert_called_once()
        self.listener.server_close.assert_called_once()
        self.send(cookie=fourth, expected=403)
        self.use_database(self.protected)
        self.start()
        self.send(cookie=fourth, expected=401)
        fifth = self.send("enter", **data).cookie
        replacement = self.configure(person, pin="0721")
        self.send(cookie=fifth, expected=401)
        self.send("enter", expected=401, **data)
        sixth = self.send("enter", **replacement).cookie
        self.manage("revoke", person=person)
        self.send(cookie=sixth, expected=401)
        self.send("enter", expected=401, **replacement)
        self.assertFalse(self.manage("status")["configured"])

    def test_only_a_four_digit_string_with_employee_identity(self):
        person = self.employee("OD-001")
        for pin in (None, 42, " 0042","004","00420","00-2","１２３４","0042\\n","abcd"):
            self.manage("setPin",400,person=person,pin=pin)
        data = self.configure(person, "od-001")
        self.start()
        self.send("enter", expected=401, code=data["pin"])
        self.send("enter", expected=401, employee="OD-002",pin="0042")
        self.send("enter", expected=401, employee="OD-001",pin=42)
        self.send("enter", expected=401, employee="OD-001",pin="0042 ")
        self.assertEqual(self.send("enter", **data).body["name"], "Person OD-001")
        self.assertNotIn("pin", self.manage("status"))
        with server.database(self.protected) as db:
            row=db.execute("SELECT * FROM worker_pin WHERE person=?", (person,)).fetchone()
            self.assertGreaterEqual(len(row["salt"]),16)
            self.assertEqual(len(row["verifier"]),32)
            self.assertEqual(row["rounds"],server.KDF_ROUNDS)
            self.assertNotIn("pin",db.execute("SELECT data FROM employee WHERE id=?",(person,)).fetchone()[0])
        self.assertNotIn("verifier",server.dump(self.app.state(self.owner)))

    def test_failed_attempts_limit_per_employee_and_per_address(self):
        data=self.configure(self.employee())
        self.start()
        for i in range(5):
            self.send("enter",expected=401,employee="a",pin="0000",client=f"192.168.1.{i+10}")
        self.send("enter",expected=429, **data)
        other=self.configure(self.employee("B"), "B")
        self.assertEqual(self.send("enter", **other).body["name"], "Person B")
        with mock.patch.object(worker_access.time, "monotonic",return_value=10**12):
            self.send("enter", **data)
        for i in range(20):
            self.send("enter",expected=401, employee=str(i),pin="x",client="192.168.1.45")
        self.send("enter",expected=429,client="192.168.1.45", **other)

    def test_same_pin_unique_employee_and_reset_in_other_window(self):
        a=self.configure(self.employee())
        b=self.configure(self.employee("B"), "B")
        self.start()
        first=self.send("enter",**a)
        second=self.send("enter",**b)
        self.assertEqual(first.body["name"],"Person A")
        self.assertEqual(second.body["name"],"Person B")
        worker_access.Access(self.protected).manage(dict(action="workers.setPin",person=self.manage("status")["connected"][0],pin="0765"))
        self.send(cookie=first.cookie,expected=401)
        self.send(cookie=second.cookie)
        self.send("enter",expected=401,**a)

    def test_inactive_employee_and_no_owner_access(self):
        person = self.employee()
        self.start()
        self.manage("setPin", 403, person=self.app.state(self.owner)["user"]["id"],pin="0000")
        cookie = self.send("enter", **self.configure(person)).cookie
        self.employee(person=person, rev=1, active=False)
        self.send(cookie=cookie, expected=401)
        self.manage("setPin", 403, person=person,pin="0042")
        self.assertNotIn(person,self.manage("status")["configured"])

    def test_local_owner_controls_listener_and_origin_checks(self):
        self.assertTrue(self.app.state(self.owner)["workerAccess"])
        self.assertNotIn("workerAccess", self.app.state(self.staff))
        self.app.act("", "workers.status", 401)
        self.app.act(self.staff, "workers.start", 403, ip=self.ip)
        self.assertEqual(self.app.send(dict(action="workers.start", ip=self.ip),
                                       cookie=self.owner, remote=True).status, 403)
        self.manage("start", 400, ip="198.51.100.9")
        self.assertFalse(self.access.listener)
        self.start()
        self.manage("start", 409, ip=self.ip)
        person=self.employee()
        self.app.act(self.staff,"workers.setPin",403,person=person,pin="0123")
        self.assertEqual(self.app.send(dict(action="workers.setPin",person=person,pin="0123"),
                                       cookie=self.owner,remote=True).status,403)
        code = self.configure(person)
        for origin in ("", "http://elsewhere.test", "http://127.0.0.1:8732"):
            self.send("enter", expected=403, **code, origin=origin)
        self.send("enter", expected=403, **code, site="cross-site")
        self.send("enter", expected=403, **code, client="198.51.100.1")
        self.send("enter", expected=403, **code, host="other.invalid")
        cookie = self.send("enter", **code).cookie
        self.send(cookie=cookie, site="cross-site", expected=403)
        self.send(cookie=self.owner, expected=401)
        self.assertFalse(self.app.state(cookie)["user"])

    def test_portal_serves_only_employee_pages_and_own_timesheet_actions(self):
        self.start()
        cookie = self.send("enter", **self.configure(self.employee())).cookie
        for path in ("/api/state", "/api/action", "/api/payroll.xlsx", "/ceo.js", "/index.html", "/hr.js",
                     "/salary.js", "/payroll.js", "/api/receipt", "/versions.js", "/budget.html"):
            self.send(cookie=cookie, path=path, expected=404)
        for action in ("workers.setPin","workers.revoke","workers.invite", "workers.start", "time_requests.approve", "time_requests.reject",
                       "timesheets.submit", "timesheets.approve", "payroll.save", "hr.bank", "login"):
            self.send(action, cookie, expected=403)
        page = self.send(path="/").body.decode()
        self.assertNotIn("ceo.js", page)
        for path in re.findall(r'(?:src|href)="([^"]+)"', page):
            self.assertIn("/" + path.lstrip("/"), worker_access.FILES)
            self.assertTrue(self.send(path="/" + path.lstrip("/")).body)
