"""Run python3 -B -m unittest test_payroll. Uses the isolated HTTP test harness."""
import json
import unittest
from uuid import uuid4

import test_server
import server


def key():
    return str(uuid4())


class PayrollTests(unittest.TestCase):
    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.person = self.app.state(self.staff)["user"]["id"]
        self.body = dict(id=key(), version=0, person=self.person, period="2028-02", mode="monthly",
                         rate=2000000, scheduled=160, hours=152.5, overtime=2.5, overtimeRate=20001,
                         bonus=50000, tax=100000, insurance=200000, other=10000, notes="Payroll secret")

    def save(self, expected=200, **kw):
        self.app.act(self.owner, "payroll.save", expected, **{**self.body, **kw})

    def row(self):
        return self.app.state(self.owner)["payroll"]["entries"][0]

    def test_proration_overtime_and_deductions(self):
        self.save(net=999, gross=10, regular=0, status="final", dept="Fake")
        r = self.row()
        self.assertEqual((r["name"], r["dept"], r["status"]), ("Staff", "Сургалт", "draft"))
        self.assertEqual((r["regular"], r["overtimePay"], r["gross"], r["deductions"], r["net"]),
                         (1906250, 50003, 2006253, 310000, 1696253))
        self.save(version=1, mode="hourly", rate=10001, hours=35.5, overtime=0, scheduled=0)
        r = self.row()
        self.assertEqual((r["regular"], r["net"], r["version"]), (355036, 95036, 2))

    def test_privacy_version_check_and_lock(self):
        self.save()
        self.assertEqual(self.app.state(self.staff)["payroll"], {})
        self.assertNotIn("Payroll secret", json.dumps(self.app.state(self.staff)))
        self.app.act("", "payroll.save", 401, **self.body)
        for action in ("payroll.save", "payroll.delete", "payroll.finalize"):
            self.app.act(self.staff, action, 403, **self.body)
        self.save(409, version=0)
        self.save(409, id=key())
        self.save(400, version=1, period="2027-03")
        self.app.act(self.owner, "payroll.finalize", 409, id=self.body["id"], version=0)
        self.app.act(self.owner, "payroll.finalize", id=self.body["id"], version=1, net=0)
        for action in ("payroll.save", "payroll.delete", "payroll.finalize"):
            self.app.act(self.owner, action, 409, **{**self.body, "version":2})
        self.assertEqual((self.row()["net"], self.row()["status"]), (1696253, "final"))
        with server.database(self.app.srv.db_file) as db:
            self.assertEqual([r[0] for r in db.execute("SELECT metadata FROM audit WHERE action LIKE 'payroll.%'")],
                             ["{}", "{}"])

    def test_manual_worker_reuse_and_draft_removal(self):
        self.save(person="", name="Teacher", dept="Training")
        first = self.row()
        self.assertTrue(first["manual"])
        self.assertNotIn(first["person"], json.dumps(self.app.state(self.staff)))
        self.save(409, id=key(), person="", name="Teacher", dept="Training")
        self.save(id=key(), period="2028-03", person=first["person"])
        second = self.row()
        self.assertEqual((second["name"], second["period"]), ("Teacher", "2028-03"))
        self.app.act(self.owner, "payroll.delete", id=second["id"], version=1)
        self.assertEqual(self.row(), first)

    def test_invalid_amounts_dates_hours_and_deductions(self):
        for change in (dict(rate=0), dict(mode="weekly"), dict(period="2028-13"), dict(period="2028-1"),
                       dict(hours=-1), dict(hours=1.123), dict(hours=170), dict(overtimeRate=0),
                       dict(scheduled=0), dict(overtime=550), dict(insurance=True), dict(tax=0.2),
                       dict(bonus=server.SAFE_INT), dict(other=3000000), dict(rate=server.SAFE_INT, mode="hourly"),
                       dict(allocations=[dict(budgetId=key(), hours=1)])):
            with self.subTest(change=change):
                self.save(400, **change)
        self.assertEqual(self.app.state(self.owner)["payroll"]["entries"], [])

    def test_allocations_private_exact_and_not_counted_again(self):
        ids = [key(), key(), key()]
        for i, identifier in enumerate(ids):
            plan = {**test_server.sample(), "title": f"Course {i}"}
            self.app.act(self.staff, "submit", id=identifier, plan=plan)
            self.save(400, allocations=[dict(budgetId=identifier,hours=1)])
            self.app.act(self.owner, "decide", id=identifier, status="approved", approved=1000000)
        before = self.app.state(self.staff)["requests"]
        alloc = [dict(budgetId=identifier, hours=1, cost=9999) for identifier in ids]
        self.save(400, allocations=alloc[:1] * 2)
        self.save(400, allocations=alloc, hours=2, tax=0, other=0, insurance=0)
        self.save(allocations=alloc, hours=3, scheduled=3, rate=2, tax=0, insurance=0, bonus=0,
                  other=0, overtime=0)
        row = self.row()
        self.assertEqual([a["cost"] for a in row["allocations"]], [1, 0, 1])
        self.assertEqual(row["gross"], 2)
        self.assertEqual(self.app.state(self.staff)["requests"], before)


if __name__ == "__main__":
    unittest.main()
