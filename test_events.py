"""Event workflow regression tests using temporary workspaces and local HTTP fixtures."""
import json
import unittest

import server
import test_server as fixtures


class EventTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.ceo = self.app.owner()
        self.act = self.app.act
        self.event = dict(kind="event", dept="Сургалт", title="Dental fair", due="2028-02-29",
                          eventType="Exhibition", venue="Main hall", capacity=120)

    def start(self, expected=200, **changes):
        return self.act(self.ceo, "workflow.start", expected, **{**self.event, **changes}).body

    def work(self, section="projects"):
        return self.app.state(self.ceo)["workflow"][section]

    def budget(self, kind):
        key = fixtures.key()
        self.act(self.ceo, "submit", id=key, plan=dict(fixtures.sample(), kind=kind))
        return key

    def test_event_fields_and_validation(self):
        self.start(400, due="")
        self.start(400, due="2027-02-29")
        self.start(400, eventType="x" * 101)
        self.start(400, venue="x" * 241)
        self.start(400, starter="invalid")
        for bad in (False, -1, 2.5, "5", 1000001):
            self.start(400, capacity=bad)
        self.assertEqual(self.work(), [])
        key = self.start()
        event, = self.work()
        self.assertTrue(event["isEvent"])
        self.assertEqual(event["courseDate"], self.event["due"])
        self.assertEqual({k: event[k] for k in self.event}, self.event)
        self.act(self.ceo, "workflow.project", status="active", **key,
                 venue=" East hall ", eventType="Forum", capacity=200)
        self.act(self.ceo, "workflow.project", 409, status="active", **key, capacity=99)
        updated, = self.work()
        self.assertEqual((updated["venue"], updated["eventType"], updated["capacity"]), ("East hall", "Forum", 200))

    def test_bilingual_templates_and_rescheduling(self):
        for lang, title, step in (("en", "Invite guests", "Prepare the event report"),
                                  ("mn", "Зочдод урилга хүргүүлэх", "Арга хэмжээний тайлан бэлтгэх")):
            with self.subTest(lang=lang):
                event = self.start(starter=lang)
                def tasks():
                    return [x for x in self.work("tasks") if x["project"] == event["id"]]
                initial = tasks()
                self.assertEqual([x["offset"] for x in initial], [-21, -10, -1, 2])
                self.assertEqual([x["due"] for x in initial],
                                 ["2028-02-08", "2028-02-19", "2028-02-28", "2028-03-02"])
                self.assertEqual([len(x["checklist"]) for x in initial], [3, 2, 3, 2])
                self.assertEqual(initial[1]["title"], title)
                self.assertEqual(initial[-1]["checklist"][-1]["title"], step)
                self.act(self.ceo, "workflow.task", id=initial[0]["id"], rev=1,
                         title=initial[0]["title"], due="2028-02-03")
                for i in range(2):
                    self.act(self.ceo, "workflow.toggle", id=initial[1]["id"], step=i, rev=i+1)
                self.act(self.ceo, "workflow.project", **event, status="active", courseDate="2029-01-01")
                moved = tasks()
                self.assertNotIn("offset", moved[0])
                self.assertTrue(moved[1]["done"])
                self.assertEqual([x["due"] for x in moved],
                                 ["2028-02-03", "2028-02-19", "2028-12-31", "2029-01-03"])
                updated = next(x for x in self.work() if x["id"] == event["id"])
                self.assertEqual((updated["courseDate"], updated["due"]), ("2029-01-01", "2029-01-01"))
                self.assertEqual((updated["totalSteps"], updated["completedSteps"]), (10, 2))

    def test_matching_budget_kind_and_no_duplicates(self):
        event, course = self.budget("event"), self.budget("course")
        self.start(400, budget=course)
        self.act(self.ceo, "workflow.start", 400, kind="course", title="Training",
                 dept=self.event["dept"], due=self.event["due"], budget=event)
        self.assertEqual(self.work(), [])
        self.start(budget=event)
        self.start(409, budget=event)
        plan, = self.work()
        self.assertEqual(plan["courseBudgetId"], event)
        self.assertTrue(plan["isEvent"])
        self.act(self.ceo, "coursebudget.save", 409, id=plan["id"], rev=0, lines=[], income=0, received=0)

    def test_legacy_course_linked_to_event_budget(self):
        key = self.budget("event")
        pid = self.start(budget=key)["id"]
        # Version 2.5.1 stored event plans as courses, without event-specific fields.
        with server.database(self.app.srv.db_file, True) as db:
            data = json.loads(db.execute("SELECT data FROM workflow_items WHERE id=?", (pid,)).fetchone()[0])
            data["kind"] = "course"
            for field in ("venue", "capacity", "eventType", "workType"):
                data.pop(field, None)
            db.execute("UPDATE workflow_items SET data=? WHERE id=?", (server.dump(data), pid))
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        legacy, = self.work()
        self.assertTrue(legacy["isEvent"])
        self.assertEqual((legacy["id"], legacy["courseBudgetId"], legacy["courseDate"]), (pid, key, self.event["due"]))
        self.start(409, budget=key)
        self.act(self.ceo, "workflow.project", id=pid, rev=legacy["rev"], status="active",
                 eventType="Conference", courseDate="2028-05-01")
        updated, = self.work()
        self.assertTrue(updated["isEvent"])
        self.assertEqual((updated["courseDate"], updated["eventType"]), ("2028-05-01", "Conference"))

    def test_event_access_and_private_independent_budget(self):
        staff = self.app.staff(self.ceo)
        other = self.app.staff(self.ceo, "other@example.test", dept="Sales")
        self.act("", "workflow.start", 401, **self.event)
        self.act(staff, "workflow.start", 403, **self.event)
        event = self.start(starter="en")
        self.act(staff, "workflow.project", 403, status="active", **event, venue="Elsewhere")
        self.act(other, "workflow.project", 404, status="active", **event, venue="Elsewhere")
        for section in ("projects", "tasks"):
            self.assertEqual(self.app.state(other)["workflow"][section], [])
        budget = dict(id=event["id"], rev=0, lines=[dict(title="Catering", cost=50000, paid=60000)],
                      income=100000, received=80000)
        self.act(staff, "coursebudget.save", 403, **budget)
        self.act(self.ceo, "coursebudget.save", **budget)
        self.assertEqual(self.app.state(staff)["coursebudget"], {})
        state = self.app.state(self.ceo)
        self.assertEqual(state["requests"], [])
        item, = state["coursebudget"]["items"]
        self.assertEqual((item["id"], item["plannedNet"], item["actualNet"]), (event["id"], 50000, 20000))
        self.assertEqual(self.work()[0]["rev"], 1)
