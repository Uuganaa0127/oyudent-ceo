"""Private Link controls with simulated CLI, process, browser and receiver traffic."""
import io
import json
import signal
import subprocess
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import computers
import link_client
import link_service as link
import server
import test_link_host as wire

CLI = "/test/tailscale"
ADDRESS = wire.HOST + ":443"


def connected():
    return {"BackendState": "Running",
            "Self": {"DNSName": wire.HOST.upper() + ".", "UserID": 42, "Online": True},
            "User": {"42": {"LoginName": wire.LOGIN}}}


def mapping(target=link.TARGET):
    return {"TCP": {"443": {"HTTPS": True}},
            "Web": {ADDRESS: {"Handlers": {"/": {"Proxy": target}}}}}


class CliTests(unittest.TestCase):
    def test_discover_only_an_installed_executable(self):
        with patch.object(link, "MAC_CLI", ("/test/missing", "/test/disabled", CLI)), \
                patch.object(link.Path, "is_file", side_effect=[False, True, True]), \
                patch.object(link.os, "access", side_effect=[False, True]) as access:
            self.assertEqual(link.cli_path(), CLI)
            access.assert_called_with(CLI, link.os.X_OK)

    def test_simulated_json_and_identity(self):
        with patch.object(link.subprocess, "run") as run:
            run.return_value.stdout = json.dumps(connected()).encode()
            self.assertEqual(link.identity(link.read_cli(CLI, "status")), (wire.HOST, wire.LOGIN))
            self.assertEqual(run.call_args.args[0], [CLI, "status", "--json"])
            self.assertEqual(run.call_args.kwargs["env"]["TAILSCALE_BE_CLI"], "1")
            self.assertTrue(run.call_args.kwargs["check"])
            self.assertEqual(run.call_args.kwargs["stdin"], subprocess.DEVNULL)
            run.return_value.stdout = b"null"
            self.assertEqual(link.read_cli(CLI, "serve", "status"), {})
            for invalid in (b"null", b"[]", b"invalid JSON"):
                run.return_value.stdout = invalid
                with self.assertRaises(ValueError):
                    link.read_cli(CLI, "status")

    def test_only_the_owner_private_https_route_is_usable(self):
        def route(config):
            return link.route(config, wire.HOST)
        self.assertEqual(route({}), "free")
        self.assertEqual(route({"TCP": {"8080": {"HTTP": True}}}), "free")
        self.assertEqual(route(mapping()), "active")
        self.assertEqual(route({"Foreground": {"ours": mapping()}}), "active")
        extra_path = mapping()
        extra_path["Web"][ADDRESS]["Handlers"]["/other"] = {"Text": "unrelated"}
        for config in ({"AllowFunnel": {ADDRESS: True}}, {"TCP": {"443": {"HTTP": True}}},
                       mapping("http://127.0.0.1:8739"), {"Web": {"other.test.ts.net:443": {}}},
                       dict(mapping(), AllowFunnel={ADDRESS: True}), extra_path,
                       {"Foreground": {"one": mapping(), "two": mapping()}},
                       {"Foreground": {"someone": mapping("http://localhost:9000")}}):
            with self.subTest(config=config):
                self.assertEqual(route(config), "busy")


