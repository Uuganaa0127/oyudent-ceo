"""End-to-end tests for salary advance tasks using a temporary local database."""
from io import BytesIO
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import salary_excel
import server
import test_server


class SalaryAdvanceTests(unittest.TestCase):
    month = "2025-12"
    prior = "2025-11"
    following = "2026-01"

    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.person = self.app.state(self.staff)["user"]["id"]
        self.task = dict(title="Private salary reminder", person=self.person,
                         salaryAdvance=True, period=self.month, due=self.month+"-15",
                         cost=600000, rev=0, priority="high", repeat=True)
        self.slip = dict(person=self.person, period=self.month, mode="monthly",
                         rate=2000000, hours=160, scheduled=160, overtime=0,
                         overtimeRate=0, bonus=0, tax=100000, insurance=200000,
                         other=10000, version=0)

    def act(self, action, **data):
        return self.app.act(self.owner, action, **data).body

    def reject(self, action, **data):
        response = self.app.send(dict(action=action, **data), cookie=self.owner)
        self.assertIn(response.status, (400, 404, 409), response.body)
        self.assertIn("error", response.body)

    def schedule(self, **changes):
        return self.act("monthly.save", **{**self.task, **changes})

    def items(self, period):
        return self.act("monthly.period", period=period)["items"]

    def item(self, period=None):
        item, = self.items(period or self.month)
        return item

    @staticmethod
    def ref(item):
        return {k: item[k] for k in ("id", "rev", "period")}

    def pay(self, amount, period=None):
        task = self.item(period)
        self.act("monthly.pay", **self.ref(task), paid=amount, paidDate=task["due"])

    def save(self, **changes):
        return self.act("payroll.save", **{**self.slip, "id": test_server.key(), **changes})

    def row(self, period=None, person=None):
        return next(e for e in self.app.state(self.owner)["payroll"]["entries"]
                    if e["period"] == (period or self.month) and e["person"] == (person or self.person))

    def check_salary(self, advance, version):
        row = self.row()
        self.assertEqual((row["gross"], row["deductions"], row["net"]),
                         (2000000, 310000 + advance, 1690000 - advance))
        self.assertEqual((row["advance"], row.get("taskAdvance", 0), row["version"]),
                         (advance, advance, version))

    def test_employee_form_creates_one_unpaid_recurring_advance_atomically(self):
        plan = dict(period=self.month, cost=1_250_000, paid=1_250_000, person=self.person)
        profile = dict(name="Employee", dept="Lab", code="LAB-1", contract="full", rev=0,
                       mode="monthly", rate=3_000_000, scheduled=0, overtimeRate=0,
                       taxEnabled=True, taxBase=2_500_000, mealRate=10_000)
        saved = self.act("hr.save", **profile, advancePlan=plan)
        first, second = self.item(), self.item(self.following)
        self.assertEqual(first["id"], saved["advanceId"])
        for task, period in [(first, self.month), (second, self.following)]:
            self.assertTrue(task["salaryAdvance"] and task["repeat"])
            self.assertEqual((task["person"], task["cost"], task["paid"], task["due"]),
                             (saved["id"], 1_250_000, 0, period+"-15"))
        # Conflicting schedules cannot partially update the employment record.
        profile.update(person=saved["id"], rev=1, rate=4_000_000)
        self.reject("hr.save", **profile, advancePlan=plan)
        state = self.app.state(self.owner)["hr"]
        self.assertTrue(state["canScheduleAdvance"])
        person = next(p for p in state["records"] if p["person"] == saved["id"])
        self.assertEqual((person["rev"], person["rate"], person["taxBase"]), (1, 3_000_000, 2_500_000))
        self.assertNotIn("advancePlan", person)
        self.assertFalse(self.app.state(self.staff)["hr"]["canScheduleAdvance"])
        self.act("hr.save", **profile)
        self.assertEqual(self.item(), first)

    def test_unpaid_partial_paid_correction_and_clear_update_draft(self):
        self.schedule()
        self.save()
        self.check_salary(0, 1)
        unpaid = self.item()
        for version, paid, done in [(2, 200000, False), (3, 600000, True),
                                    (4, 500000, False), (5, 0, False)]:
            with self.subTest(paid=paid):
                self.pay(paid)
                task = self.item()
                self.assertEqual((task["done"], bool(task["completed"]), task["paid"], task["balance"]),
                                 (done, done, paid, 600000-paid))
                self.assertEqual(task["paidDate"], task["due"] if paid else "")
                self.check_salary(paid, version)
        self.reject("monthly.pay", **self.ref(unpaid), paid=500000)
        self.reject("payroll.finalize", id=self.row()["id"], version=1)
        self.check_salary(0, 5)

    def test_payment_before_hourly_payroll_reedit_and_excel(self):
        self.schedule()
        self.pay(600000)
        self.assertEqual(self.app.state(self.owner)["payroll"]["entries"], [])
        self.reject("payroll.save", **self.slip, id=test_server.key(), advance=0, taskAdvance=0)
        fields = dict(mode="hourly", rate=12500, scheduled=0)
        key = self.save(**fields, advance=0)["id"]
        self.check_salary(600000, 1)
        self.save(**fields, id=key, version=1, advance=600000, taskAdvance=600000)
        self.check_salary(600000, 2)
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        self.check_salary(600000, 2)
        result = self.app.send(cookie=self.owner, path="/api/payroll.xlsx?period="+self.month)
        self.assertEqual(result.status, 200)
        with ZipFile(BytesIO(result.body)) as archive:
            sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
            cells = {c.get("r"): c.findtext(salary_excel.X+"v") for c in sheet.iter(salary_excel.X+"c")}
            self.assertEqual((cells["E19"], cells["I16"], cells["I17"], cells["I18"], cells["I19"], cells["I26"]),
                             ("2000000", "300000", "600000", "10000", "910000", "1090000"))

    def test_new_year_resets_advance_and_isolates_other_employees_and_bills(self):
        self.schedule()
        self.pay(600000)
        self.assertEqual(self.items(self.prior), [])
        nxt = self.item(self.following)
        self.assertEqual((nxt["salaryAdvance"], nxt["due"], nxt["cost"], nxt["paid"], nxt["done"]),
                         (True, "2026-01-15", 600000, 0, False))
        other = self.app.staff(self.owner, "second@example.test")
        second = self.app.state(other)["user"]["id"]
        self.schedule(salaryAdvance=False, title="Rent", cost=900000, paid=900000)
        self.save(person=second)
        for period in (self.prior, self.month, self.following):
            self.save(period=period)
        self.assertEqual(self.row(person=second)["net"], 1690000)
        self.assertEqual(self.row(self.prior)["net"], 1690000)
        self.assertEqual(self.row(self.following)["net"], 1690000)
        self.check_salary(600000, 1)

    def test_schedules_require_employee_and_cannot_overlap(self):
        for change in (dict(person=""), dict(cost=0), dict(due=""), dict(salaryAdvance="yes")):
            with self.subTest(change=change):
                self.reject("monthly.save", **{**self.task, **change})
        self.schedule(repeatUntil=self.following)
        for period in (self.month, self.following, self.prior):
            self.reject("monthly.save", **{**self.task, "period":period, "due":period+"-15"})
        self.schedule(period="2026-02", due="2026-02-15", cost=800000)
        self.assertEqual(self.item(self.following)["cost"], 600000)
        self.assertEqual(self.item("2026-02")["cost"], 800000)

    def test_default_fifteenth_and_separate_payment_confirmation(self):
        self.reject("monthly.save", **self.task, paid=600000)
        self.act("monthly.save", salaryAdvance=True, person=self.person, period=self.month,
                 rev=0, cost=600000)
        first = self.item()
        self.assertEqual(first["due"], self.month+"-15")
        self.assertEqual(self.item(self.following)["due"], self.following+"-15")
        for amount, when in ((600001, first["due"]), (-1, first["due"]), (600000, "9999-12-31")):
            self.reject("monthly.pay", **self.ref(first), paid=amount, paidDate=when)
        self.assertEqual(first, self.item())
        self.act("monthly.remove", **self.ref(self.item(self.following)))
        self.assertFalse(self.items(self.following))
        self.assertEqual(self.item("2026-02")["due"], "2026-02-15")

    def test_future_rate_change_stop_and_restart_preserve_history(self):
        self.schedule()
        self.pay(600000)
        self.save()
        first = self.item()
        other = self.app.staff(self.owner, "another@example.test")
        self.reject("monthly.save", **{**self.task, **self.ref(first), "repeat":False,
                                       "person":self.app.state(other)["user"]["id"]})
        self.reject("monthly.save", **{**self.task, **self.ref(first), "repeat":False, "salaryAdvance":False})
        nxt = self.item(self.following)
        self.schedule(**self.ref(nxt), repeat=False, repeatAction="future", cost=700000, due="2026-01-14")
        feb = self.item("2026-02")
        self.assertEqual((feb["cost"], feb["due"], feb["paid"]), (700000, "2026-02-14", 0))
        self.schedule(**self.ref(feb), repeat=False, repeatAction="stop", cost=feb["cost"], due=feb["due"])
        self.assertEqual(self.items("2026-03"), [])
        self.schedule(period="2026-03", due="2026-03-15", cost=800000)
        self.assertEqual(self.item("2026-04")["cost"], 800000)
        # Replacing the series closes the first schedule without altering its paid occurrence.
        self.assertEqual(self.item(), dict(first, repeatUntil=self.month))
        self.check_salary(600000, 1)

    def test_local_hr_employee_without_login_and_draft_recreation(self):
        folder = self.app.srv.db_file.parent / "personal"
        self.app.srv.db_file = server.initialize(folder, personal=True)
        self.app.srv.lan = False
        self.app.srv.personal = True
        self.owner = ""
        self.assertFalse(self.app.state()["monthly"]["items"])
        self.person = self.act("hr.save", rev=0, name="Туяа", code="EMP-1", company="Oyudent LLC",
                               dept="Training", contract="full", mode="monthly", rate=2000000,
                               scheduled=160, overtimeRate=0)["id"]
        self.schedule(person=self.person)
        self.pay(300000)
        self.save(person=self.person)
        self.check_salary(300000, 1)
        self.act("payroll.delete", id=self.row()["id"], version=1)
        self.assertEqual(self.item()["paid"], 300000)
        self.app.srv.db_file = server.initialize(folder, personal=True)
        self.save(person=self.person)
        self.check_salary(300000, 1)

    def test_staff_privacy_and_no_toggle_or_copy(self):
        self.schedule()
        first = self.item()
        for task in (first, self.item(self.following)):
            self.assertEqual(self.app.act(self.staff, "monthly.period", period=task["period"]).body["items"], [])
            self.app.act(self.staff, "monthly.pay", 403, **self.ref(task), paid=600000)
            reply = self.app.send(dict(action="monthly.toggle", **self.ref(task), done=True), cookie=self.staff)
            self.assertIn(reply.status, (403, 404))
            self.reject("monthly.toggle", **self.ref(task), done=True)
        self.assertNotIn(self.task["title"], str(self.app.state(self.staff)))
        result = self.app.send(dict(action="monthly.copy", period=self.month, items=[self.ref(first)]),
                               cookie=self.owner)
        self.assertTrue(result.status in (400, 409) or result.body.get("copied") == 0)
        self.assertFalse(self.item(self.following)["copied"])
        self.assertEqual(self.item(), first)

    def test_manual_advance_conflict_and_negative_net_do_not_change_either_record(self):
        self.save(advance=200000)
        self.schedule()
        task = self.item()
        before = self.row()
        self.reject("monthly.pay", **self.ref(task), paid=200000, paidDate=task["due"])
        self.assertEqual((self.row(), self.item()), (before, task))
        self.save(id=before["id"], version=1, rate=500000, advance=0)
        before = self.row()
        self.reject("monthly.pay", **self.ref(task), paid=600000, paidDate=task["due"])
        self.assertEqual((self.row(), self.item()), (before, task))

    def test_locked_payroll_blocks_payment_changes_and_preserves_future_month(self):
        self.schedule()
        self.pay(400000)
        self.save()
        self.act("payroll.finalize", id=self.row()["id"], version=1)
        task = self.item()
        for amount in (0, 600000):
            self.reject("monthly.pay", **self.ref(task), paid=amount, paidDate=task["due"])
        self.reject("monthly.remove", **self.ref(task))
        self.reject("monthly.save", **{**self.task, **self.ref(task), "repeat":False, "paid":0})
        self.assertEqual(task, self.item())
        self.pay(600000, self.following)
        self.check_salary(400000, 2)
        self.assertEqual(self.row()["status"], "final")
        self.assertEqual(self.item(self.following)["paid"], 600000)


if __name__ == "__main__":
    unittest.main()
