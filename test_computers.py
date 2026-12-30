"""Two isolated agent clients, one temporary Live database, no sockets or real models."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import unittest
from unittest import mock

import agent_packets
import computers
import server
import test_server


class ComputerTests(unittest.TestCase):
    def setUp(self):
        self.app = app = test_server.AppTests()
        self.addCleanup(app.doCleanups)
        app.setUp()
        folder = Path(app.directory.name) / "live"
        app.srv.db_file = server.initialize(folder, personal=True)
        app.srv.lan = False
        app.srv.lan_url = ""
        app.srv.personal = app.srv.live = True
        self.now = 1798617420
        clock = mock.patch("time.time", side_effect=lambda: self.now)
        clock.start()
        self.addCleanup(clock.stop)
        self.restart()

    def restart(self):
        self.host = self.app.srv.computers = computers.Computers(self.app.srv.db_file)

    def call(self, action="status", remote=False, **fields):
        result = self.host.manage(dict(action="computers." + action, **fields), remote=remote)
        self.assertTrue(result["ok"])
        return result

    def peer(self, name):
        return next(p for p in self.call()["peers"] if p["id"] == name)

    def pair(self, name="home"):
        code = self.call("create", peer=name)["code"]
        self.assertTrue(code)
        self.assertTrue(self.peer(name)["paired"])
        return code

    def run_check(self, peer="home", agent="ceo", lang="en", **fields):
        return self.call("run", peer=peer, agent=agent, lang=lang, **fields)["jobs"][0]

    def poll(self, code, model=""):
        result = self.host.exchange(dict(action="poll", code=code, model=model))
        self.assertTrue(result["ok"])
        return result["task"]

    def reply(self, code, packet):
        result = self.host.exchange(dict(action="reply", code=code, packet=packet))
        self.assertTrue(result["ok"])

    def test_host_only_live_interface_and_private_credentials(self):
        app = self.app
        app.srv.live = False
        self.assertFalse(app.state()["computersAvailable"])
        app.act("", "computers.status", 403)
        app.srv.live = True
        self.assertTrue(app.state()["computersAvailable"])
        self.assertEqual(app.act("", "computers.status").body["jobs"], [])
        action = dict(action="computers.create", peer="home")
        self.assertEqual(app.send(action, remote=True).status, 403)
        self.assertEqual(app.send(action, origin="https://external.invalid").status, 403)
        code = app.act("", "computers.create", peer="home").body["code"]
        self.assertNotIn(code, json.dumps(app.state()))
        self.assertNotIn(code, json.dumps(app.act("", "computers.status").body))
        self.assertNotIn(code, json.dumps(self.call(remote=True)))
        app.srv.lan = True
        app.act("", "computers.status", 403)

    def test_only_known_pc_roles_and_tailscale_addresses(self):
        self.assertEqual({p["id"] for p in self.call()["peers"]}, {"mac", "home", "work"})
        for peer in ("mac", "other", "", None):
            with self.subTest(peer=peer), self.assertRaises(server.Problem):
                self.call("create", peer=peer)
        for value in ("100.63.255.255", "100.128.0.0", "192.168.1.1", "127.0.0.1",
                      "not-an-ip", "100.70.1.1:80", "100.70.1.1/path", "https://100.70.1.1"):
            with self.subTest(value=value), self.assertRaises(server.Problem):
                self.call("address", peer="work", address=value)
        for peer, value in (("mac", "100.64.0.1"), ("home", "100.127.255.254"),
                            ("work", "100.74.8.9"), ("work", "")):
            self.call("address", peer=peer, address=value)
            self.assertEqual(self.peer(peer)["address"], value)
        self.assertFalse(self.peer("home")["paired"])
        with self.assertRaises(server.Problem):
            self.run_check()

    def test_remote_workspace_can_send_checks_but_cannot_manage_pairing(self):
        home = self.pair()
        for action, values in (("address", {"address": "100.70.1.1"}), ("create", {}), ("unpair", {})):
            with self.subTest(action=action), self.assertRaises(server.Problem):
                self.call(action, remote=True, peer="work" if action == "create" else "home", **values)
        self.assertFalse(self.peer("work")["paired"])
        self.assertTrue(self.peer("home")["paired"])
        queued = self.run_check(remote=True)
        self.assertEqual(queued["status"], "queued")
        self.assertEqual(self.poll(home)["id"], queued["id"])
        self.assertEqual(self.call(remote=True)["jobs"][0]["status"], "sent")
        with self.assertRaises(server.Problem):
            self.host.exchange(dict(action="computers.status", code=home))

    def test_only_selected_device_gets_task_and_can_return_answer(self):
        home, work = self.pair(), self.pair("work")
        queued = self.run_check(peer="work")
        self.assertIsNone(self.poll(home))
        task = self.poll(work)
        self.assertEqual((task["source"], task["target"], task["id"]), ("mac", "work", queued["id"]))
        self.assertNotIn(work, json.dumps(task))
        self.assertIsNone(self.poll(work))
        self.restart()
        self.assertIsNone(self.poll(work))
        packet = agent_packets.make_response(task, "", self.now)
        with self.assertRaises(server.Problem):
            self.reply(home, packet)
        for change in (dict(source="home"), dict(target="work"), dict(agent="hr"), dict(model="unexpected"),
                       dict(id=test_server.key()), dict(text=""), dict(ok=1), dict(extra=1)):
            with self.subTest(change=change), self.assertRaises(server.Problem):
                self.reply(work, {**packet, **change})
        self.assertEqual(self.call()["jobs"][0]["status"], "sent")
        self.reply(work, packet)
        self.restart()
        done, = self.call()["jobs"]
        self.assertEqual(done["status"], "done")
        self.assertIn("Open this month", done["text"])
        self.assertEqual(done["peer"], "work")
        with self.assertRaises(server.Problem):
            self.reply(work, {**packet, "text": "Duplicate"})
        self.assertEqual(self.call()["jobs"], [done])

    def test_concurrent_poll_can_claim_a_job_only_once(self):
        home = self.pair()
        job = self.run_check()
        with ThreadPoolExecutor(max_workers=2) as pool:
            claims = list(pool.map(self.poll, [home, home]))
        self.assertEqual([c["id"] for c in claims if c], [job["id"]])

    def test_offline_queue_delivers_submission_time_counts_without_records(self):
        code = self.pair()
        first = self.run_check()
        plan = dict(test_server.sample(), title="Private course record")
        key = test_server.key()
        self.app.act("", "submit", id=key, plan=plan)
        second = self.run_check()
        for item, expected in ((first, 0), (second, 1)):
            task = self.poll(code)
            self.assertEqual(task["id"], item["id"])
            self.assertNotIn(key, json.dumps(task))
            self.assertNotIn(plan["title"], json.dumps(task))
            counts = {fact["label"]: fact["value"] for fact in task["facts"]}
            self.assertEqual(counts["Pending decisions"], expected)
            self.reply(code, agent_packets.make_response(task, "", self.now))
        self.assertEqual(self.app.state()["requests"][0]["status"], "pending")

    def test_unpair_stops_polling_and_invalidates_old_answers(self):
        code = self.pair()
        self.run_check()
        response = agent_packets.make_response(self.poll(code), "", self.now)
        self.run_check()
        self.call("unpair", peer="home")
        self.assertFalse(self.peer("home")["paired"])
        with self.assertRaises(server.Problem):
            self.poll(code)
        with self.assertRaises(server.Problem):
            self.reply(code, response)
        fresh = self.pair()
        self.assertNotEqual(fresh, code)
        self.assertIsNone(self.poll(fresh))
        with self.assertRaises(server.Problem):
            self.reply(fresh, response)
        self.assertFalse(any(j["status"] in ("queued", "sent", "done") for j in self.call()["jobs"]))

    def test_expired_delivered_and_queued_tasks(self):
        code = self.pair()
        self.run_check()
        task = self.poll(code)
        self.run_check()
        self.now += 86401
        self.assertIsNone(self.poll(code))
        # Even a freshly timestamped response cannot reopen an expired task.
        reply = agent_packets.make_response(task, "", task["created"])
        with self.assertRaises(server.Problem):
            self.reply(code, {**reply, "created": self.now})
        self.assertEqual([j["status"] for j in self.call()["jobs"]], ["expired", "expired"])

    def test_custom_question_and_model_are_chosen_on_different_devices(self):
        code = self.pair()
        for fields in (dict(agent="unknown"), dict(lang="other"), dict(question="x" * 1201),
                       dict(question=["plain text only"]), dict(model="should-be-chosen-on-device")):
            with self.subTest(fields=fields), self.assertRaises(server.Problem):
                self.run_check(**fields)
        question = "Өнөөдөр юуг түрүүлж шалгах вэ?"
        self.run_check(agent="projects", lang="mn", question=question)
        task = self.poll(code, "test-local:1")
        self.assertEqual(task["question"], question)
        self.assertEqual(self.peer("home")["model"], "test-local:1")
        self.assertTrue(self.peer("home")["seen"])
        with mock.patch.object(agent_packets.agents, "generate",
                               return_value={"report": {"answer": "Туршилт"}}) as generate:
            packet = agent_packets.make_response(task, "test-local:1", self.now)
            generate.assert_called_once()
            self.assertEqual(generate.call_args.args[0]["report"]["prompt"], question)
        self.reply(code, packet)
        result, = self.call()["jobs"]
        self.assertEqual(result["text"], "Туршилт")
        self.assertEqual(result["question"], question)
        self.assertEqual(result["model"], "test-local:1")
        self.assertEqual(result["status"], "done")

    def test_no_model_cannot_claim_to_answer_free_text(self):
        code = self.pair()
        self.run_check(question="What needs attention?")
        task = self.poll(code)
        answer = agent_packets.make_response(task, "", self.now)
        self.assertFalse(answer["ok"])
        self.reply(code, answer)
        job, = self.call()["jobs"]
        self.assertEqual(job["status"], "failed")
        self.assertTrue(job["text"])

    def test_all_builtin_checks_return_in_both_languages(self):
        code = self.pair()
        for agent in ("ceo", "projects", "hr", "finance", "courses", "events", "social"):
            for lang in ("en", "mn"):
                self.run_check(agent=agent, lang=lang)
                task = self.poll(code)
                self.assertEqual((task["agent"], task["lang"]), (agent, lang))
                self.reply(code, agent_packets.make_response(task, "", self.now))
        jobs = self.call()["jobs"]
        self.assertEqual(len(jobs), 14)
        self.assertTrue(all(job["status"] == "done" and job["text"] for job in jobs))


if __name__ == "__main__":
    unittest.main()
