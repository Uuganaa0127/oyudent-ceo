"""End-to-end receiver exercise against one disposable Live workspace."""
import unittest
from unittest.mock import patch

import computers
import link_client as client
import test_link_host as fixture


class LinkClientTests(unittest.TestCase):
    def test_only_private_serve_hostname(self):
        self.assertEqual(client.hostname(fixture.URL + "/"), fixture.HOST)
        for address in ("https://host.ts.net", fixture.HOST + ".outside.com",
                        "http://" + fixture.HOST, fixture.HOST+":80", "user@"+fixture.HOST, "127.0.0.1",
                        fixture.HOST + "/data", "evil.foo.ts.net\n/other"):
            with self.assertRaises(ValueError):
                client.hostname(address)

    def test_windows_receiver_uses_selected_pc_and_model(self):
        live = fixture.LinkTests()
        self.addCleanup(live.doCleanups)
        live.setUp()
        live.srv.computers = computers.Computers(live.srv.db_file)
        token = live.app.act("", "computers.create", peer="work").body["code"]
        cookie = live.sign_in(live.codes[0]).cookie
        queued = live.send("/api/action", data=dict(action="computers.run", peer="work",
                           agent="projects", lang="en", question="Prioritize open tasks."), cookie=cookie)
        self.assertEqual(queued.body["jobs"][0]["status"], "queued")
        def transport(host, data):
            self.assertEqual(host, fixture.HOST)
            response = live.send("/link-agent", origin="", data=data)
            self.assertEqual(response.status, 200)
            if data["action"] == "poll" and response.body["task"] is None:
                raise KeyboardInterrupt
            return response.body
        def local(payload):
            self.assertEqual(payload["report"]["model"], "local-test:1")
            self.assertEqual(payload["report"]["prompt"], "Prioritize open tasks.")
            return {"report":{"answer":"Review overdue work."}}
        with patch("agents.generate", side_effect=local) as generate, patch("builtins.print"):
            with self.assertRaises(KeyboardInterrupt):
                client.receiver(fixture.HOST, token, "local-test:1", post=transport)
        generate.assert_called_once()
        result = live.app.act("", "computers.status").body["jobs"][0]
        self.assertEqual((result["status"], result["text"]), ("done", "Review overdue work."))
        self.assertEqual(live.send(cookie=cookie).body["workspaceRev"], live.app.state()["workspaceRev"])
        live.app.act("", "todos.save", title="Temporary cross-device test")
        self.assertGreater(live.send("/api/time-requests",cookie=cookie).body["workspaceRev"], 0)

    def test_client_never_follows_a_redirect(self):
        with patch("http.client.HTTPSConnection") as connection:
            session = connection.return_value
            session.getresponse.return_value.status = 302
            with self.assertRaises(OSError):
                client.send(fixture.HOST, {"action":"poll","code":"test"})
            session.request.assert_called_once()
            self.assertEqual(session.request.call_args.args[:2], ("POST", "/link-agent"))
            session.close.assert_called_once()

    def test_bad_code_never_polls(self):
        with self.assertRaises(ValueError):
            client.receiver(fixture.HOST, "invalid", "", post=self.fail)


if __name__ == "__main__":
    unittest.main()
