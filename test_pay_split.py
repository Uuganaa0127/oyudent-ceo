"""Owner-only payment plans through isolated payroll, attendance and advance requests."""
import json
import unittest

import server
import test_server


class PaySplitTests(unittest.TestCase):
    period = "2026-01"

    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.person = self.app.state(self.staff)["user"]["id"]
        self.slip = dict(id=test_server.key(), version=0, person=self.person, period=self.period,
                         mode="monthly", rate=3_000_000, scheduled=160, hours=160,
                         overtime=0, overtimeRate=0, bonus=0, other=0, mealDays=20)

    def act(self, action, expected=200, **data):
        return self.app.act(self.owner, action, expected, **data).body

    def profile(self, second=755_255, rev=0):
        self.act("hr.save", person=self.person, rev=rev, code="TEST-01", name="Staff",
                 dept="Сургалт", contract="full", scheduled=160, mode="monthly",
                 rate=3_000_000, overtimeRate=0, taxEnabled=True, taxBase=2_500_000,
                 mealRate=0, secondPayment=second)

    def row(self):
        entry, = self.app.state(self.owner)["payroll"]["entries"]
        return entry

    def save(self, **changes):
        self.act("payroll.save", **{**self.slip, **changes})
        return self.row()

    def split(self, row, planned, second, separate):
        self.assertEqual((row["secondPayment"], row["secondDue"], row["separateDue"]),
                         (planned, second, separate))
        self.assertEqual(row["net"], second + separate)
        self.assertEqual(row["gross"], row["deductions"] + row["net"])

    def test_profile_splits_net_only_after_tax_and_advance(self):
        self.profile()
        entry = self.save(advance=1_250_000, secondDue=99, separateDue=101, net=1)
        self.assertEqual((entry["gross"], entry["assessmentBase"], entry["employeeWithheld"]),
                         (3_000_000, 2_500_000, 496_750))
        self.assertEqual((entry["deductions"], entry["net"]), (1_746_750, 1_253_250))
        self.split(entry, 755_255, 755_255, 497_995)
        self.assertEqual(self.app.state(self.owner)["payroll"]["paySplit"], 1)
        self.assertEqual(self.app.state(self.staff)["payroll"], {})
        self.app.act(self.staff, "payroll.save", 403, **self.slip, secondPayment=1)

    def test_draft_snapshot_overrides_new_profile_and_can_be_disabled(self):
        self.profile()
        self.save(secondPayment=400_000)
        self.profile(800_000, rev=1)
        self.split(self.save(version=1), 400_000, 400_000, 2_103_250)
        self.split(self.save(version=2, secondPayment=0), 0, 0, 2_503_250)
        self.split(self.save(version=3), 0, 0, 2_503_250)
        self.act("payroll.finalize", id=self.slip["id"], version=4, secondPayment=900_000)
        self.split(self.row(), 0, 0, 2_503_250)

    def test_low_earnings_cap_due_and_keep_the_plan(self):
        self.profile()
        self.split(self.save(hours=8, taxMode="none"), 755_255, 150_000, 0)
        self.split(self.save(version=1, hours=0), 755_255, 0, 0)
        self.split(self.save(version=2, hours=160), 755_255, 755_255, 2_244_745)

    def test_corrections_rebalance_and_failed_payment_rolls_back_both_revisions(self):
        self.profile()
        self.act("monthly.save", person=self.person, period=self.period, salaryAdvance=True,
                 rev=0, cost=3_000_000)
        self.save()
        self.profile(second=1, rev=1)

        def task():
            item, = self.act("monthly.period", period=self.period)["items"]
            return item

        def pay(amount, expected=200):
            item = task()
            self.act("monthly.pay", expected, id=item["id"], period=self.period,
                     rev=item["rev"], paid=amount, paidDate=self.period + "-15")

        pay(1_250_000)
        self.split(self.row(), 755_255, 755_255, 497_995)
        self.act("payroll.save", 409, **dict(self.slip, version=1, secondPayment=0))
        pay(2_500_000)
        self.split(self.row(), 755_255, 3_250, 0)
        before = (self.row(), task())
        pay(2_503_251, 400)
        self.assertEqual((self.row(), task()), before)
        pay(0)
        self.split(self.row(), 755_255, 755_255, 1_747_995)
        self.act("payroll.finalize", id=self.slip["id"], version=4)
        pay(1_250_000, 409)
        self.assertEqual(task()["paid"], 0)

    def test_attendance_preview_and_save_use_the_reviewed_profile(self):
        self.profile()
        plan = dict(period=self.period, workdays=20, hoursPerDay=8)
        self.act("payroll.schedule", rev=0, **plan)
        item = dict(person=self.person, advancePaid=1_250_000,
                    rows=[dict(date=f"{self.period}-{day:02d}", hours=8) for day in range(1, 21)])
        result, = self.act("payroll.attendancePreview", items=[item], **plan)["items"]
        self.split(result["entry"], 755_255, 755_255, 497_995)
        item["proof"] = result["proof"]
        self.profile(500_000, rev=1)
        self.act("payroll.attendanceSave", 409, items=[item], **plan)
        self.assertEqual(self.app.state(self.owner)["payroll"]["entries"], [])
        latest, = self.act("payroll.attendancePreview", items=[item], **plan)["items"]
        item["proof"] = latest["proof"]
        self.act("payroll.attendanceSave", items=[item], **plan)
        self.split(self.row(), 500_000, 500_000, 753_250)

    def test_invalid_plan_rejected_and_missing_plan_defaults_to_zero(self):
        for value in (-1, 0.99, True, None, "1", server.SAFE_INT + 1):
            with self.subTest(value=value):
                self.act("payroll.save", 400, **self.slip, secondPayment=value, taxMode="none")
        self.split(self.save(taxMode="none"), 0, 0, 3_000_000)

    def test_legacy_draft_is_unsplit_without_rewriting_history(self):
        legacy = self.save(taxMode="none")
        for key in ("secondPayment", "secondDue", "separateDue"):
            del legacy[key]
        with server.database(self.app.srv.db_file, write=True) as db:
            db.execute("UPDATE payroll_entries SET data=? WHERE id=?", (server.dump(legacy), legacy["id"]))
        self.profile()
        self.split(self.row(), 0, 0, 3_000_000)
        with server.database(self.app.srv.db_file) as db:
            self.assertEqual(json.loads(db.execute("SELECT data FROM payroll_entries").fetchone()[0]), legacy)
        self.split(self.save(version=1), 0, 0, 3_000_000)
