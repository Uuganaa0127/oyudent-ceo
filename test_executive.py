"""Integration tests for private CEO actions, version 1 upgrades and offline AI exports.

Uses the temporary HTTP wire fixture. All Ollama HTTP connections are mocked.
"""
import base64
import contextlib
import copy
import io
import json
from pathlib import Path
import sqlite3
import unittest
from unittest import mock

import local_ollama
import sample_data
import server
import test_server


class ExecutiveTests(unittest.TestCase):
    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.act = self.app.act
        self.state = self.app.state
        patcher = mock.patch.object(local_ollama.http.client, "HTTPConnection", autospec=True)
        self.transport = patcher.start()
        self.addCleanup(patcher.stop)

    def seed(self):
        with server.database(self.app.srv.db_file, True) as db:
            self.app.srv.demo_token = sample_data.populate(db)
        landing = self.app.send()
        self.assertEqual(landing.status, 200)
        self.assertTrue(landing.body["demo"])
        self.assertTrue(landing.body["user"]["admin"])
        self.assertTrue(landing.cookie)
        return landing.cookie

    def report(self, cookie):
        return self.act(cookie, "executive.export").body["report"]

    def test_v1_database_upgrade_preserves_sessions_receipts_and_audit(self):
        # server.SCHEMA is the original budget-only schema. Start without any module tables.
        folder = Path(self.app.directory.name) / "v1"
        folder.mkdir()
        legacy = folder / "oyudent.sqlite3"
        with contextlib.closing(sqlite3.connect(legacy)) as db:
            db.executescript(server.SCHEMA)
            names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertEqual(names - {"sqlite_sequence"},
                             {"accounts", "sessions", "invites", "budgets", "expenses", "audit"})
        self.app.srv.db_file = legacy
        owner = self.app.owner()
        staff = self.app.staff(owner)
        budget, receipt = test_server.key(), test_server.key()
        self.act(staff, "submit", id=budget, plan=test_server.sample())
        self.act(owner, "decide", id=budget, status="approved", approved=5000000)
        raw = b"%PDF-1.4\n%%EOF"
        self.act(staff, "spend", id=budget, expense=dict(id=receipt, amount=120000, line=1,
                 date="2027-05-01", payee="Tutor", detail="Assistant time",
                 receipt="data:application/pdf;base64," + base64.b64encode(raw).decode()))

        def snapshot():
            with server.database(legacy) as db:
                return {table: [tuple(r) for r in db.execute("SELECT * FROM " + table + " ORDER BY rowid")]
                        for table in ("accounts", "sessions", "budgets", "expenses", "audit")}
        before = snapshot()
        for _ in range(2):
            self.assertEqual(server.initialize(folder), legacy.resolve())
            self.assertEqual(snapshot(), before)
        state = self.state(owner)
        self.assertTrue(state["user"]["admin"])
        self.assertEqual(state["requests"], self.state(staff)["requests"])
        self.assertEqual(state["requests"][0]["expenses"][0]["id"], receipt)
        self.assertEqual(self.app.send(path="/api/receipt?id=" + receipt, cookie=staff).body, raw)
        self.assertEqual(state["executive"]["items"], [])
        self.assertEqual(state["payroll"]["entries"], [])
        self.assertEqual(state["feedback"]["responses"], [])
        self.assertEqual(state["strategy"]["goals"], [])
        self.assertEqual(self.report(owner)["budgets"]["recorded_spending"], 120000)

    def test_private_roles_and_action_lifecycle(self):
        owner = self.app.owner()
        staff = self.app.staff(owner)
        employee = self.state(staff)["user"]["id"]
        body = dict(owner=employee, kind="review", area="operations", rating=4, date="2001-01-01",
                    title="Private review", next="Follow-up with customer")
        for action in ("executive.create", "executive.close", "executive.export", "ollama.models", "ollama.ask"):
            with self.subTest(action=action):
                self.act("", action, 401, **body)
                self.act(staff, action, 403, **body)
        self.transport.assert_not_called()
        for patch in ({"kind":"task"}, {"area":"other"}, {"rating":0}, {"rating":6}, {"rating":True},
                      {"owner":test_server.key()}, {"date":"2027-02-29"}, {"next":" "}):
            self.act(owner, "executive.create", 400, **{**body, **patch})
        key = self.act(owner, "executive.create", **body).body["id"]
        self.assertEqual(self.state(owner)["executive"]["items"][0]["rating"], 4)
        self.assertEqual(self.state(staff)["executive"], {})
        self.assertNotIn("Private review", server.dump(self.state(staff)))
        self.assertEqual(self.report(owner)["follow_up"], {"open":1, "open_risks":0, "overdue":1})
        self.act(owner, "executive.close", 404, id=test_server.key(), outcome="Done")
        self.act(owner, "executive.close", 400, id=key, outcome=" ")
        self.act(owner, "executive.close", id=key, outcome="Resolved")
        self.act(owner, "executive.close", 409, id=key, outcome="Rewrite")
        saved = self.state(owner)["executive"]["items"][0]
        self.assertTrue(saved["closed"])
        self.assertEqual(saved["outcome"], "Resolved")
        self.assertEqual(self.report(owner)["follow_up"]["open"], 0)
        self.act(owner, "remove", id=employee)
        self.act(owner, "executive.create", 400, **body)

    def test_demo_restart_replaces_stale_local_cookie(self):
        token = self.seed()
        stale = token.split("=")[0] + "=oldsession"
        landing = self.app.send(cookie=stale)
        self.assertTrue(landing.body["user"]["admin"])
        self.assertEqual(landing.cookie,token)
        self.assertIsNone(self.app.send(cookie=stale,remote=True).body["user"])

    def test_demo_local_session_and_anonymous_aggregate_export(self):
        owner = self.seed()
        other = self.app.send(remote=True)
        self.assertIsNone(other.body["user"])
        self.assertFalse(other.body["demo"])
        self.assertFalse(other.cookie)
        with server.database(self.app.srv.db_file, True) as db:
            with self.assertRaises(server.Problem):
                sample_data.populate(db)
        state = self.state(owner)
        self.assertGreater(len(state["payroll"]["entries"]), 0)
        report = self.report(owner)
        self.assertEqual(local_ollama.validate(report), report)
        self.assertEqual(report["currency"], "MNT")
        self.assertEqual(report["budgets"]["pending"], 3)
        self.assertEqual(report["closed_courses_and_events"], dict(count=6, revenue=21605000,
                         recorded_costs=16739100, profit=4865900, margin_percent=22.52, attendees=144, contacts=54))
        self.assertEqual(report["customer_feedback"]["nps"], 50)
        self.assertEqual(report["follow_up"]["open_risks"], 1)
        self.assertEqual(report["current_week"]["submitted"],
                         sum(c["week"] == state["strategy"]["week"] for c in state["strategy"]["checkins"]))
        # An independent privacy check in addition to the reader's allowlist.
        def strings(value):
            if isinstance(value, str):
                yield value
            elif isinstance(value, dict):
                for entry in value.values():
                    yield from strings(entry)
            elif value is not None:
                self.assertIn(type(value), (int, float))
        self.assertCountEqual(list(strings(report)), ["oyudent-ceo/1", "MNT", "all_time_except_current_week",
                                                      report["as_of"], state["strategy"]["week"]])
        encoded = server.dump(report)
        for secret in (state["user"]["email"], state["user"]["name"], state["people"][1]["id"],
                       state["requests"][0]["plan"]["title"], state["executive"]["items"][0]["next"],
                       state["feedback"]["responses"][0]["comment"], state["feedback"]["campaigns"][0]["token"],
                       state["strategy"]["checkins"][0]["focus"], "payroll", "salary", "insurance"):
            self.assertNotIn(secret, encoded)
        self.transport.assert_not_called()

    def test_empty_data_and_realized_costs_skip_voided_payments(self):
        owner = self.app.owner()
        empty = self.report(owner)
        self.assertIsNone(empty["customer_feedback"]["nps"])
        self.assertIsNone(empty["closed_courses_and_events"]["margin_percent"])
        self.assertIsNone(empty["goals"]["mean_progress_percent"])
        self.assertIsNone(empty["current_week"]["mean_confidence"])
        self.assertEqual(local_ollama.validate(empty), empty)
        budget = test_server.key()
        self.act(owner, "submit", id=budget, plan=test_server.sample())
        self.assertEqual(self.report(owner)["budgets"]["requested_pending"], 6000000)
        self.act(owner, "decide", id=budget, status="approved", approved=1000000)
        for value in (1200000, 350000):
            expense = test_server.key()
            self.act(owner, "spend", id=budget, expense=dict(id=expense, amount=value, date="2027-05-01",
                     payee="Confidential supplier", detail="Materials", line=0))
        self.act(owner, "void", id=budget, expenseId=expense, reason="Duplicate")
        self.assertEqual(self.report(owner)["closed_courses_and_events"]["count"], 0)
        self.act(owner, "close", id=budget, result=dict(paid=2, free=1, revenue=1000000, contacts=6, notes="Done"))
        report = self.report(owner)
        self.assertEqual(report["budgets"]["recorded_spending"], 1200000)
        self.assertEqual(report["budgets"]["over_budget"], 1)
        self.assertEqual(report["closed_courses_and_events"], dict(count=1, revenue=1000000, recorded_costs=1200000,
                         profit=-200000, margin_percent=-20, attendees=3, contacts=6))
        self.assertNotIn("Confidential supplier", server.dump(report))

    def replies(self, *bodies, status=200):
        connection = self.transport.return_value
        connection.getresponse.side_effect = [
            mock.Mock(status=status, read=mock.Mock(return_value=server.dump(body).encode())) for body in bodies]
        return connection

    def test_only_loopback_model_calls_and_aggregate_prompt(self):
        owner = self.seed()
        report = self.report(owner)
        tags = {"models":[dict(name="small", size=100), dict(name="hosted:cloud", size=100),
                          dict(name="remote", remote_host="example.invalid", size=100),
                          dict(name="proxy", remote_model="other", size=100), dict(name="empty", size=0)]}
        conn = self.replies(tags, tags, {"model_info":{"format":"gguf"}}, {"response":"  Briefing ready  "})
        listing = self.app.send({"action":"ollama.models"}, cookie=owner)
        self.assertEqual(listing.status, 200)
        self.assertEqual(listing.body["models"], ["small"])
        question = "Гурван чухал ажлыг нэрлэ."
        data = dict(action="ollama.ask", report=report, model="small", question=question,
                    endpoint="https://example.invalid", extra="Never include this")
        response = self.app.send(data, cookie=owner)
        self.assertEqual(response.status, 200)
        self.assertEqual(response.body["answer"], "Briefing ready")
        self.assertEqual(self.transport.call_count, 4)
        for call in self.transport.call_args_list:
            self.assertEqual(call.args, ("127.0.0.1", 11434))
            self.assertGreater(call.kwargs["timeout"], 0)
        calls = [c.args for c in conn.request.call_args_list]
        self.assertEqual([c[:2] for c in calls], [("GET","/api/tags"), ("GET","/api/tags"),
                                                 ("POST","/api/show"), ("POST","/api/generate")])
        self.assertEqual(json.loads(calls[2][2]), {"model":"small"})
        generated = json.loads(calls[3][2])
        self.assertFalse(generated["stream"])
        self.assertEqual(generated["model"], "small")
        first, last = generated["prompt"].split("\nQuestion: ", 1)
        self.assertEqual(json.loads(first), report)
        self.assertEqual(last, question)
        self.assertNotIn("Never include this", server.dump(generated))
        self.assertEqual(conn.close.call_count, 4)

    def test_invalid_exports_and_nonlocal_models_block_generation(self):
        owner = self.app.owner()
        report = self.report(owner)
        ask = dict(model="small", question="Summary")
        for path, value in [(("payroll",), {}), (("as_of",),"tomorrow"), (("budgets","pending"),"text"),
                            (("goals","met"),True), (("current_week","monday"),"unknown"),
                            (("customer_feedback","topic_counts","comment"),"private")]:
            broken = copy.deepcopy(report)
            section = broken
            for key in path[:-1]:
                section = section[key]
            section[path[-1]] = value
            self.act(owner, "ollama.ask", 422, report=broken, **ask)
        self.transport.assert_not_called()
        local = {"models":[dict(name="small",size=100)]}
        conn = self.replies({"models":[]}, local, {"remote_model":"hosted","model_info":{"size":1}},
                            local, {"model_info":{}})
        for _ in range(3):
            self.act(owner, "ollama.ask", 422, report=report, **ask)
        self.assertNotIn("/api/generate", [c.args[1] for c in conn.request.call_args_list])
        self.replies({"error":"private details"}, status=503)
        result = self.act(owner, "ollama.models", 422)
        self.assertNotIn("private details", result.body["error"])
        conn.getresponse.side_effect = ConnectionRefusedError()
        self.act(owner, "ollama.models", 422)
        self.assertEqual(conn.close.call_count, 7)

    def test_offline_cli_preview_no_model_connection(self):
        report = self.report(self.app.owner())
        file = Path(self.app.directory.name) / "preview.json"
        file.write_text(server.dump(report), encoding="utf-8-sig")
        stream = io.StringIO()
        with mock.patch("sys.argv", ["local_ollama.py", str(file)]), contextlib.redirect_stdout(stream):
            local_ollama.main()
        self.assertEqual(json.loads(stream.getvalue()), report)
        self.transport.assert_not_called()


if __name__ == "__main__":
    unittest.main()