class ServiceTests(unittest.TestCase):
    def substitute(self, obj, name, **options):
        change = patch.object(obj, name, **options)
        self.addCleanup(change.stop)
        return change.start()

    def setUp(self):
        self.web = wire.LinkTests()
        self.addCleanup(self.web.doCleanups)
        self.web.setUp()
        self.app = self.web.app
        local = self.app.srv
        local.computers = computers.Computers(local.db_file)
        self.service = local.link_service = link.LinkService(local.computers)
        self.status = connected()
        self.routes = {}
        self.cli = self.substitute(link, "cli_path", return_value=CLI)
        self.run = self.substitute(link.subprocess, "run", side_effect=self.cli_response)
        self.child = Mock()
        self.child.poll.return_value = None
        self.popen = self.substitute(link.subprocess, "Popen", return_value=self.child)
        # Exercise make_server, substituting only the socket and the scheduling of its threads.
        self.gateway = SimpleNamespace(serve_forever=Mock(), shutdown=Mock(), server_close=Mock())
        self.listener = self.substitute(server, "ThreadingHTTPServer", return_value=self.gateway)
        self.threads = self.substitute(link.threading, "Thread")
        # Capture timers explicitly so no background test ever calls a live CLI.
        self.timers = self.substitute(link.threading, "Timer", side_effect=lambda *a,**kw: Mock())
        self.addCleanup(self.service.stop)

    def cli_response(self, command, **_):
        self.assertIn(command, ([CLI, "status", "--json"], [CLI, "serve", "status", "--json"]))
        value = self.status if command[1] == "status" else self.routes
        if isinstance(value, Exception):
            raise value
        return SimpleNamespace(stdout=json.dumps(value).encode())

    def control(self, action="status", expected=200, **options):
        return self.app.act("", "link." + action, expected=expected, **options).body

    def activate(self):
        self.assertEqual(self.control("start")["phase"], "starting")
        self.web.srv = self.gateway
        self.routes = {"Foreground": {"test": mapping()}}
        self.assertEqual(self.control()["phase"], "active")

    def exchange(self, action, code, expected=200, **extra):
        reply = self.web.send("/link-agent", data=dict(action=action, code=code, **extra), origin="")
        self.assertEqual(reply.status, expected)
        return reply.body

    def fire(self):
        wait, callback = self.timers.call_args.args
        self.web.now.return_value += wait
        callback(*self.timers.call_args.kwargs["args"])

    def save_target(self):
        self.service._remember(self.service._account(wire.HOST, wire.LOGIN))

    def test_no_cli_or_timer_without_opt_in(self):
        self.service.resume()
        self.run.assert_not_called()
        self.timers.assert_not_called()
        self.service.auto_file.write_text("unexpected choice")
        self.service.resume()
        self.run.assert_not_called()
        self.timers.assert_not_called()

    def test_wait_for_network_then_restore_once(self):
        self.save_target()
        self.status = {"BackendState": "Starting"}
        self.service.resume()
        self.assertEqual(self.control()["reconnectIn"], 5)
        self.assertEqual(self.timers.call_count, 1)
        self.popen.assert_not_called()
        self.status = subprocess.TimeoutExpired(["status"], 5)
        self.fire()
        self.assertEqual(self.control()["reconnectIn"], 10)
        self.status = connected()
        self.fire()
        self.assertEqual(self.control()["phase"], "starting")
        self.routes = mapping()
        self.fire()
        self.assertEqual(self.control()["phase"], "active")
        self.assertEqual(self.timers.call_args.args[0], link.HEALTH_INTERVAL)
        self.service.resume()
        self.fire()
        self.popen.assert_called_once()

    def test_disconnection_and_wake_recover_without_a_browser(self):
        self.activate()
        self.control("auto", enabled=True)
        self.status["Self"]["Online"] = False
        self.fire()
        self.assertIsNone(self.service.gateway)
        self.assertEqual(self.control()["reason"], "offline")
        self.status = connected()
        self.routes = {}
        self.fire()
        self.assertEqual(self.popen.call_count, 2)
        self.routes = mapping()
        self.fire()
        self.assertEqual(self.control()["phase"], "active")
        self.child.stdout = io.StringIO("")
        self.child.poll.return_value = 1
        self.service._watch(self.child)
        self.routes = {}
        self.assertEqual(self.control()["reconnectIn"], 5)
        self.child.poll.return_value = None
        self.fire()
        self.assertEqual(self.popen.call_count, 3)

    def test_bounded_wait_and_no_retry_after_stop(self):
        self.save_target()
        self.status = {"BackendState": "Starting"}
        self.service.resume()
        for delay in link.RETRY_DELAYS:
            self.assertEqual(self.control()["reconnectIn"], delay)
            self.fire()
        self.assertEqual(self.control()["paused"], "exhausted")
        self.assertEqual(self.timers.call_count, len(link.RETRY_DELAYS))
        self.popen.assert_not_called()
        for action, options in (("auto", {"enabled":False}), ("stop", {})):
            self.save_target()
            self.status = {"BackendState":"Starting"}
            self.service.resume()
            timer = self.service._timer
            self.assertTrue(timer.daemon)
            self.control(action, **options)
            timer.cancel.assert_called_once()
            self.status = connected()
            self.fire()
            self.popen.assert_not_called()
            self.assertFalse(self.service.auto_file.exists())
        self.save_target()
        self.status = {"BackendState": "Starting"}
        self.service.resume()
        self.service.stop()
        self.status = connected()
        self.fire()
        self.popen.assert_not_called()
        self.assertTrue(self.service.auto_file.exists())

    def test_account_change_busy_route_and_sign_out_halt_auto_start(self):
        self.save_target()
        for issue in ("identity", "busy", "login"):
            with self.subTest(issue=issue):
                self.status = {"BackendState": "Starting"}
                self.service.resume()
                self.status = connected()
                if issue == "identity":
                    self.status["Self"]["DNSName"] = "someone.else.ts.net"
                if issue == "busy":
                    self.routes = dict(mapping(),AllowFunnel={ADDRESS:True})
                if issue == "login":
                    self.status = {"BackendState":"NeedsLogin"}
                self.fire()
                self.assertIsNone(self.service._timer)
                self.assertEqual(self.service._pause, issue)
                self.routes = {}
                self.status = connected()
                self.fire()
                self.popen.assert_not_called()

    def test_approval_timeout_never_spawns_repeat_setup(self):
        self.save_target()
        self.service.resume()
        self.service.approval = "https://login.tailscale.com/admin/dns"
        self.assertEqual(self.control()["approval"], self.service.approval)
        self.web.now.return_value += 180
        self.fire()
        self.assertIsNone(self.service.gateway)
        self.assertIsNone(self.service._timer)
        self.assertEqual(self.control()["paused"], "approval")
        self.popen.assert_called_once()

    def test_repeated_exits_give_control_back_to_the_owner(self):
        self.save_target()
        self.service.resume()
        for count in (1, 2, 3):
            self.routes = mapping()
            self.assertEqual(self.control()["phase"], "active")
            self.assertEqual(self.popen.call_count, count)
            self.routes = {}
            self.assertEqual(self.control()["phase"], "retry")
            self.fire()
        self.assertEqual(self.control()["paused"], "exhausted")
        self.assertIsNone(self.service._timer)
        self.assertEqual(self.popen.call_count, 3)
        self.assertEqual(self.control("start")["phase"], "starting")
        self.assertEqual(self.popen.call_count, 4)

    def test_changing_saved_choice_on_disk_cancels_pending_reconnect(self):
        self.save_target()
        self.status = {"BackendState":"Starting"}
        self.service.resume()
        self.service.auto_file.unlink()
        self.status = connected()
        self.fire()
        self.assertIsNone(self.service._timer)
        self.popen.assert_not_called()

    def test_discovery_does_not_start_or_take_over_another_service(self):
        self.cli.return_value = None
        self.assertEqual(self.control("start")["phase"], "install")
        self.run.assert_not_called()
        self.cli.return_value = CLI
        for devices in ({"Online": False}, {"Tags": ["tag:test"]}, {"DNSName": "example.test"}):
            self.status = connected()
            self.status["Self"].update(devices)
            self.assertEqual(self.control("start")["phase"], "signin")
        self.status = {"BackendState": "NeedsLogin"}
        self.assertEqual(self.control()["phase"], "signin")
        self.status = connected()
        self.routes = subprocess.TimeoutExpired([CLI], 5)
        self.assertEqual(self.control("start")["phase"], "unavailable")
        self.routes = mapping()
        self.assertEqual(self.control("start")["phase"], "busy")
        self.routes = {}
        for action in ("status", "issue"):
            self.assertEqual(self.control(action)["phase"], "ready")
        self.listener.assert_not_called()
        self.popen.assert_not_called()

    def test_only_live_mac_can_manage_access(self):
        self.assertTrue(self.app.state()["linkAvailable"])
        self.control("start", 400, address="other")
        self.control("agent", 400)
        self.control("unknown", 400)
        self.assertEqual(self.app.send({"action": "link.start"}, remote=True).status, 403)
        self.assertEqual(self.app.send({"action": "link.start"}, origin="https://outside.test").status, 403)
        self.app.srv.live = False
        self.control("start", 403)
        self.app.srv.live = True
        self.popen.assert_not_called()
        self.activate()
        cookie = self.web.sign_in(self.control("issue")["code"]).cookie
        self.assertFalse(self.web.send(cookie=cookie).body["linkAvailable"])
        for action in ("start", "status", "issue", "agent", "revoke", "stop"):
            reply = self.web.send("/api/action", cookie=cookie, data={"action": "link." + action})
            self.assertEqual(reply.status, 403)
        self.assertEqual(self.control()["sessions"], 1)

    def test_resume_opt_in_checks_account_and_stop_clears_choice(self):
        self.service.resume()
        self.popen.assert_not_called()
        self.activate()
        self.assertFalse(self.control()["auto"])
        self.assertTrue(self.control("auto", enabled=True)["auto"])
        saved = self.service.auto_file
        self.assertNotIn(wire.LOGIN, saved.read_text())
        self.service._stop()
        self.routes = {}
        self.status["User"]["42"]["LoginName"] = "other@example.test"
        self.service.resume()
        self.assertIsNone(self.service.gateway)
        self.status = connected()
        self.service.resume()
        self.assertIs(self.service.gateway, self.gateway)
        self.routes = mapping()
        self.assertEqual(self.control()["phase"], "active")
        self.control("stop")
        self.assertFalse(saved.exists())
        self.service.resume()
        self.assertIsNone(self.service.gateway)

    def test_two_live_clients_cannot_overwrite_a_newer_revision(self):
        original = self.app.state()["workspaceRev"]
        first = self.app.send({"action":"todos.save", "title":"First edit"}, revision=original)
        self.assertEqual(first.status, 200)
        second = self.app.send({"action":"todos.save", "title":"Conflicting edit"}, revision=original)
        self.assertEqual(second.status, 409)
        self.assertIn("Another computer", second.body["error"])
        self.assertEqual(len(self.app.state()["todos"]), 1)
        self.assertEqual(self.app.send({"action":"todos.save", "title":"Try again"}, revision="bad").status, 400)
        fresh = self.app.send(path="/api/revision").body["workspaceRev"]
        self.assertGreater(fresh, original)
        self.assertEqual(self.app.send({"action":"todos.save", "title":"New edit"}, revision=fresh).status, 200)

    def test_foreground_lifecycle_codes_and_revocation(self):
        self.assertEqual(self.control("start")["phase"], "starting")
        self.assertNotIn("code", self.control("issue"))
        self.assertNotIn("code", self.control("agent", peer="home"))
        self.assertEqual(self.popen.call_args.args[0], [CLI, "serve", "--https=443", link.TARGET])
        self.assertEqual(self.popen.call_args.kwargs["env"]["TAILSCALE_BE_CLI"], "1")
        self.assertIs(self.gateway.computers, self.app.srv.computers)
        self.assertEqual(self.threads.return_value.start.call_count, 2)
        self.routes = {"Foreground": {"test": mapping()}}
        self.web.srv = self.gateway
        active = self.control("start")
        self.popen.assert_called_once()
        self.assertEqual((active["url"], active["login"]), (wire.URL + "/", wire.LOGIN))
        self.assertEqual((active["free"], active["expiresIn"]), (2, 0))
        first = self.control("issue")["code"]
        self.assertRegex(first, r"^[0-9]{6}$")
        self.assertNotIn("code", self.control())
        a = self.web.sign_in(first).cookie
        self.assertEqual(self.control()["expiresIn"], 0)
        second = self.control("issue")["code"]
        b = self.web.sign_in(second, client="100.100.0.11").cookie
        self.assertEqual(self.control()["sessions"], 2)
        self.control("issue", 409)
        invite = self.control("agent", peer="work")["code"]
        self.assertEqual(self.control("revoke")["sessions"], 0)
        self.assertEqual(self.web.send(cookie=a).status, 401)
        self.assertEqual(self.web.send(cookie=b, client="100.100.0.11").status, 401)
        self.exchange("pair", invite, 403)
        unused = self.control("issue")["code"]
        self.assertEqual(self.control("stop")["phase"], "ready")
        self.assertEqual(self.web.sign_in(unused).status, 401)
        self.gateway.shutdown.assert_called_once()
        self.gateway.server_close.assert_called_once()
        self.child.send_signal.assert_called_once_with(signal.SIGINT)
        self.service.stop()
        self.control("start", 409)

    def test_child_and_listener_startup_failures_cleanup(self):
        self.listener.side_effect = OSError("occupied")
        self.control("start", 409)
        self.popen.assert_not_called()
        self.listener.side_effect = None
        self.popen.side_effect = OSError("missing CLI")
        self.control("start", 409)
        self.gateway.shutdown.assert_called_once()
        self.gateway.server_close.assert_called_once()
        self.assertIsNone(self.service.gateway)
        self.assertEqual(self.control()["phase"], "ready")

    def test_changed_account_terminates_session_and_cancels_codes(self):
        self.activate()
        code = self.control("issue")["code"]
        invite = self.control("agent", peer="home")["code"]
        self.status["User"]["42"]["LoginName"] = "another@example.test"
        self.assertEqual(self.control()["phase"], "retry")
        self.assertIsNone(self.service.gateway)
        self.assertEqual(self.web.sign_in(code).status, 401)
        self.exchange("pair", invite, 403)
        self.gateway.server_close.assert_called_once()

    def test_conflicting_mapping_closes_active_browsers(self):
        self.activate()
        cookie = self.web.sign_in(self.control("issue")["code"]).cookie
        self.routes["AllowFunnel"] = {ADDRESS: True}
        self.assertEqual(self.control()["phase"], "busy")
        self.assertEqual(self.web.send(cookie=cookie).status, 401)
        self.gateway.server_close.assert_called_once()
        self.child.send_signal.assert_called_once_with(signal.SIGINT)

    def test_stale_process_cannot_advertise_approval_or_stop_a_new_session(self):
        self.activate()
        stale = Mock(stdout=io.StringIO("https://login.tailscale.com/admin/dns?node=old\n"))
        self.service._watch(stale)
        self.assertEqual(self.service.approval, "")
        self.assertTrue(stale.stdout.closed)
        self.assertEqual(self.control()["phase"], "active")
        self.gateway.shutdown.assert_not_called()
        self.child.poll.return_value = 1
        self.assertEqual(self.control()["phase"], "retry")
        self.child.send_signal.assert_not_called()
        self.gateway.server_close.assert_called_once()

    def test_approval_is_cleared_when_serve_exits(self):
        self.control("start")
        approval = "https://login.tailscale.com/admin/dns?node=example"
        self.child.stdout = io.StringIO("https://other.test/admin/example\nOpen " + approval + "\n")
        self.child.poll.return_value = 1
        self.child.wait.side_effect = lambda: self.assertEqual(self.service.approval, approval)
        self.service._watch(self.child)
        self.assertTrue(self.child.stdout.closed)
        self.assertEqual(self.service.approval, "")
        self.assertIsNone(self.service.gateway)
        self.gateway.server_close.assert_called_once()
        self.child.send_signal.assert_not_called()

    def test_ai_invites_are_short_lived_single_use_and_bound_to_one_pc(self):
        self.activate()
        self.control("agent", 400, peer="mac")
        old = self.control("agent", peer="home")["code"]
        invite = self.control("agent", peer="work")["code"]
        self.assertRegex(invite, r"^[0-9]{6}$")
        self.exchange("pair", old, 403)
        self.exchange("pair", invite, 400, peer="home")
        self.exchange("poll", invite, 403)
        self.assertEqual(self.web.sign_in(invite).status, 401)
        token = self.exchange("pair", invite)["code"]
        self.assertRegex(token, r"^OYU1\.work\.[A-Za-z0-9_-]{43}$")
        self.exchange("pair", invite, 403)
        self.control("agent", 409, peer="work")
        state = self.app.act("", "computers.status").body
        self.assertEqual([p["id"] for p in state["peers"] if p["paired"]], ["work"])
        self.assertNotIn(token, json.dumps(state))
        self.app.act("", "computers.unpair", peer="work")
        self.exchange("poll", token, 403)
        expired = self.control("agent", peer="home")["code"]
        self.web.now.return_value += 300
        self.exchange("pair", expired, 403)
        locked = self.control("agent", peer="home")["code"]
        for _ in range(5):
            self.exchange("pair", "000000" if locked != "000000" else "111111", 403)
        self.exchange("pair", locked, 403)
        fresh = self.control("agent", peer="home")["code"]
        self.app.act("", "computers.unpair", peer="home")
        self.exchange("pair", fresh, 403)

    def test_receiver_redeems_invitation_and_completes_a_real_builtin_task(self):
        self.activate()
        invite = self.control("agent", peer="home")["code"]
        calls = []

        def transport(host, data):
            self.assertEqual(host, wire.HOST)
            calls.append(data["action"])
            answer = self.exchange(**data)
            if data["action"] == "pair":
                self.app.act("", "computers.run", peer="home", agent="courses", lang="en")
            if data["action"] == "poll" and answer["task"] is None:
                raise KeyboardInterrupt
            return answer

        with patch("builtins.print") as log, self.assertRaises(KeyboardInterrupt):
            link_client.receiver(wire.HOST, invite, "", post=transport)
        self.assertEqual(calls, ["pair", "poll", "reply", "poll"])
        self.assertNotIn("OYU1.", str(log.call_args_list))
        job, = self.app.act("", "computers.status").body["jobs"]
        self.assertEqual((job["peer"], job["agent"], job["status"]), ("home", "courses", "done"))


if __name__ == "__main__":
    unittest.main()
