"""Exercise the monthly task API against an isolated SQLite database."""
import tempfile
import unittest
from unittest.mock import patch


import sample_data
import server
import test_server as base


class MonthlyTests(unittest.TestCase):
    def setUp(self):
        self.app = base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.person = self.app.state(self.staff)["user"]["id"]
        self.profile = dict(contract="full", mode="monthly", scheduled=168, rate=0,
                            overtimeRate=0, code="T1", company="Oyudent LLC")
        self.act = self.app.act
        self.act(self.owner, "hr.save", person=self.person, rev=0, **self.profile)
        self.task = dict(title="Check workshop stock", period="2027-01", person=self.person,
                         rev=0, due="2027-01-31", priority="high", note="8 kits")

    def save(self, expected=200, **changes):
        return self.act(self.owner, "monthly.save", expected, **{**self.task, **changes}).body

    def items(self, user=None):
        return self.app.state(user or self.owner)["monthly"]["items"]

    def test_staff_scope_and_company_visibility(self):
        other = self.app.staff(self.owner, "second@example.test")
        private = self.save(company="Ignored")["id"]
        shared = self.save(person="", company="  OYUDENT   llc ")["id"]
        public = self.save(person="", company="")["id"]
        self.save(person="", company="Centech LLC")
        other_task = self.save(person=self.app.state(other)["user"]["id"])["id"]
        self.assertEqual(len(self.items()), 5)
        self.assertEqual({r["id"] for r in self.items(self.staff)}, {private, shared, public})
        self.assertEqual({r["id"] for r in self.items(other)}, {public, other_task})
        self.act("", "monthly.save", 401, **self.task)
        self.act(self.staff, "monthly.save", 403, **self.task)
        self.act(self.staff, "monthly.remove", 403, id=private, rev=1)
        self.act(self.staff, "monthly.copy", 403)
        self.act(self.staff, "monthly.toggle", 404, id=shared, rev=1, done=True)
        self.act(other, "monthly.toggle", 404, id=private, rev=1, done=True, person=self.person)
        self.act(self.staff, "monthly.toggle", id=private, rev=1, done=True, title="Ignored", person="")
        value = next(x for x in self.items() if x["id"] == private)
        self.assertEqual((value["title"], value["company"], value["person"]),
                         (self.task["title"], "Oyudent LLC", self.person))
        self.assertTrue(value["done"] and value["completed"])
        self.act(self.staff, "monthly.toggle", id=private, rev=2, done=False)
        self.assertFalse(next(x for x in self.items() if x["id"] == private)["completed"])
        self.app.srv.surveys_only = True
        self.assertEqual(self.app.send(dict(action="monthly.save", **self.task),
                                       cookie=self.owner, remote=True).status, 403)

    def test_edit_stale_revision_reassignment_removal_and_history(self):
        key = self.save(done=True, completed="untrusted", copied=True)["id"]
        item, = self.items()
        self.assertFalse(item["done"] or item["completed"] or item["copied"])
        self.save(id=key, rev=1, title="Review sales plan", person="", company="Centech LLC")
        self.assertFalse(self.items(self.staff))
        self.save(409, id=key, rev=1)
        self.act(self.owner, "monthly.toggle", 409, id=key, rev=1, done=True)
        self.act(self.owner, "monthly.remove", 409, id=key, rev=1)
        self.assertEqual(self.items()[0]["title"], "Review sales plan")
        self.act(self.owner, "monthly.remove", id=key, rev=2)
        self.assertFalse(self.items())
        self.save(404, id=key, rev=2)
        history = self.act(self.owner, "versions.list", kind="monthly", item=key).body["entries"]
        self.assertEqual([x["action"] for x in history], ["monthly.remove", "monthly.save", "monthly.save"])
        self.assertEqual(history[0]["title"], "Review sales plan")

    def test_validation_and_hr_only_employee(self):
        for data in (dict(period="2027-13"), dict(period="2027-1"), dict(period="2027-00"),
                     dict(due="2027-02-01"), dict(due="2027-02-29", period="2027-02"),
                     dict(title=" "), dict(priority="later"), dict(note="x"*1201), dict(rev=True),
                     dict(company="x"*121, person=""), dict(person=False)):
            with self.subTest(data=data):
                self.save(400, **data)
        self.save(404, person=base.key())
        self.assertFalse(self.items())
        member = dict(self.profile, code="T2", name="Ану", dept="Training", company="Custom employer")
        person = self.act(self.owner, "hr.save", **member, rev=0).body["id"]
        key = self.save(person=person)["id"]
        self.assertEqual(self.items()[0]["company"], member["company"])
        self.act(self.owner, "hr.save", **member, person=person, active=False, rev=1)
        self.save(404, person=person)
        self.act(self.owner, "monthly.toggle", 400, id=key, rev=1, done="true")
        self.assertEqual(self.copy([key])["skipped"], 1)
        self.save(id=key, rev=1, person=self.person)
        self.assertEqual(self.items(self.staff)[0]["id"], key)

    def copy(self, ids, period="2027-01", expected=200):
        return self.act(self.owner, "monthly.copy", expected, period=period,
                        items=[dict(id=key, rev=1) for key in ids]).body

    def test_copy_selected_open_once_short_month_and_year_boundary(self):
        first = self.save()["id"]
        second = self.save(person="", company="Other", due="")["id"]
        ignored = self.save()["id"]
        self.act(self.owner, "monthly.toggle", id=ignored, rev=1, done=True)
        self.copy([first, ignored], expected=409)
        self.assertEqual(len(self.items()), 3)
        result = self.copy([first, first, second])
        self.assertEqual((result["period"], result["copied"], result["skipped"]), ("2027-02", 2, 1))
        copies = [r for r in self.items() if r["copied"]]
        self.assertEqual({r["due"] for r in copies}, {"2027-02-28", ""})
        self.assertTrue(all(r["rev"] == 1 and not r["done"] and r["note"] == "8 kits" for r in copies))
        self.act(self.owner, "monthly.toggle", id=copies[0]["id"], rev=1, done=True)
        self.assertEqual(self.copy([first, second])["copied"], 0)
        self.assertEqual(len(self.items()), 5)
        key = self.save(period="2027-12", due="2027-12-31")["id"]
        self.assertEqual(self.copy([key], "2027-12")["period"], "2028-01")
        key = self.items()[0]["id"]
        self.copy([key], "2028-01")
        self.assertEqual(self.items()[0]["due"], "2028-02-29")

    def period(self, period, user=None):
        return self.act(user or self.owner, "monthly.period", period=period).body["items"]

    @staticmethod
    def ref(item):
        return {k: item[k] for k in ("id", "rev", "period")}

    def test_payment_amounts_are_private_and_separate_from_task_status(self):
        key = self.save(cost=275000, paid=100000, paidDate="2027-01-10")["id"]
        shared = self.save(person="", company="Oyudent LLC", cost=220000, paid=80000)["id"]
        private_keys = {"cost", "paid", "balance", "remaining", "paidDate", "seriesId"}
        for task in self.period("2027-01", self.staff) + self.items(self.staff):
            self.assertFalse(private_keys.intersection(task))
        self.act(self.staff, "monthly.pay", 403, id=key, rev=1, paid=0)
        self.act(self.staff, "monthly.toggle", id=key, rev=1, done=True, paid=0, cost=0)
        task = next(t for t in self.items() if t["id"] == key)
        self.assertEqual((task["done"], task["paid"], task["balance"]), (True, 100000, 175000))
        self.act(self.owner, "monthly.pay", 409, id=key, rev=1, paid=1)
        self.act(self.owner, "monthly.remove", 409, **self.ref(task))
        self.act(self.owner, "monthly.pay", paid=275000, paidDate="2027-01-15", **self.ref(task))
        task = next(t for t in self.items() if t["id"] == key)
        self.assertEqual((task["done"], task["balance"], task["paidDate"]), (True, 0, "2027-01-15"))
        self.act(self.owner, "monthly.pay", id=shared, rev=1, paid=220000)
        self.assertFalse(next(t for t in self.items() if t["id"] == shared)["done"])
        self.act(self.owner, "monthly.pay", paid=0, **self.ref(task))
        self.assertEqual(next(t for t in self.items() if t["id"] == key)["paidDate"], "")
        self.assertEqual(self.app.state(self.owner)["requests"], [])

    @patch("monthly._now_month", return_value="2027-01")
    def test_recurrence_is_stable_and_collapses_only_short_months(self, _):
        key = self.save(repeat=True, cost=500000, paid=200000)["id"]
        self.act(self.staff, "monthly.toggle", id=key, rev=1, done=True)
        state = self.app.state(self.owner)["monthly"]
        self.assertEqual([t["id"] for t in state["items"]], [key])
        self.assertEqual(len(state["upcoming"]), 12)
        self.assertFalse(any("paid" in t or "cost" in t for t in self.app.state(self.staff)["monthly"]["upcoming"]))
        feb, = self.period("2027-02")
        self.assertEqual((feb["due"], feb["cost"], feb["paid"], feb["done"]), ("2027-02-28", 500000, 0, False))
        self.assertEqual(feb, self.period("2027-02")[0])
        self.assertEqual(self.period("2027-03")[0]["due"], "2027-03-31")
        self.assertEqual(self.period("2028-02")[0]["due"], "2028-02-29")
        self.assertEqual(self.period("2050-07")[0]["due"], "2050-07-31")
        self.assertEqual(self.copy([feb["id"]], "2027-02")["skipped"], 1)
        self.act(self.staff, "monthly.toggle", done=True, **self.ref(feb))
        self.act(self.owner, "monthly.pay", 409, paid=10000, **self.ref(feb))
        feb, = self.period("2027-02")
        self.act(self.owner, "monthly.pay", paid=10000, **self.ref(feb))
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        feb, = self.period("2027-02")
        self.assertEqual((feb["paid"], feb["done"], feb["balance"]), (10000, True, 490000))
        self.assertEqual(self.period("2027-01")[0]["paid"], 200000)
        self.assertEqual(self.period("2027-03")[0]["paid"], 0)

    def test_changes_skips_and_stop_preserve_independent_paid_months(self):
        self.save(repeat=True, cost=400000, paid=300000)
        feb, = self.period("2027-02")
        march, = self.period("2027-03")
        self.save(**self.ref(feb), title="New cost", cost=600000, due=feb["due"], repeatAction="future")
        self.act(self.owner, "monthly.pay", 404, paid=1, **self.ref(march))
        self.assertEqual(self.period("2027-01")[0]["cost"], 400000)
        march, = self.period("2027-03")
        self.assertEqual((march["due"], march["cost"]), ("2027-03-31", 600000))
        self.save(**self.ref(march), title="March only", cost=100000, due="2027-03-15",
                  person="", company="Centech LLC")
        self.assertEqual(self.period("2027-03", self.staff), [])
        self.assertEqual(self.period("2027-04", self.staff)[0]["title"], "New cost")
        april, = self.period("2027-04")
        self.act(self.owner, "monthly.remove", **self.ref(april))
        self.assertEqual(self.period("2027-04"), [])
        july, = self.period("2027-07")
        self.act(self.owner, "monthly.pay", **self.ref(july), paid=100000)
        may, = self.period("2027-05")
        self.save(**self.ref(may), due=may["due"], repeatAction="stop")
        self.assertEqual(self.period("2027-06"), [])
        july, = self.period("2027-07")
        self.assertEqual((july["paid"], july["balance"], july["repeat"]), (100000, 500000, False))
        self.assertFalse(self.period("2027-08"))
        self.assertEqual(self.period("2027-01")[0]["paid"], 300000)
        self.assertEqual(self.period("2027-03")[0]["title"], "March only")

    def test_series_limits_and_input_validation(self):
        for patch_data in (dict(cost=4.5), dict(paid=-1), dict(cost=False), dict(cost=2,paid=3),
                           dict(cost=8, paid=2, paidDate="2027-02-29"), dict(repeat="monthly"),
                           dict(repeat=True,repeatUntil="2027-01"), dict(repeatAction="invalid")):
            with self.subTest(data=patch_data):
                self.save(400, **patch_data)
        self.assertFalse(self.items())
        key = self.save(repeat=True, repeatUntil="2027-03", due="", person="", company="Oyudent LLC")["id"]
        self.assertFalse(self.period("2026-12"))
        self.assertEqual(self.period("2027-02", self.staff)[0]["due"], "")
        self.assertFalse(self.period("2027-03")[0]["repeats"])
        self.assertFalse(self.period("2027-04"))
        self.assertEqual(self.copy([key])["skipped"], 1)
        self.act(self.owner, "monthly.period", 400, period="2027-13")
        with server.database(self.app.srv.db_file) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM monthly").fetchone()[0], 1)

    def test_legacy_rows_default_to_zero_and_can_start_a_series(self):
        key = self.save()["id"]
        with server.database(self.app.srv.db_file, write=True) as db:
            import json
            item = json.loads(db.execute("SELECT data FROM monthly WHERE id=?", (key,)).fetchone()[0])
            for field in ("paid", "cost", "paidDate"):
                item.pop(field)
            db.execute("UPDATE monthly SET data=? WHERE id=?", (server.dump(item), key))
        old, = self.period("2027-01")
        self.assertEqual((old["cost"], old["paid"], old["balance"], old["repeat"]), (0, 0, 0, False))
        self.save(id=key, rev=1, repeat=True, cost=100)
        self.assertEqual(self.period("2027-02")[0]["cost"], 100)

    def test_demo_and_empty_workspace(self):
        self.assertEqual(self.items(), [])
        with tempfile.TemporaryDirectory() as folder:
            path = server.initialize(folder)
            with server.database(path, write=True) as db:
                session = sample_data.populate(db)
                owner = server.account(db, session)
                view = server.viewer_state(db, owner, True, "")
                tasks = view["monthly"]["items"]
                current = view["monthly"]["current"]
                previous = min(t["period"] for t in tasks)
                self.assertLess(previous, current)
                counts = [sum(x["period"] == month for x in tasks) for month in (current, previous)]
                self.assertEqual(counts, [10, 7])
                self.assertEqual(sum(x["paid"] for x in tasks if x["period"] == previous), 855000)
                payroll = view["payroll"]["entries"]
                prior = [p for p in payroll if p["period"] == previous]
                self.assertEqual(len(prior), 5)
                self.assertTrue(all(p["status"] == "final" and not p["allocations"] for p in prior))
                self.assertEqual({p["company"] for p in prior}, {"Centech LLC", "Oyudent LLC"})
                self.assertLess(sum(p["net"] for p in prior),
                                sum(p["net"] for p in payroll if p["period"] == current))
                self.assertTrue(any(x["person"] and x["done"] for x in tasks))
                self.assertTrue(any(not x["person"] and x["company"] for x in tasks))
        self.assertEqual(self.items(), [])

    def test_local_monthly_lists_persist_without_employee_accounts(self):
        with tempfile.TemporaryDirectory() as folder:
            self.app.srv.db_file = server.initialize(folder, personal=True)
            self.app.srv.lan = False
            self.app.srv.personal = True
            self.assertEqual(self.app.state()["hr"]["records"], [])
            employee = self.act("", "hr.save", name="Туяа", dept="Training", rev=0, **self.profile).body["id"]
            self.act("", "monthly.save", **{**self.task, "person": employee})
            self.act("", "monthly.save", **{**self.task, "person": "", "company": "Centech LLC"})
            self.app.srv.db_file = server.initialize(folder, personal=True)
            tasks = self.app.state()["monthly"]["items"]
            self.assertEqual({(x["person"], x["company"]) for x in tasks},
                             {(employee, "Oyudent LLC"), ("", "Centech LLC")})
            self.assertEqual(self.app.send(remote=True).status, 403)


if __name__ == "__main__":
    unittest.main()
