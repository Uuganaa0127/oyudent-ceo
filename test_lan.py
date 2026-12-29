"""Local survey sharing. Uses disposable data and in-memory HTTP, never a live port."""
import contextlib
import io
import json
import re
import unittest
from unittest import mock
from urllib.parse import urlsplit

import server
import test_server as fixture


class SurveyLanTests(unittest.TestCase):
    def setUp(self):
        self.app = fixture.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.srv = self.app.srv
        self.srv.surveys_only = True
        self.srv.survey_urls = [self.srv.lan_url, "http://10.0.0.4:8732/"]
        self.srv.lan_url = ""
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.spec = dict(title="Дадлага • Workshop", language="mn", topic="course", sync=True,
                         intro="Таны санал", questions=[
                             dict(prompt="Санал болгох уу?", type="nps", required=True, options=[]),
                             dict(prompt="Тэмдэглэл", type="text", required=False, options=[])])
        self.key = self.app.act(self.owner, "forms.save", **self.spec).body["id"]
        self.app.act(self.owner, "forms.publish", id=self.key, revision=1)
        self.token = self.app.state(self.owner)["forms"]["surveys"][0]["token"]

    def guest(self, action, expected=200, **values):
        data = dict(action=action, **values)
        response = self.app.send(data, remote=True)
        self.assertEqual(response.status, expected, response.body)
        self.assertFalse(response.cookie)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        return response.body

    def test_survey_urls_only_available_to_local_owner(self):
        owner = self.app.state(self.owner)
        self.assertEqual(owner["surveyUrls"], self.srv.survey_urls)
        self.assertTrue(owner["surveyOnly"])
        self.assertEqual(owner["lan"], "")
        for cookie in ("", self.staff):
            visible = self.app.state(cookie)
            self.assertNotIn("surveyUrls", visible)
            self.assertNotIn("surveyOnly", visible)
            self.assertFalse(visible.get("forms"))
            self.assertFalse(visible.get("feedback"))
            self.assertNotIn(self.token, json.dumps(visible))
        for action in ("forms.save", "forms.close", "forms.rotate", "forms.results"):
            self.app.act(self.staff, action, 403, id=self.key, revision=2)
        # Explicit full office mode retains the department login and survey sharing.
        self.srv.surveys_only = False
        self.srv.lan_url = self.srv.survey_urls[0]
        state = self.app.send(remote=True, cookie=self.staff).body
        self.assertEqual(state["user"]["name"], "Staff")
        self.assertNotIn("surveyUrls", state)
        self.assertNotIn(self.token, json.dumps(state))
        self.assertFalse(self.app.state(self.owner)["surveyOnly"])

    def test_guest_pages_and_all_static_dependencies(self):
        for path in ("/", "/survey.html", "/respond.html"):
            page = self.app.send(path=path, remote=True, cookie=self.owner)
            self.assertEqual(page.status, 200)
            self.assertFalse(page.cookie)
            self.assertEqual(page.headers["Cache-Control"], "no-store")
            self.assertNotIn(self.token.encode(), page.body)
            self.assertNotIn(b"ceo.js", page.body)
            if path == "/":
                self.assertEqual(page.body, (server.PUBLIC / "guest.html").read_bytes())
            for ref in re.findall(r'(?:href|src)="([^"]+)"', page.body.decode()):
                with self.subTest(path=path, ref=ref):
                    self.assertFalse(urlsplit(ref).netloc)
                    asset = self.app.send(path="/" + ref.lstrip("/"), remote=True)
                    self.assertEqual(asset.status, 200, ref)
                    self.assertFalse(asset.cookie)
        self.assertIn(b"ceo.js", self.app.send(path="/", cookie=self.owner).body)

    def test_lan_management_denied_even_with_valid_owner_cookie(self):
        for path in ("/api/state", "/api/receipt?id=" + fixture.key(), "/index.html", "/budget.html",
                     "/ceo.js", "/forms.js", "/app.js", "/strategy.js", "/payroll.js", "/tools.js",
                     "/feedback.js", "/workflow.js", "/mindmap.js", "/api/action"):
            with self.subTest(path=path):
                response = self.app.send(path=path, remote=True, cookie=self.owner)
                self.assertEqual(response.status, 403, path)
                self.assertFalse(response.cookie)
        for action in ("login", "join", "setup", "logout", "invite", "remove", "submit", "decide",
                       "payroll.save", "forms.results", "forms.rotate", "forms.close", "feedback.update",
                       "strategy.vision", "executive.export", "ollama.ask", "ollama.models"):
            with self.subTest(action=action):
                response = self.app.send(dict(self.app.auth, action=action, id=self.key, revision=2),
                                         remote=True, cookie=self.owner)
                self.assertEqual(response.status, 403, action)
                self.assertFalse(response.cookie)
        current = self.app.state(self.owner)
        self.assertTrue(current["user"]["admin"])
        self.assertEqual(current["forms"]["surveys"][0]["token"], self.token)

    def test_public_link_submission_and_owner_results(self):
        link = self.srv.survey_urls[0] + "respond.html#" + self.token
        parsed = urlsplit(link)
        self.assertLessEqual(len(link.encode()), 412)  # Local encoder, M, version 15.
        self.assertEqual(self.app.send(path=parsed.path, remote=True, host=parsed.netloc).status, 200)
        info = self.guest("respond.info", token=parsed.fragment)
        expected = {k: self.spec[k] for k in ("title", "language", "intro", "questions")}
        self.assertEqual(info, dict(expected, ok=True))
        self.guest("respond.info", 404, token=self.key)
        submission = dict(token=parsed.fragment, nonce=fixture.key(), answers=[9, "Дахин оролцоно."])
        for _ in range(2):
            self.assertEqual(self.guest("respond.submit", **submission), {"ok": True})
        results = self.app.act(self.owner, "forms.results", id=self.key, revision=2).body["responses"]
        self.assertEqual([r["answers"] for r in results], [submission["answers"]])
        state = self.app.state(self.owner)
        self.assertEqual(state["forms"]["surveys"][0]["count"], 1)
        self.assertEqual([r["score"] for r in state["feedback"]["responses"]], [9])
        self.assertNotIn(submission["answers"][1], json.dumps(self.app.state(self.staff), ensure_ascii=False))
        self.app.act(self.owner, "forms.close", id=self.key, revision=2)
        self.guest("respond.info", 404, token=parsed.fragment)
        self.guest("respond.submit", 404, **submission)

    def test_existing_feedback_link_still_works(self):
        campaign = self.app.act(self.owner, "feedback.create", title="Visit").body["id"]
        token = self.app.state(self.owner)["feedback"]["campaigns"][0]["token"]
        self.assertEqual(self.guest("survey.info", token=token), {"ok": True, "title": "Visit"})
        self.guest("survey.submit", token=token, nonce=fixture.key(), score=8, topic="service",
                   comment="Quick check-in.")
        response = self.app.state(self.owner)["feedback"]["responses"][0]
        self.assertEqual((response["campaign_id"], response["score"]), (campaign, 8))
        self.app.act(self.owner, "feedback.link", id=campaign, active=False)
        self.guest("survey.info", 404, token=token)
        self.guest("respond.info", 404, token=token)
        self.guest("survey.info", 404, token=self.token)

    def test_origin_and_private_network_scope(self):
        data = dict(action="respond.info", token=self.token)
        for origin in ("", "https://outside.invalid", "http://127.0.0.1:8732"):
            self.assertEqual(self.app.send(data, remote=True, origin=origin).status, 403)
        self.assertEqual(self.app.send(data, remote=True, host="localhost:8732").status, 403)
        self.srv.tls, self.srv.dns = True, "forms.example.test"
        self.assertEqual(self.app.send(data, remote=True, host="forms.example.test:8732").status, 200)
        external = fixture.Wire(b"GET /respond.html HTTP/1.1\r\nHost: 192.168.1.5:8732\r\n\r\n", "192.168.1.5")
        server.Handler(external, ("203.0.113.10", 50500), self.srv)
        self.assertEqual(external.response.getvalue().split(b" ")[1], b"403")

    def test_local_address_list_filters_and_deduplicates(self):
        private = ["10.4.8.22", "172.31.10.4", "192.168.0.25"]
        addresses = private + [private[0], "127.0.0.1", "169.254.0.1", "0.0.0.0",
                               "172.32.10.4", "198.51.100.8"]
        entries = [(server.socket.AF_INET, 0, 0, "", (ip, 0)) for ip in addresses]
        with mock.patch.object(server.socket, "gethostname", return_value="example"), \
             mock.patch.object(server.socket, "getaddrinfo", return_value=entries):
            self.assertCountEqual(server.local_ips(), private)

    def test_command_line_starts_survey_only_mode(self):
        # Run the parser and setup logic with mocked sockets, stdout and temporary SQLite.
        argv = ["server.py", "--survey-lan", "--data-dir", self.app.directory.name, "--port", "8734"]
        ips = ["192.168.1.5", "10.5.2.3"]
        out = io.StringIO()
        with mock.patch.object(server.sys, "argv", argv), mock.patch.object(server.os, "umask"), \
             mock.patch.object(server, "local_ips", return_value=ips), \
             mock.patch.object(server, "ThreadingHTTPServer") as factory, contextlib.redirect_stdout(out):
            server.main()
            factory.assert_called_once_with(("0.0.0.0", 8734), server.Handler)
            srv = factory.return_value.__enter__.return_value
            self.assertTrue(srv.surveys_only and srv.lan)
            self.assertEqual(srv.lan_url, "")
            self.assertEqual(srv.survey_urls, ["http://" + ip + ":8734/" for ip in ips])
            self.assertNotIn("Department URL", out.getvalue())
            srv.serve_forever.assert_called_once_with()
            for invalid in ("--demo", "--lan"):
                with mock.patch.object(server.sys, "argv", argv + [invalid]), \
                     contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                    server.main()
            self.assertEqual(factory.call_count, 1)


if __name__ == "__main__":
    unittest.main()
