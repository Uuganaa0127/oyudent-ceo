"""CEO-only course and event reports using the temporary HTTP fixture."""
import unittest

import server
import test_server as fixtures


class RecapTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.ceo = self.app.owner()
        self.act = self.app.act
        self.course = self.act(self.ceo, "workflow.start", kind="course", dept="Сургалт",
                               title="Scanner workshop", due="2026-02-10").body["id"]
        self.data = dict(plan=self.course, rev=0, status="ready", date="2026-02-10", location="Улаанбаатар",
                         recipient="Director", attendance=0, outcomes="Completed training", lessons="Extend practice",
                         followup="Request feedback", owner="Trainer", deadline="2026-02-11")

    def save(self, expected=200, **changes):
        return self.act(self.ceo, "recap.save", expected, **{**self.data, **changes}).body

    def items(self):
        return self.app.state(self.ceo)["recap"]["items"]

    def test_draft_and_ready_on_distinct_plans(self):
        self.act(self.ceo, "recap.save", plan=self.course, status="draft", date="2026-02-10", rev=0)
        draft, = self.items()
        self.assertEqual((draft["status"], draft["attendance"], draft["finance"]), ("draft", None, None))
        self.save(409)
        result = self.save(rev=1)
        self.assertEqual(result["rev"], 2)
        self.save(409, rev=1, recipient="stale edit")
        course, = self.items()
        self.assertEqual((course["status"], course["kind"], course["attendance"]), ("ready", "course", 0))
        self.assertEqual(course["recipient"], self.data["recipient"])
        event = self.act(self.ceo, "workflow.start", kind="event", title="Summit", due="2026-02-10").body["id"]
        self.save(plan=event, attendance=15)
        event_report, unchanged = self.items()
        self.assertEqual(unchanged, course)
        self.assertEqual((event_report["plan"], event_report["kind"], event_report["rev"]), (event, "event", 1))
        history = self.act(self.ceo, "versions.list", kind="recap", item=self.course).body
        self.assertEqual(len(history["entries"]), 2)

    def test_snapshot_restarts_and_explicit_update(self):
        def budget(rev, paid):
            self.act(self.ceo, "coursebudget.save", id=self.course, rev=rev, income=50000,
                     received=20000, lines=[dict(title="Hall", cost=10000, paid=paid)])
        budget(0, 12000)
        expected = dict(cost=10000, paid=12000, income=50000, received=20000, plannedNet=40000, actualNet=8000)
        self.save(expectedFigures=expected)
        budget(1, 23000)
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        self.assertEqual(self.items()[0]["finance"], expected)
        self.save(409, rev=1, expectedFigures=expected)
        self.save(rev=1, refreshFigures=False, expectedFigures=expected)
        self.assertEqual(self.items()[0]["finance"], expected)
        self.save(rev=2, refreshFigures=True)
        self.assertEqual(self.items()[0]["finance"], dict(expected, paid=23000, actualNet=-3000))

    def test_linked_budget_includes_unallocated_excludes_voids(self):
        plan, key = fixtures.sample(), fixtures.key()
        self.act(self.ceo, "submit", id=key, plan=plan)
        course = self.act(self.ceo, "workflow.start", kind="course", dept=plan["dept"], budget=key,
                          title=plan["title"], due=plan["date"]).body["id"]
        self.act(self.ceo, "decide", id=key, status="approved", approved=6000000)
        for line, amount in ((-1, 5000), (0, 8000), (1, 9000)):
            expense = dict(id=fixtures.key(), line=line, date=plan["date"], detail="Receipt",
                           payee="Supplier", amount=amount)
            self.act(self.ceo, "spend", id=key, expense=expense)
        self.act(self.ceo, "void", id=key, expenseId=expense["id"], reason="Duplicate")
        result = dict(paid=1, free=0, revenue=350000, contacts=1, notes="Completed")
        self.act(self.ceo, "close", id=key, result=result)
        before = self.app.state(self.ceo)["requests"]
        self.save(plan=course)
        self.assertEqual(self.items()[0]["finance"], dict(cost=6000000, paid=13000, income=7000000,
                         received=350000, plannedNet=1000000, actualNet=337000))
        self.assertEqual(self.app.state(self.ceo)["requests"], before)

    def test_private_across_roles(self):
        self.save()
        staff = self.app.staff(self.ceo)
        self.assertEqual(self.app.state(staff)["recap"], {})
        self.act(staff, "recap.save", 403, **self.data)
        self.act("", "recap.save", 401, **self.data)
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent / "manager", manager=True)
        self.app.srv.manager = True
        manager = self.app.owner()
        self.assertEqual(self.app.state(manager)["recap"], {})
        self.act(manager, "recap.save", 403, **self.data)

    def test_invalid_and_incomplete_reports(self):
        other = self.act(self.ceo, "workflow.start", title="Warehouse").body["id"]
        self.save(404, plan=other)
        self.save(404, plan=fixtures.key())
        self.save(400, status="sent")
        self.save(400, date="2026-02-29")
        self.save(400, deadline="2026-02-29")
        self.save(400, finance={"paid": 10})
        self.save(400, refreshFigures=1)
        self.save(400, lessons="x" * 4001)
        for key in ("location", "recipient", "outcomes", "lessons", "followup", "deadline", "owner"):
            self.save(400, **{key: " "})
        for bad in (True, None, "0", -1, 2.5, server.SAFE_INT + 1):
            self.save(400, attendance=bad)
        self.assertEqual(self.items(), [])
        self.save(followup="", deadline="", owner="")
