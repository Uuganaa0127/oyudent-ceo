"""Exercise the private gateway with disposable records and simulated HTTP only."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlencode

import agent_packets
import link_host as link
import server
import test_server

HOST = "owner-mac.test-tail.ts.net"
LOGIN = "owner@example.test"
URL = "https://" + HOST


class LinkTests(unittest.TestCase):
    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.clock = patch.object(link.time, "monotonic", return_value=1000)
        self.now = self.clock.start()
        self.addCleanup(self.clock.stop)
        self.folder = Path(self.app.directory.name)
        self.srv = self.app.srv
        self.srv.db_file = server.initialize(self.folder / ".oyudent-ceo-live", personal=True)
        self.srv.live = self.srv.personal = True
        self.srv.lan, self.srv.lan_url = False, ""
        self.srv.link_host, self.srv.link_login = link.settings(URL, LOGIN)
        self.srv.access = link.BrowserAccess()
        self.srv.computers = Mock()
        self.codes = self.srv.access.issue()

    def send(self, path="/api/state", *, data=None, cookie="", extra=(), peer="127.0.0.1",
             host=HOST, login=LOGIN, origin=URL, client="100.100.0.10", proto="https"):
        method = "POST" if data is not None else "GET"
        tags = [f"{method} {path} HTTP/1.1", "Host: "+host, "X-Forwarded-Proto: "+proto, *extra]
        if client is not None:
            tags.append("X-Forwarded-For: "+client)
        if login:
            tags.append("Tailscale-User-Login: "+login)
        if cookie:
            tags.append("Cookie: "+cookie)
        body = b""
        if method == "POST":
            if origin:
                tags.append("Origin: "+origin)
            if isinstance(data, str):
                body = data.encode()
                tags.append("Content-Type: application/x-www-form-urlencoded")
            else:
                body = json.dumps(data).encode()
                tags.append("Content-Type: application/json")
            tags.append("Content-Length: "+str(len(body)))
        wire = test_server.Wire(("\r\n".join(tags) + "\r\n\r\n").encode()+body, "127.0.0.1")
        link.LinkHandler(wire, (peer, 50500), self.srv)
        head, raw = wire.response.getvalue().split(b"\r\n\r\n", 1)
        status, *lines = head.decode().split("\r\n")
        headers = dict(line.split(": ", 1) for line in lines)
        answer = json.loads(raw) if raw and headers["Content-Type"].startswith("application/json") else raw
        return SimpleNamespace(status=int(status.split()[1]), headers=headers, body=answer,
                               cookie=headers.get("Set-Cookie", "").split(";")[0])

    def sign_in(self, code, remember=False, label=None, **kw):
        fields = {"code": code}
        if remember:
            fields["remember"] = "1"
        if label is not None:
            fields["label"] = label
        return self.send("/link-login", data=urlencode(fields), **kw)

    def assertSummary(self, access, expected):
        state = access.summary()
        devices = state.pop("devices")
        self.assertEqual(state, expected)
        self.assertEqual(len(devices), expected["sessions"])
        for item in devices:
            self.assertEqual(set(item), {"id", "label", "trusted", "expiresIn"})
            self.assertFalse(item["trusted"])
            self.assertGreater(item["expiresIn"], 0)

    def gateway(self, host=HOST, login=LOGIN):
        with patch.object(server, "ThreadingHTTPServer", return_value=SimpleNamespace(server_close=Mock())):
            self.srv = link.make_server(self.app.srv.db_file, host, login)
        return self.srv.access

    def test_url_and_live_db(self):
        self.assertEqual(link.settings(URL+"/", LOGIN), (HOST, LOGIN))
        for address in ("http://"+HOST, "https://127.0.0.1", URL+":8766", URL+"/private",
                        "https://host.ts.net", URL+".example.test", "https://"+LOGIN+"@"+HOST):
            with self.assertRaises(ValueError):
                link.settings(address, LOGIN)
        with self.assertRaises(ValueError):
            link.settings(URL, "")
        with patch.object(Path, "home", return_value=self.folder):
            self.assertEqual(link.live_database(), self.srv.db_file)
        with patch.object(Path, "home", return_value=self.folder / "unused"):
            with self.assertRaises(ValueError):
                link.live_database()
            self.assertFalse((self.folder / "unused").exists())

    def test_choice_to_remember_is_explicit_and_persists_only_token_digest(self):
        access = self.gateway()
        page = self.send("/").body
        self.assertIn(b'name="label"', page)
        self.assertIn(b'name="remember" value="1"', page)
        self.assertIn(b"7 days", page)
        self.assertNotIn(b"checked", page)
        store = self.srv.db_file.with_name(link.TRUST_FILE)
        a, b = access.issue()
        temp = self.sign_in(a, label="Just today")
        self.assertIn("Max-Age=28800", temp.headers["Set-Cookie"])
        self.assertFalse(store.exists())
        saved = self.sign_in(b, remember=True, label="  Гэрийн PC  ", client="100.100.0.11")
        self.assertIn("Max-Age=604800", saved.headers["Set-Cookie"])
        token = saved.cookie.split("=", 1)[1]
        summary = access.summary()
        one, two = summary["devices"]
        self.assertEqual((one["label"], one["trusted"]), ("Just today", False))
        self.assertEqual((two["label"], two["trusted"]), ("Гэрийн PC", True))
        self.assertNotEqual(one["id"], two["id"])
        self.assertNotIn(token, json.dumps(summary))
        self.assertNotIn(token.encode(), store.read_bytes())
        if os.name == "posix":
            self.assertEqual(store.stat().st_mode & 0o777, 0o600)
        with server.database(store) as db:
            row, = db.execute("SELECT digest, label FROM browsers")
            self.assertEqual(row["digest"], link._digest(token))
            self.assertEqual(row["label"], "Гэрийн PC")
        access.suspend()
        self.assertFalse(access.summary()["devices"])
        self.assertEqual(access.issue(), [])
        self.assertEqual(self.send("/").status, 401)
        self.assertEqual(self.send("/link-agent", data={}, origin="").status, 403)
        self.assertEqual(self.send(cookie=saved.cookie, client="100.100.0.11").status, 401)
        restored = self.gateway()
        device, = restored.summary()["devices"]
        self.assertEqual(device["id"], two["id"])
        self.assertEqual(self.send(cookie=temp.cookie).status, 401)
        self.assertEqual(self.send(cookie=saved.cookie).status, 401)
        self.assertEqual(self.send(cookie=saved.cookie, client=None).status, 401)
        self.assertEqual(self.send(cookie=saved.cookie, client="100.100.0.11").status, 200)
        logout = self.send("/link-logout", data={}, cookie=saved.cookie, client="100.100.0.11")
        self.assertIn("Max-Age=0", logout.headers["Set-Cookie"])
        restored.suspend()
        self.assertFalse(self.gateway().summary()["devices"])

    def test_remember_requires_verified_address_and_valid_options(self):
        access = self.gateway()
        code, = access.issue(limit=1)
        for client in (None, "127.0.0.1", "192.168.0.2", "203.0.113.1", "100.128.0.1", "::1"):
            self.assertEqual(self.sign_in(code, remember=True, client=client).status, 403)
        self.assertEqual(self.sign_in(code, remember=True, extra=("X-Forwarded-For: 100.77.0.2",)).status, 403)
        for label in ("A" * 41, "<b>PC</b>", "Home\r\nPC"):
            self.assertEqual(self.sign_in(code, label=label).status, 400)
        for fields in ("remember=0", "remember=1&remember=1", "trusted=1", "peer=100.75.8.2"):
            self.assertEqual(self.send("/link-login", data="code=" + code + "&" + fields).status, 400)
        self.assertFalse(access.summary()["devices"])
        peer = "fd7a:115c:a1e0::5"
        signed = self.sign_in(code, remember=True, client=peer)
        self.assertEqual(signed.status, 303)
        self.assertEqual(self.send(cookie=signed.cookie, client=peer).status, 200)
        self.assertEqual(self.send(cookie=signed.cookie, client="fd7a:115c:a1e0::6").status, 401)

    def test_disconnect_revoke_and_forget_while_stopped(self):
        access = self.gateway()
        first, second = access.issue()
        a = self.sign_in(first, remember=True, label="Home").cookie
        b = self.sign_in(second, remember=True, label="Work", client="100.100.0.11").cookie
        access.suspend()
        access = self.gateway()
        self.assertEqual(access.issue(), [])
        devices = {d["label"]: d["id"] for d in access.summary()["devices"]}
        self.assertTrue(access.disconnect(devices["Home"]))
        self.assertFalse(access.disconnect(devices["Home"]))
        self.assertEqual(self.send(cookie=a).status, 401)
        self.assertEqual(self.send(cookie=b, client="100.100.0.11").status, 200)
        access.suspend()
        access = self.gateway()
        self.assertEqual(access.summary()["sessions"], 1)
        self.assertEqual(self.send(cookie=a).status, 401)
        access.revoke()
        self.assertEqual(self.send(cookie=b, client="100.100.0.11").status, 401)
        access.suspend()
        access = self.gateway()
        self.assertFalse(access.summary()["devices"])
        self.assertEqual(self.sign_in(access.issue()[0], remember=True).status, 303)
        access.suspend()
        link.forget_browsers(self.srv.db_file)
        self.assertFalse(self.gateway().summary()["devices"])

    def test_trust_expires_after_seven_days_even_with_activity_and_restart(self):
        with patch.object(link.time, "time", return_value=1_800_000_000) as wall:
            access = self.gateway()
            cookie = self.sign_in(access.issue()[0], remember=True).cookie
            self.assertEqual(access.summary()["devices"][0]["expiresIn"], 604800)
            wall.return_value += 604799
            self.now.return_value += 604799
            self.assertEqual(self.send("/", cookie=cookie).status, 200)
            access.suspend()
            self.now.return_value = 20
            access = self.gateway()
            self.assertEqual(access.summary()["devices"][0]["expiresIn"], 1)
            wall.return_value += 1
            self.assertEqual(self.send(cookie=cookie).status, 401)
            self.assertEqual(access.summary()["free"], 2)
            self.assertEqual(self.sign_in(access.issue()[0], remember=True).status, 303)
            access.suspend()
            wall.return_value += 604800
            self.assertFalse(self.gateway().summary()["devices"])
            with server.database(self.srv.db_file.with_name(link.TRUST_FILE)) as db:
                self.assertEqual(db.execute("SELECT COUNT(*) FROM browsers").fetchone()[0], 0)

    def test_remembered_browsers_cannot_move_to_another_identity_or_host(self):
        for changes in (dict(login="new@example.test"), dict(host="other.test-tail.ts.net")):
            access = self.gateway()
            self.assertEqual(self.sign_in(access.issue()[0], remember=True).status, 303)
            access.suspend()
            self.assertEqual(self.gateway(**changes).summary()["sessions"], 0)

    @unittest.skipUnless(os.name == "posix", "POSIX file protections")
    def test_reject_unprotected_or_redirected_store(self):
        access = self.gateway()
        code = access.issue()[0]
        path = self.srv.db_file.with_name(link.TRUST_FILE)
        path.touch()
        path.chmod(0o644)
        self.assertEqual(self.sign_in(code, remember=True).status, 409)
        self.assertEqual(self.sign_in(code).status, 303)
        access.suspend()
        with self.assertRaises(ValueError):
            self.gateway()
        path.unlink()
        path.symlink_to(self.srv.db_file)
        with self.assertRaises(ValueError):
            self.gateway()

    def test_only_explicit_loopback_launcher(self):
        with patch.object(link, "live_database", return_value=self.srv.db_file), \
                patch.object(server, "ThreadingHTTPServer") as listener, \
                patch.object(link.threading, "Thread") as thread, \
                patch.object(link.BrowserAccess, "issue", autospec=True, side_effect=link.BrowserAccess.issue) as issue, \
                patch.object(link.os, "umask"), patch("builtins.print"), \
                patch("builtins.input", side_effect=[URL, LOGIN, "lock", EOFError]):
            host = listener.return_value
            host.__enter__.return_value = host
            with self.assertRaises(EOFError):
                link.main()
            listener.assert_called_once_with(("127.0.0.1", 8766), link.LinkHandler)
            thread.assert_called_once_with(target=host.serve_forever, daemon=True)
            self.assertFalse(host.lan)
            self.assertEqual(host.db_file, self.srv.db_file)
            issue.assert_called_once_with(host.access)
            self.assertEqual(host.access.summary()["expiresIn"], 0)
            host.shutdown.assert_called_once()

    def test_embedded_gateway_requires_exact_identity_and_matching_live_database(self):
        db = self.srv.db_file
        missing = self.folder / "missing.sqlite3"
        with patch.object(server, "ThreadingHTTPServer") as listener:
            for path, host, login in ((db, URL, LOGIN), (db, HOST+"/", LOGIN),
                                      (db, "localhost", LOGIN), (db, HOST, ""),
                                      (missing, HOST, LOGIN), (self.folder / "oyudent.sqlite3", HOST, LOGIN)):
                with self.subTest(path=path, host=host, login=login), self.assertRaises(ValueError):
                    link.make_server(path, host, login)
            listener.assert_not_called()
            self.assertFalse(missing.exists())
            listener.return_value = SimpleNamespace()
            self.srv = link.make_server(db, HOST, LOGIN, port=9999)
            listener.assert_called_once_with(("127.0.0.1", 9999), link.LinkHandler)
        self.assertFalse(self.srv.lan)
        self.assertTrue(self.srv.live and self.srv.personal and self.srv.tls)
        self.assertEqual(self.srv.computers.db_file, db)
        self.assertSummary(self.srv.access, dict(sessions=0, free=2, expiresIn=0, locked=False))
        self.assertEqual(self.sign_in("123456").status, 401)
        first, second = self.srv.access.issue()
        a = self.sign_in(first).cookie
        b = self.sign_in(second, client="100.100.0.11").cookie
        created = self.send("/api/action", cookie=a, data=dict(action="todos.save", title="Link task"))
        self.assertEqual(created.status, 200)
        other = self.send(cookie=b, client="100.100.0.11").body
        self.assertEqual(other["todos"], self.app.state()["todos"])
        self.assertEqual(other["todos"][0]["title"], "Link task")
        self.assertEqual(other["workspaceRev"], self.app.state()["workspaceRev"])

    def test_pairing_form_and_leading_zero_codes(self):
        page = self.send("/")
        self.assertEqual(page.headers["Cache-Control"], "no-store")
        for feature in (b'inputmode="numeric"', b'maxlength="6"', b'pattern="[0-9]{6}"',
                        b'autocomplete="one-time-code"', b'5 minutes', b'owner access'):
            self.assertIn(feature, page.body)
        self.srv.access = link.BrowserAccess()
        with patch.object(link.secrets, "randbelow", side_effect=[42, 42, 123456, 123456, 42, 71]):
            self.assertEqual(self.srv.access.issue(), ["000042", "123456"])
            self.assertEqual(self.sign_in("42").status, 401)
            self.assertEqual(self.sign_in("000042").status, 303)
            self.assertEqual(self.srv.access.issue(), ["000071"])
        self.assertEqual(self.sign_in("123456").status, 401)
        self.assertEqual(self.sign_in("000042").status, 401)
        self.assertEqual(self.sign_in("000071").status, 303)

    def test_concurrent_single_use_and_revoke(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            answers = list(pool.map(self.sign_in, [self.codes[0]] * 2))
        self.assertEqual(sorted(r.status for r in answers), [303, 401])
        token = next(r.cookie for r in answers if r.cookie)
        access = self.srv.access
        self.assertSummary(access, dict(sessions=1, free=1, expiresIn=300, locked=False))
        access.revoke()
        self.assertSummary(access, dict(sessions=0, free=2, expiresIn=0, locked=False))
        self.assertEqual(self.send(cookie=token).status, 401)
        for code in self.codes:
            self.assertEqual(self.sign_in(code).status, 401)
        self.assertEqual(self.sign_in(access.issue()[0]).status, 303)

    def test_one_at_a_time_pairing_and_live_revision(self):
        access = self.srv.access
        first, = access.issue(limit=1)
        self.assertSummary(access, dict(sessions=0, free=2, expiresIn=300, locked=False))
        self.assertEqual(self.sign_in(self.codes[0]).status, 401)
        a = self.sign_in(first).cookie
        self.assertSummary(access, dict(sessions=1, free=1, expiresIn=0, locked=False))
        self.assertEqual(self.sign_in(first).status, 401)
        state = self.send(cookie=a).body
        self.assertFalse(state["linkAvailable"])
        prior = self.send("/api/revision", cookie=a)
        self.assertEqual(prior.status, 200)
        self.assertEqual(prior.body, {"workspaceRev": state["workspaceRev"]})
        self.assertEqual(prior.headers["Cache-Control"], "no-store")
        second, = access.issue(limit=1)
        b = self.sign_in(second, client="100.100.0.11").cookie
        self.assertEqual(access.issue(limit=1), [])
        self.assertSummary(access, dict(sessions=2, free=0, expiresIn=0, locked=False))
        self.app.act("", "todos.save", title="Added on Mac")
        current = self.app.state()["workspaceRev"]
        self.assertGreater(current, state["workspaceRev"])
        for cookie, client in ((a, "100.100.0.10"), (b, "100.100.0.11")):
            poll = self.send("/api/revision", cookie=cookie, client=client)
            self.assertEqual(poll.status, 200)
            self.assertEqual(poll.body, {"workspaceRev": current})
        self.assertEqual(self.send("/api/revision", cookie=b).status, 401)
        access.revoke()
        self.assertEqual(self.send("/api/revision", cookie=a).status, 401)
        self.assertEqual(self.send("/api/revision", cookie=b, client="100.100.0.11").status, 401)

    def test_global_lockout_survives_a_successful_signin_and_expiry(self):
        access = self.srv.access
        wrong = next(code for code in ("123456", "234567", "345678") if code not in self.codes)
        self.assertEqual(self.sign_in(wrong).status, 401)
        signed = self.sign_in(self.codes[0]).cookie
        for n in range(1, link.MAX_FAILURES):
            error = self.sign_in(wrong, client="100.100.0." + str(11+n))
        self.assertIn(b"unlock pairing", error.body)
        self.assertNotIn(wrong.encode(), error.body)
        self.assertSummary(access, dict(sessions=1, free=1, expiresIn=0, locked=True))
        self.now.return_value += 301
        self.assertEqual(self.sign_in(self.codes[1]).status, 429)
        self.assertEqual(self.send(cookie=signed).status, 200)
        access.revoke()
        self.assertTrue(access.summary()["locked"])
        self.assertEqual(self.sign_in(self.codes[1]).status, 429)
        self.assertEqual(len(access.issue()), 2)
        self.assertFalse(access.summary()["locked"])

    def test_identity_before_any_resource(self):
        cookie = self.sign_in(self.codes[0]).cookie
        for wrong in (dict(host="127.0.0.1:8766"), dict(login=""), dict(login="other@example.test"),
                      dict(peer="192.168.1.15"), dict(proto="http"), dict(extra=("Host: "+HOST,)),
                      dict(extra=("Tailscale-Funnel-Request: 1",)),
                      dict(extra=("Tailscale-User-Login: "+LOGIN,)),
                      dict(extra=("X-Forwarded-Host: untrusted.example",))):
            with self.subTest(wrong=wrong):
                self.assertEqual(self.send("/", **wrong).status, 403)
                self.assertEqual(self.send(cookie=cookie, **wrong).status, 403)
                self.assertEqual(self.send("/link-agent", data={}, origin="", **wrong).status, 403)
        for origin in ("", "http://"+HOST, "https://evil.test"):
            self.assertEqual(self.sign_in(self.codes[1], origin=origin).status, 403)
            self.assertEqual(self.send("/api/action", cookie=cookie, data={}, origin=origin).status, 403)
        self.srv.computers.exchange.assert_not_called()

    def test_login_logout_and_no_bypass(self):
        self.assertIn(b"One-time code", self.send("/").body)
        for resource in ("/api/state", "/api/revision", "/api/receipt", "/api/payroll.xlsx", "/api/time-requests",
                         "/index.js", "/ceo.js", "/budget.html"):
            reply = self.send(resource)
            self.assertEqual(reply.status, 401)
            self.assertTrue(reply.body["linkExpired"])
        self.assertEqual(self.send("/api/action", data={"action":"todos.save","title":"no"}).status, 401)
        signed = self.sign_in(self.codes[0])
        self.assertEqual(signed.status, 303)
        self.assertEqual(signed.headers["Location"], "/")
        for part in ("__Host-", "Secure", "HttpOnly", "Path=/", "SameSite=Strict"):
            self.assertIn(part, signed.headers["Set-Cookie"])
        self.assertEqual(self.sign_in(self.codes[0]).status, 401)
        self.assertEqual(self.send(cookie=signed.cookie, client="100.100.0.11").status, 401)
        self.assertEqual(self.send(cookie=signed.cookie).status, 200)
        self.assertEqual(self.send("/link-logout", data={}, cookie=signed.cookie, origin="").status, 403)
        logout = self.send("/link-logout", data={}, cookie=signed.cookie)
        self.assertIn("Max-Age=0", logout.headers["Set-Cookie"])
        self.assertEqual(self.send(cookie=signed.cookie).status, 401)

    def test_same_live_records_without_local_rights(self):
        cookie = self.sign_in(self.codes[0]).cookie
        state = self.send(cookie=cookie).body
        self.assertTrue(state["user"]["admin"] and state["live"] and state["link"])
        self.assertFalse(state["workerAccess"])
        self.assertEqual(state["user"], self.app.state()["user"])
        for action in ("workers.status", "setup", "login", "invite", "hr.invite", "remove"):
            self.assertEqual(self.send("/api/action", cookie=cookie, data={"action": action}).status, 403)
        made = self.send("/api/action", cookie=cookie, data={"action":"todos.save", "title":"From PC"})
        self.assertEqual(made.status, 200)
        self.assertEqual(self.app.state()["todos"][0]["title"], "From PC")
        self.app.act("", "todos.save", id=made.body["id"], rev=1, done=True)
        self.assertTrue(self.send(cookie=cookie).body["todos"][0]["done"])
        with server.database(self.srv.db_file) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM sessions").fetchone()[0], 0)

    def test_owner_can_request_a_check_but_pairing_is_mac_only(self):
        self.srv.computers = link.Computers(self.srv.db_file)
        cookie = self.sign_in(self.codes[0]).cookie
        def remote(action, **fields):
            return self.send("/api/action", cookie=cookie, data=dict(action="computers."+action, **fields))
        for action in ("address", "create", "unpair"):
            self.assertEqual(remote(action, peer="home").status, 403)
        code = self.app.act("", "computers.create", peer="home").body["code"]
        self.assertNotIn(code, json.dumps(remote("status").body))
        self.assertEqual(remote("run", peer="home", agent="courses", lang="en").status, 200)
        job = self.send("/link-agent", data={"action":"poll", "code":code}, origin="").body["task"]
        self.assertEqual(job["target"], "home")
        answer = agent_packets.make_response(job, "", job["created"])
        result = self.send("/link-agent", data={"action":"reply", "code":code, "packet":answer}, origin="")
        self.assertTrue(result.body["ok"])
        self.assertEqual(remote("status").body["jobs"][0]["status"], "done")

    def test_gate_limits_and_rotation(self):
        for _ in range(link.MAX_FAILURES):
            self.assertEqual(self.sign_in("wrong").status, 401)
        self.assertEqual(self.sign_in(self.codes[0]).status, 429)
        fresh = self.srv.access.issue()
        self.assertEqual(self.sign_in(self.codes[0]).status, 401)
        first = self.sign_in(fresh[0]).cookie
        second = self.sign_in(fresh[1], client="100.100.0.11").cookie
        self.assertTrue(first and second and first != second)
        self.assertEqual(self.srv.access.issue(), [])
        self.assertEqual(self.sign_in("third").status, 403)
        self.assertEqual(len(self.srv.access.issue(revoke=True)), 2)
        self.assertEqual(self.send(cookie=first).status, 401)
        self.assertEqual(self.send(cookie=second, client="100.100.0.11").status, 401)

    def test_code_idle_and_absolute_expiry(self):
        self.now.return_value += 299.5
        self.assertEqual(self.srv.access.summary()["expiresIn"], 1)
        self.now.return_value += .5
        self.assertEqual(self.srv.access.summary()["expiresIn"], 0)
        self.assertEqual(self.sign_in(self.codes[0]).status, 401)
        cookie = self.sign_in(self.srv.access.issue()[0]).cookie
        self.now.return_value += link.IDLE-1
        self.assertEqual(self.send("/api/time-requests", cookie=cookie).status, 200)
        self.assertEqual(self.send("/api/revision", cookie=cookie).status, 200)
        self.assertEqual(self.send("/api/state", cookie=cookie).status, 200)
        self.now.return_value += 1
        self.assertEqual(self.send("/api/revision", cookie=cookie).status, 401)
        self.assertEqual(self.send(cookie=cookie).status, 401)
        self.assertEqual(self.srv.access.summary()["free"], 2)
        cookie = self.sign_in(self.srv.access.issue()[0]).cookie
        for _ in range(link.LIFETIME//900-1):
            self.now.return_value += 900
            self.assertEqual(self.send("/", cookie=cookie).status, 200)
        self.now.return_value += 900
        self.assertEqual(self.send(cookie=cookie).status, 401)

    def test_agent_isolated_from_browser(self):
        cookie = self.sign_in(self.codes[0]).cookie
        exchange = self.srv.computers.exchange
        self.assertEqual(self.send("/link-agent", data={}).status, 403)
        self.assertEqual(self.send("/link-agent", data={}, origin="", cookie=cookie).status, 403)
        self.assertEqual(self.send("/link-agent", data={"large":"x"*100000}, origin="").status, 413)
        self.assertEqual(self.send("/link-agent", data=[], origin="").status, 400)
        exchange.assert_not_called()
        exchange.return_value = {"ok":True}
        body = {"packet":"signed"}
        self.assertEqual(self.send("/link-agent", data=body, origin="").body, {"ok":True})
        exchange.assert_called_once_with(body)
        exchange.side_effect = server.Problem("Invalid packet.", 403)
        self.assertEqual(self.send("/link-agent", data=body, origin="").status, 403)


if __name__ == "__main__":
    unittest.main()
