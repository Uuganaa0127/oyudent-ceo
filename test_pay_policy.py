"""Payroll policy regressions through the isolated in-memory HTTP fixture."""
import unittest

import test_server


class PayPolicyTests(unittest.TestCase):
    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.person = self.app.state(self.staff)["user"]["id"]
        self.slip = dict(id=test_server.key(), version=0, person=self.person, period="2026-12",
                         mode="monthly", rate=2_500_000, scheduled=160, hours=160, workdays=22,
                         overtime=0, overtimeRate=0, bonus=0, tax=0, insurance=0, other=0)

    def profile(self, rev=0, **policy):
        self.app.act(self.owner, "hr.save", person=self.person, rev=rev, code="TEST-1",
                     name="Staff", dept="Сургалт", mode="monthly", contract="full",
                     rate=2_500_000, scheduled=160, overtimeRate=0, **policy)

    def row(self):
        rows = self.app.state(self.owner)["payroll"]["entries"]
        return next(r for r in rows if r["id"] == self.slip["id"])

    def save(self, **updates):
        self.app.act(self.owner, "payroll.save", **{**self.slip, **updates})
        return self.row()

    def test_verified_base_reproduces_workbook_deductions(self):
        row = self.save(taxMode="auto", taxBase=2_200_000, advance=1_250_000, other=15_000,
                        tax=1, insurance=2, taxCredit=500_000, employerInsurance=1, net=3)
        self.assertEqual(row["assessmentBase"], 2_200_000)
        self.assertEqual((row["insurance"], row["taxableIncome"]), (253_000, 1_947_000))
        self.assertEqual((row["taxBeforeCredit"], row["taxCredit"], row["tax"]),
                         (194_700, 14_000, 180_700))
        self.assertEqual((row["employerRateBps"], row["employerInsurance"]), (1250, 275_000))
        self.assertEqual(row["insurance"] + row["tax"], 433_700)
        self.assertEqual(row["employeeWithheld"], 433_700)
        self.assertEqual(row["net"], 2_500_000 - 433_700 - 1_250_000 - 15_000)
        self.assertEqual(self.app.state(self.staff)["payroll"], {})

    def test_gross_includes_daily_meals_once_before_withholding(self):
        row = self.save(taxMode="auto", taxBase=0, mealMode="daily",
                        mealDays=23, mealRate=10_000, meals=9_999_999)
        self.assertEqual((row["workdays"], row["mealDays"], row["meals"]), (22, 23, 230_000))
        self.assertEqual((row["gross"], row["assessmentBase"]), (2_730_000, 2_730_000))
        self.assertEqual((row["insurance"], row["taxableIncome"], row["taxCredit"], row["tax"]),
                         (313_950, 2_416_050, 12_000, 229_605))
        self.assertEqual(row["net"], 2_186_445)

    def test_manual_workdays_derive_both_hours_and_daily_meals(self):
        row = self.save(workdays=22, hoursPerDay=8, paidDays=16, rate=2_200_000,
                        scheduled=123, hours=99, mealMode="daily", mealRate=10_000,
                        mealDays=22, meals=220_000, taxMode="auto")
        self.assertEqual((row["workdays"], row["hoursPerDay"], row["scheduled"]), (22, 8, 176))
        self.assertEqual((row["paidDays"], row["hours"], row["regular"]), (16, 128, 1_600_000))
        self.assertEqual((row["mealDays"], row["meals"], row["gross"]), (16, 160_000, 1_760_000))
        self.assertEqual(row["assessmentBase"], 1_760_000)
        # A paid-day count of zero must override even a previous positive meal allowance.
        zero = self.save(version=1, workdays=22, hoursPerDay=8, paidDays=0, mealDays=22)
        self.assertEqual((zero["hours"], zero["mealDays"], zero["gross"], zero["net"]), (0, 0, 0, 0))

    def test_decimal_schedule_and_switch_back_to_regular_hours(self):
        del self.slip["scheduled"], self.slip["hours"]
        row = self.save(workdays=22, hoursPerDay=7.35, paidDays=17)
        self.assertEqual((row["scheduled"], row["hours"], row["regular"]), (161.7, 124.95, 1_931_818))
        row = self.save(version=1, workdays=22, hoursPerDay=7.35, hours=80.85)
        self.assertEqual((row["scheduled"], row["hours"], row["regular"]), (161.7, 80.85, 1_250_000))
        self.assertNotIn("paidDays", row)
        row = self.save(version=2, workdays=22, scheduled=150, hours=150)
        self.assertEqual((row["scheduled"], row["hours"], row["regular"]), (150, 150, 2_500_000))
        self.assertNotIn("hoursPerDay", row)
        self.assertNotIn("paidDays", row)

    def test_day_based_schedule_respects_approved_hours(self):
        sheet = self.app.act(self.staff, "timesheets.submit", person=self.person,
                             period=self.slip["period"], rev=0,
                             rows=[dict(date="2026-12-03", hours=7.5)]).body["id"]
        self.app.act(self.owner, "timesheets.approve", id=sheet, rev=1)
        data = dict(self.slip, timesheetId=sheet, hoursPerDay=8, hours=7.5, workdays=22,
                    rate=2_200_000, mealMode="daily", mealRate=10_000, mealDays=22)
        for changes in (dict(paidDays=1), dict(hours=8)):
            with self.subTest(changes=changes):
                self.app.act(self.owner, "payroll.save", 409, **{**data, **changes})
        row = self.save(**data)
        self.assertEqual((row["scheduled"], row["hours"], row["regular"]), (176, 7.5, 93_750))
        self.assertEqual((row["mealDays"], row["gross"]), (1, 103_750))

    def test_invalid_day_based_schedule(self):
        for change in (dict(paidDays=1), dict(mode="hourly", hoursPerDay=8),
                       dict(workdays=0, hoursPerDay=8), dict(workdays=22.5, hoursPerDay=8),
                       dict(period="2027-02", workdays=29, hoursPerDay=8),
                       dict(hoursPerDay=0), dict(hoursPerDay=True), dict(hoursPerDay=7.123),
                       dict(hoursPerDay=24.01), dict(hoursPerDay=8, hours=176.01),
                       dict(hoursPerDay=8, paidDays=-1), dict(hoursPerDay=8, paidDays=1.5),
                       dict(hoursPerDay=8, paidDays=False), dict(hoursPerDay=8, paidDays=23)):
            with self.subTest(change=change):
                self.app.act(self.owner, "payroll.save", 400, **{**self.slip, **change})
        self.assertEqual(self.app.state(self.owner)["payroll"]["entries"], [])

    def test_approved_distinct_dates_override_client_day_count(self):
        budget = test_server.key()
        self.app.act(self.staff, "submit", id=budget, plan=test_server.sample())
        self.app.act(self.owner, "decide", id=budget, status="approved", approved=100_000)
        rows = [dict(date="2026-12-01", hours=3),
                dict(date="2026-12-01", hours=5, budgetId=budget),
                dict(date="2026-12-03", hours=8)]
        sheet_id = self.app.act(self.staff, "timesheets.submit", person=self.person,
                                period=self.slip["period"], rev=0, rows=rows).body["id"]
        data = dict(hours=16, timesheetId=sheet_id, mealMode="daily", mealRate=10_000,
                    mealDays=31, meals=310_000, taxMode="none", tax=40_000, insurance=30_000)
        self.app.act(self.owner, "payroll.save", 409, **{**self.slip, **data})
        self.app.act(self.owner, "timesheets.approve", id=sheet_id, rev=1)
        row = self.save(**data)
        self.assertEqual((row["mealDays"], row["meals"]), (2, 20_000))
        self.assertEqual((row["tax"], row["insurance"]), (0, 0))
        self.assertEqual((row["gross"], row["net"]), (270_000, 270_000))

    def test_profile_defaults_and_saved_snapshot_survive_advance_update(self):
        self.profile(taxEnabled=True, taxBase=2_200_000, mealRate=10_000)
        self.app.act(self.owner, "monthly.save", title="Advance", person=self.person,
                     salaryAdvance=True, period="2026-12", due="2026-12-15", cost=600_000,
                     rev=0, priority="high", repeat=True)
        row = self.save(mealDays=16)
        self.assertEqual((row["taxMode"], row["assessmentBase"], row["mealMode"], row["meals"]),
                         ("auto", 2_200_000, "daily", 160_000))
        self.assertEqual(row["net"], 2_660_000 - 433_700)
        self.profile(rev=1, taxEnabled=False, taxBase=0, mealRate=5_000)
        self.assertEqual(self.row(), row)
        task, = self.app.act(self.owner, "monthly.period", period="2026-12").body["items"]
        self.app.act(self.owner, "monthly.pay", id=task["id"], rev=task["rev"], period="2026-12",
                     paid=600_000, paidDate="2026-12-15")
        updated = self.row()
        for key in ("assessmentBase", "tax", "insurance", "taxCredit", "meals", "gross"):
            self.assertEqual(updated[key], row[key])
        self.assertEqual(updated["net"], row["net"] - 600_000)
        self.app.act(self.owner, "payroll.finalize", id=row["id"], version=updated["version"],
                     taxMode="none", tax=0, insurance=0)
        self.assertEqual(self.row()["net"], updated["net"])
        self.slip.update(id=test_server.key(), period="2027-01")
        new = self.save(mealDays=16, tax=12_000, insurance=100_000)
        self.assertEqual((new["taxMode"], new["tax"], new["insurance"], new["meals"]),
                         ("none", 0, 0, 80_000))

    def test_january_2027_uses_exemption_instead_of_2026_credit(self):
        row = self.save(period="2027-01", taxMode="auto", taxBase=2_200_000)
        self.assertEqual((row["taxableIncome"], row["taxCredit"]), (1_947_000, 0))
        self.assertEqual(row["tax"], (1_947_000 - 792_000) // 10)
        self.assertEqual(row["net"], 2_500_000 - 253_000 - 115_500)

    def test_high_earnings_use_capped_employee_insurance_and_marginal_rates(self):
        for month, insurance, income_tax, tier in (
                ("2026-12", 910_800, 1_000_000 + 750_000 + 200_000, 1350),
                ("2027-01", 1_150_000, 920_800 + 750_000 + 200_000, 1330)):
            with self.subTest(month=month):
                self.slip.update(id=test_server.key(), period=month)
                gross = 16_000_000 + insurance
                row = self.save(taxMode="auto", rate=gross, employerRateBps=tier)
                self.assertEqual(row["insurance"], insurance)
                self.assertEqual((row["taxCredit"], row["tax"]), (0, income_tax))
                self.assertEqual(row["employerInsurance"], gross * tier // 10_000)
                self.assertEqual(row["net"], 16_000_000 - income_tax)

    def test_credit_cannot_make_income_tax_negative(self):
        row = self.save(taxMode="auto", rate=100_000)
        self.assertEqual((row["taxBeforeCredit"], row["taxCredit"], row["tax"]),
                         (8_850, 8_850, 0))
        self.assertEqual(row["net"], 88_500)

    def test_legacy_and_explicit_manual_amounts(self):
        legacy = self.save(tax=100_000, insurance=210_000, meals=45_500)
        self.assertEqual((legacy["gross"], legacy["net"]), (2_545_500, 2_235_500))
        self.profile(taxEnabled=True, taxBase=2_200_000, mealRate=10_000)
        manual = self.save(version=1, taxMode="manual", mealMode="manual",
                           tax=90_000, insurance=50_000, meals=35_000)
        self.assertEqual((manual["tax"], manual["insurance"], manual["meals"], manual["net"]),
                         (90_000, 50_000, 35_000, 2_395_000))

    def test_invalid_settings_never_create_a_draft(self):
        for change in (dict(taxMode="unexpected"), dict(mealMode="weekly"), dict(taxBase=-1),
                       dict(taxBase=1.5), dict(mealRate=-1), dict(mealDays=True), dict(mealDays=3.5),
                       dict(period="2027-02", mealDays=29), dict(period="2028-01"),
                       dict(employerRateBps=1240), dict(employerRateBps=0)):
            with self.subTest(change=change):
                data = dict(self.slip, taxMode="auto", taxBase=0, mealMode="daily",
                            mealRate=10_000, mealDays=10)
                self.app.act(self.owner, "payroll.save", 400, **{**data, **change})
        self.assertEqual(self.app.state(self.owner)["payroll"]["entries"], [])


if __name__ == "__main__":
    unittest.main()
