"""Course estimates and actual payments through the temporary HTTP test fixture."""
import unittest

import server
import test_server as fixtures


class CourseBudgetTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.ceo = self.app.owner()
        self.act = self.app.act
        self.course = self.act(self.ceo, "workflow.start", kind="course", dept="Сургалт",
                               title="Scanner course", due="2028-02-29").body["id"]
        self.data = dict(id=self.course, rev=0, income=500000, received=250000, lines=[
            dict(title=" Танхим ", cost=200000, paid=225000),
            dict(title="Materials", cost=50000), dict(title="Taxi", paid=40000)])

    def save(self, expected=200, **changes):
        return self.act(self.ceo, "coursebudget.save", expected, **{**self.data, **changes}).body

    def items(self):
        return self.app.state(self.ceo)["coursebudget"]["items"]

    def test_totals_overspend_revisions_and_restart(self):
        first = self.save()
        self.assertEqual((first["id"], first["rev"]), (self.course, 1))
        item, = self.items()
        self.assertEqual(item["lines"], [dict(title="Танхим", cost=200000, paid=225000),
                                        dict(title="Materials", cost=50000, paid=0),
                                        dict(title="Taxi", cost=0, paid=40000)])
        self.assertEqual((item["cost"], item["paid"], item["remaining"]), (250000, 265000, -15000))
        self.assertEqual((item["plannedNet"], item["actualNet"]), (250000, -15000))
        self.assertTrue(item["updated"])
        self.save(409, income=1)
        self.assertEqual(self.items(), [item])
        self.assertEqual(self.save(rev=1, received=300000)["rev"], 2)
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        updated, = self.items()
        self.assertEqual((updated["rev"], updated["actualNet"]), (2, 35000))
        history = self.act(self.ceo, "versions.list", kind="coursebudget", item=self.course).body
        self.assertEqual(len(history["entries"]), 2)
        state = self.app.state(self.ceo)
        self.assertEqual(state["requests"], [])
        self.assertEqual(state["workflow"]["projects"][0]["rev"], 1)

    def test_private_across_roles(self):
        self.save()
        staff = self.app.staff(self.ceo)
        self.assertEqual(self.app.state(staff)["coursebudget"], {})
        self.act(staff, "coursebudget.save", 403, **self.data)
        self.act("", "coursebudget.save", 401, **self.data)
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent / "manager", manager=True)
        self.app.srv.manager = True
        manager = self.app.owner()
        self.assertEqual(self.app.state(manager)["coursebudget"], {})
        self.act(manager, "coursebudget.save", 403, **self.data)

    def test_ordinary_and_missing_projects(self):
        other = self.act(self.ceo, "workflow.start", title="Warehouse").body["id"]
        self.save(404, id=other)
        self.save(404, id=fixtures.key())
        self.save(400, id="bad")
        self.assertEqual(self.items(), [])

    def test_linked_requests_cannot_have_a_parallel_budget(self):
        plan = fixtures.sample()
        direct, related = fixtures.key(), fixtures.key()
        for key in (direct, related):
            self.act(self.ceo, "submit", plan=plan, id=key)
        course = self.act(self.ceo, "workflow.start", kind="course", dept=plan["dept"], budget=direct,
                          title=plan["title"], due=plan["date"]).body["id"]
        proposal = self.act(self.ceo, "workflow.proposal", dept=plan["dept"], budget=related,
                            title="Training", summary="Workshop", benefit="Skills", income=0, contacts=0,
                            owner=self.app.state(self.ceo)["user"]["id"], due="2027-04-07").body
        linked = self.act(self.ceo, "workflow.decision", id=proposal["id"], rev=proposal["rev"],
                          decision="approved").body["project"]
        before = self.app.state(self.ceo)["requests"]
        self.save(409, id=course)
        self.save(409, id=linked)
        self.assertEqual(self.items(), [])
        self.assertEqual(self.app.state(self.ceo)["requests"], before)

    def test_strict_payload_and_total_limits(self):
        for key in ("income", "received", "rev"):
            for value in (False, None, "0", -1, 1.1, server.SAFE_INT + 1):
                self.save(400, **{key: value})
        for bad in (None, {}, "bad", [None], [dict(title="No amounts")], [dict(cost=5)],
                    [dict(title="   ", paid=5)], [dict(title="x" * 241, paid=0)],
                    [dict(title="A", cost=0, paid=-1)], [dict(title="A", cost=True)],
                    [dict(title="A", paid=0.1)], [dict(title="A", cost="1")],
                    [dict(title="A", cost=0, approved=True)], [dict(title="A", cost=1)] * 201,
                    [dict(title="A", paid=server.SAFE_INT), dict(title="B", paid=1)],
                    [dict(title="A", cost=server.SAFE_INT), dict(title="B", cost=1)]):
            self.save(400, lines=bad)
        self.save(400, actualNet=10)
        self.act(self.ceo, "coursebudget.approve", 400, **self.data)
        self.assertEqual(self.items(), [])
        self.save(lines=[])
        self.assertEqual(self.items()[0]["plannedNet"], self.data["income"])
