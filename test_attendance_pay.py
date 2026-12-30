"""Attendance through payroll, using isolated owner and employee HTTP sessions."""
import unittest

import server
import test_exchange
import test_server


class AttendancePayTests(unittest.TestCase):
    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.plan = dict(period="2026-01", workdays=20, hoursPerDay=8)
        self.act("payroll.schedule", rev=0, **self.plan)
        self.person = self.profile("A")

    def act(self, action, expected=200, **body):
        return self.app.act(self.owner, action, expected, **body).body

    def profile(self, code, **updates):
        body = dict(rev=0, code=code, name=code, dept="HR", mode="monthly", contract="full",
                    scheduled=176, rate=3_000_000, mealRate=10_000, overtimeRate=30_000,
                    taxEnabled=True, taxBase=2_500_000)
        return self.act("hr.save", **{**body, **updates})["id"]

    def item(self, person=None, days=20):
        rows = [dict(date=f"{self.plan['period']}-{n:02d}", clockIn="08:00", clockOut="16:30",
                     breakMinutes=30) for n in range(1, days + 1)]
        return dict(person=person or self.person, rows=rows)

    def preview(self, *items):
        results = self.act("payroll.attendancePreview", items=list(items), **self.plan)["items"]
        self.assertEqual([r["person"] for r in results], [i["person"] for i in items])
        for item, result in zip(items, results):
            item["proof"] = result.get("proof")
        return results

    def save(self, *items, expected=200):
        return self.act("payroll.attendanceSave", expected, items=list(items), **self.plan).get("items")

    def snapshot(self):
        with server.database(self.app.srv.db_file) as db:
            tables = ("timesheet", "timesheet_revision", "payroll_entries", "changes", "audit")
            return [db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] for table in tables]

    def advance(self):
        self.act("monthly.save", person=self.person, salaryAdvance=True, rev=0,
                 period=self.plan["period"], cost=1_250_000)

    def pay(self):
        task, = self.act("monthly.period", period=self.plan["period"])["items"]
        self.act("monthly.pay", id=task["id"], rev=task["rev"], period=task["period"],
                 paid=1_250_000, paidDate=task["due"])

    def tasks(self, period=None):
        return self.act("monthly.period", period=period or self.plan["period"])["items"]

    def test_already_paid_creates_only_one_nonrecurring_advance_after_confirmation(self):
        row = dict(self.item(), advancePaid=1_250_000)
        before = self.snapshot()
        estimate, = self.preview(row)
        self.assertEqual(self.preview(row), [estimate])
        self.assertEqual((estimate["scheduledAdvance"], estimate["advanceRecorded"]), (0, 0))
        self.assertEqual((estimate["entry"]["taskAdvance"], estimate["entry"]["net"]),
                         (1_250_000, 1_453_250))
        self.assertEqual(self.tasks(), [])
        self.assertEqual(self.snapshot(), before)
        result, = self.save(row)
        self.assertEqual((result["advanceRecorded"], result["entry"]["net"]), (0, 1_453_250))
        task, = self.tasks()
        self.assertTrue(task["salaryAdvance"] and task["done"])
        self.assertFalse(task["recurring"])
        self.assertEqual((task["cost"], task["paid"], task["paidDate"]),
                         (1_250_000, 1_250_000, "2026-01-15"))
        self.assertEqual(self.tasks("2026-02"), [])
        self.save(row, expected=409)
        error, = self.preview(row)
        self.assertIn("error", error)
        self.assertEqual((error["scheduledAdvance"], error["advanceRecorded"]), (1_250_000, 1_250_000))
        self.assertEqual(self.tasks(), [task])

    def test_already_paid_applies_to_existing_projected_task_and_allows_partial_payment(self):
        self.advance()
        self.plan.update(period="2026-02")
        self.act("payroll.schedule", rev=0, **self.plan)
        projected, = self.tasks()
        row = dict(self.item(), advancePaid=900_000, advanceDate="2026-02-14")
        result, = self.preview(row)
        self.assertEqual((result["scheduledAdvance"], result["advanceRecorded"]), (1_250_000, 0))
        self.assertEqual(result["entry"]["taskAdvance"], 900_000)
        self.assertEqual(self.tasks(), [projected])
        self.save(row)
        saved, = self.tasks()
        self.assertEqual((saved["id"], saved["paidDate"], saved["remaining"]),
                         (projected["id"], "2026-02-14", 350_000))
        self.assertTrue(saved["recurring"])
        self.assertEqual(self.tasks("2026-03")[0]["paid"], 0)

    def test_new_advance_rolls_back_if_date_or_other_employee_changed(self):
        first = dict(self.item(), advancePaid=1_250_000)
        second = self.item(self.profile("B"))
        self.preview(first, second)
        before = self.snapshot()
        self.save(dict(first, advanceDate="2026-01-14"), second, expected=409)
        self.save(first, dict(second, proof="invalid"), expected=409)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.tasks(), [])
        # Even a new unpaid task for the same amount changes what was reviewed.
        self.advance()
        self.save(first, second, expected=409)
        self.assertEqual(self.tasks()[0]["paid"], 0)

    def test_already_recorded_payments_cannot_be_overwritten_in_attendance(self):
        self.advance()
        row = dict(self.item(), advancePaid=500_000)
        self.preview(row)
        self.pay()
        self.save(row, expected=409)
        error, = self.preview(row)
        self.assertIn("already recorded", error["error"])
        self.assertEqual(error["advanceRecorded"], 1_250_000)
        del row["advancePaid"]
        result, = self.preview(row)
        self.assertEqual((result["advanceRecorded"], result["entry"]["advance"]), (1_250_000, 1_250_000))
        self.assertEqual(self.save(row)[0]["entry"]["net"], 1_453_250)
        self.assertEqual(self.tasks()[0]["paid"], 1_250_000)

    def test_invalid_advance_amounts_and_dates_do_not_change_tasks(self):
        self.advance()
        before = self.snapshot()
        for changes in (dict(advancePaid=0), dict(advancePaid=-1), dict(advancePaid=True),
                        dict(advancePaid=1.5), dict(advancePaid=1_250_001), dict(advancePaid="100"),
                        dict(advanceDate="2026-01-10"), dict(advancePaid=1, advanceDate="2026-01-32"),
                        dict(advancePaid=1, advanceDate="2025-12-31")):
            with self.subTest(changes=changes):
                error, = self.preview(dict(self.item(), **changes))
                self.assertIn("error", error)
                self.assertEqual((error["advanceRecorded"], error["scheduledAdvance"]), (0, 1_250_000))
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.tasks()[0]["paid"], 0)

    def test_preview_uses_hr_and_saved_schedule_then_saves_only_drafts(self):
        self.advance()
        self.pay()
        first = dict(self.item(), rate=1, taxBase=2, advance=3, mealRate=4, net=5)
        other = self.profile("B", taxEnabled=False, mode="hourly", rate=20_000, mealRate=0)
        second = self.item(other, 2)
        second["rows"][1]["overtime"] = 1.5
        before = self.snapshot()
        a, b = self.preview(first, second)
        self.assertEqual(self.snapshot(), before)
        row = a["entry"]
        self.assertEqual((row["scheduled"], row["hours"], row["regular"]), (160, 160, 3_000_000))
        self.assertEqual((row["assessmentBase"], row["insurance"], row["tax"]),
                         (2_500_000, 287_500, 209_250))
        self.assertEqual((row["mealDays"], row["meals"], row["gross"]), (20, 200_000, 3_200_000))
        self.assertEqual((a["scheduledAdvance"], row["taskAdvance"], row["net"]),
                         (1_250_000, 1_250_000, 1_453_250))
        hourly = b["entry"]
        self.assertEqual((hourly["regular"], hourly["overtimePay"], hourly["net"]),
                         (290_000, 45_000, 335_000))
        self.assertEqual((hourly["employeeWithheld"], hourly["meals"], hourly["advance"]), (0, 0, 0))
        saved = self.save(first, second)
        state = self.app.state(self.owner)
        self.assertEqual(len(state["payroll"]["entries"]), 2)
        sheets = {r["id"]: r for r in state["timesheets"]["sheets"]}
        for result in saved:
            entry = result["entry"]
            self.assertEqual(entry["status"], "draft")
            self.assertEqual(sheets[entry["timesheetId"]]["status"], "approved")
            self.assertIn(entry, state["payroll"]["entries"])
        self.save(first, second, expected=409)
        self.assertIn("error", self.preview(first)[0])

    def test_owner_only_and_no_duplicate_employee_even_if_case_differs(self):
        staff = self.app.staff(self.owner)
        for action in ("payroll.attendancePreview", "payroll.attendanceSave"):
            self.app.act(staff, action, 403, items=[self.item()], **self.plan)
            self.app.act("", action, 401, items=[self.item()], **self.plan)
            self.act(action, 400, items=[self.item(), self.item(self.person.upper())], **self.plan)
        self.assertEqual(self.app.state(staff)["payroll"], {})

    def test_atomic_if_second_review_changed_or_missing(self):
        first, second = self.item(), self.item(self.profile("B"))
        self.preview(first, second)
        before = self.snapshot()
        # Same hours and pay, different attendance interval.
        second["rows"][0].update(clockIn="09:00", clockOut="17:30")
        self.save(first, second, expected=409)
        del second["proof"]
        self.save(first, second, expected=409)
        self.assertEqual(self.snapshot(), before)

    def test_stale_profile_advance_or_schedule_requires_new_preview(self):
        self.advance()
        row = self.item()
        self.preview(row)
        self.profile("A", person=self.person, rev=1, rate=3_300_000)
        self.save(row, expected=409)
        self.preview(row)
        self.pay()
        self.save(row, expected=409)
        self.preview(row)
        self.act("payroll.schedule", rev=1, **dict(self.plan, workdays=21))
        self.save(row, expected=409)
        self.plan["workdays"] = 21
        self.save(row, expected=409)
        self.assertEqual(self.snapshot()[:3], [0, 0, 0])

    def test_monthly_projection_is_unpaid_and_requires_its_own_workdays(self):
        self.advance()
        self.pay()
        self.plan.update(period="2026-02", workdays=18)
        row = self.item(days=18)
        self.act("payroll.attendancePreview", 409, items=[row], **self.plan)
        self.act("payroll.schedule", rev=0, **self.plan)
        result, = self.preview(row)
        self.assertEqual(result["scheduledAdvance"], 1_250_000)
        entry = result["entry"]
        self.assertEqual((entry["advance"], entry["scheduled"], entry["net"]), (0, 144, 2_683_250))

    def test_extra_regular_time_and_marked_overtime_remain_separate_on_edit(self):
        row = self.item(days=21)
        row["rows"][-1]["overtime"] = 2
        self.preview(row)
        entry = self.save(row)[0]["entry"]
        self.assertEqual((entry["scheduled"], entry["hours"], entry["regular"]), (160, 166, 3_112_500))
        self.assertEqual((entry["overtimePay"], entry["mealDays"]), (60_000, 21))
        self.act("payroll.save", **dict(entry, bonus=500))
        edited, = self.app.state(self.owner)["payroll"]["entries"]
        self.assertEqual(edited["net"], entry["net"] + 500)

    def test_individual_errors_do_not_block_review_of_valid_employees(self):
        underpaid = self.item(days=1)
        incomplete = self.item(self.profile("B", rate=0))
        valid = self.item(self.profile("C", taxBase=0), days=10)
        before = self.snapshot()
        a, b, c = self.preview(underpaid, incomplete, valid)
        self.assertIn("336,750", a["error"])
        self.assertIn("HR", b["error"])
        self.assertEqual(c["entry"]["assessmentBase"], 1_600_000)
        self.assertEqual(self.snapshot(), before)
        self.save(valid)
        self.assertEqual(self.snapshot()[:3], [1, 2, 1])

    def test_only_identical_approved_attendance_can_be_reused(self):
        row = self.item()
        ref = self.act("timesheets.submit", rev=0, period=self.plan["period"], **row)
        self.assertIn("error", self.preview(row)[0])
        self.act("timesheets.approve", id=ref["id"], rev=ref["rev"])
        row["rows"][0]["breakMinutes"] = 10
        self.assertIn("error", self.preview(row)[0])
        row["rows"][0]["breakMinutes"] = 30
        result, = self.preview(row)
        self.assertTrue(result["existingSheet"])
        self.assertEqual(self.save(row)[0]["entry"]["timesheetId"], ref["id"])
        self.assertEqual(self.snapshot()[:3], [1, 2, 1])

    def test_mixed_home_and_office_pay_counts_only_eligible_meals(self):
        row = self.item(days=18)
        row["rows"].extend([
            dict(date="2026-01-19", hours=8, workFromHome=True, includeMeal=True),
            dict(date="2026-01-20", hours=4, workFromHome=True, includeMeal=False)])
        preview = self.preview(row)[0]["entry"]
        self.assertEqual((preview["hours"], preview["regular"]), (156, 2_925_000))
        self.assertEqual((preview["mealDays"], preview["meals"]), (19, 190_000))
        self.assertEqual((preview["gross"], preview["net"]), (3_115_000, 2_618_250))
        row["rows"][-1]["includeMeal"] = True
        self.save(row, expected=409)
        self.assertEqual(self.preview(row)[0]["entry"]["net"], preview["net"] + 10_000)
        row["rows"][-1]["includeMeal"] = False
        self.preview(row)
        saved = self.save(row)[0]["entry"]
        sheet, = self.app.state(self.owner)["timesheets"]["sheets"]
        self.assertEqual((sheet["days"], sheet["mealDays"]), (20, 19))
        self.act("payroll.save", **dict(saved, mealDays=20))
        edited, = self.app.state(self.owner)["payroll"]["entries"]
        self.assertEqual((edited["mealDays"], edited["net"]), (19, preview["net"]))

    def test_home_only_no_meals_and_approved_location_mismatch(self):
        row = self.item(self.profile("Remote", taxEnabled=False), days=0)
        row["rows"] = [dict(date="2026-01-02", hours=7.5, overtime=1, workFromHome=True, includeMeal=False),
                       dict(date="2026-01-03", hours=8, workFromHome=True, includeMeal=False)]
        ref = self.act("timesheets.submit", period=self.plan["period"], rev=0, **row)
        self.act("timesheets.approve", id=ref["id"], rev=ref["rev"])
        row["rows"][1]["includeMeal"] = True
        self.assertIn("error", self.preview(row)[0])
        row["rows"][1]["includeMeal"] = False
        self.assertTrue(self.preview(row)[0]["existingSheet"])
        entry = self.save(row)[0]["entry"]
        self.assertEqual((entry["mealDays"], entry["meals"]), (0, 0))
        self.assertEqual((entry["regular"], entry["overtimePay"], entry["net"]), (290_625, 30_000, 320_625))

    def test_invalid_home_entries_cannot_create_timesheets_or_pay(self):
        row = self.item(days=1)
        home = dict(date="2026-01-02", hours=8, workFromHome=True, includeMeal=False)
        before = self.snapshot()
        for changes in (dict(workFromHome=1), dict(includeMeal="false"), dict(workFromHome=False),
                        dict(breakMinutes=30), dict(hours=0), dict(hours=24, overtime=1),
                        dict(clockIn="08:00", clockOut="16:00", breakMinutes=0),
                        dict(date="2026-01-01"), dict(date="2026-02-02")):
            with self.subTest(changes=changes):
                item = dict(row, rows=row["rows"] + [dict(home, **changes)])
                self.act("timesheets.preview", 400, rev=0, period=self.plan["period"], **item)
                self.assertIn("error", self.preview(item)[0])
        self.assertEqual(self.snapshot(), before)

    def test_other_branch_counts_as_work_but_adds_no_local_pay_or_meal(self):
        row = self.item(days=18)
        row["rows"].extend([
            dict(date="2026-01-19", workFromHome=True, includeMeal=False, hours=8),
            dict(date="2026-01-20", otherBranch=True, branchName="  River Garden  ",
                 hours=0, overtime=0, budgetId="", note="Training")])
        entry = self.preview(row)[0]["entry"]
        self.assertEqual((entry["workedDays"], entry["otherBranchDays"], entry["mealDays"]), (20, 1, 18))
        self.assertEqual((entry["hours"], entry["regular"], entry["meals"]), (152, 2_850_000, 180_000))
        self.assertEqual((entry["assessmentBase"], entry["employeeWithheld"], entry["net"]),
                         (2_500_000, 496_750, 2_533_250))
        row["rows"][-1]["branchName"] = "Different branch"
        self.save(row, expected=409)
        row["rows"][-1]["branchName"] = "River Garden"
        saved = self.save(row)[0]["entry"]
        sheet = self.act("timesheets.history", id=saved["timesheetId"])["versions"][0]
        self.assertEqual((sheet["days"], sheet["otherBranchDays"], sheet["mealDays"]), (20, 1, 18))
        branch = sheet["rows"][-1]
        self.assertEqual((branch["otherBranch"], branch["branchName"], branch["note"]),
                         (True, "River Garden", "Training"))
        self.assertEqual((branch["hours"], branch["overtime"], branch["includeMeal"]), (0, 0, False))
        self.act("payroll.save", **dict(saved, workedDays=90, otherBranchDays=0, mealDays=20))
        edited, = self.app.state(self.owner)["payroll"]["entries"]
        self.assertEqual((edited["workedDays"], edited["otherBranchDays"], edited["net"]),
                         (20, 1, 2_533_250))

    def test_branch_only_approves_zero_with_no_local_tax_or_advance_debit(self):
        row = dict(person=self.person, rows=[dict(date="2026-01-10", otherBranch=True)])
        other = dict(row, person=self.profile("Visiting", rate=0))
        before = self.snapshot()
        problem, = self.preview(dict(row, advancePaid=1))
        self.assertIn("exceed", problem["error"])
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.tasks(), [])
        self.preview(row, other)
        saved = self.save(row, other)
        for result in saved:
            entry = result["entry"]
            self.assertEqual((entry["workedDays"], entry["otherBranchDays"], entry["mealDays"]), (1, 1, 0))
            self.assertEqual(entry["taxMode"], "none")
            for key in ("hours", "overtime", "gross", "meals", "insurance", "tax", "deductions", "net"):
                self.assertEqual(entry[key], 0, key)
            self.act("payroll.save", 400, **dict(entry, bonus=100))
            self.act("payroll.save", **dict(entry, taxMode="auto", taxBase=2_500_000))
        self.assertTrue(all(r["net"] == 0 for r in self.app.state(self.owner)["payroll"]["entries"]))

    def test_branch_only_reuses_approved_sheet_only_if_branch_matches(self):
        row = dict(person=self.person, rows=[dict(date="2026-01-10", otherBranch=True,
                                                 branchName="Branch A", includeMeal=False)])
        ref = self.act("timesheets.submit", period=self.plan["period"], rev=0, **row)
        self.act("timesheets.approve", id=ref["id"], rev=1)
        row["rows"][0]["branchName"] = "Branch B"
        self.assertIn("error", self.preview(row)[0])
        row["rows"][0]["branchName"] = "Branch A"
        self.assertTrue(self.preview(row)[0]["existingSheet"])
        self.assertEqual(self.save(row)[0]["entry"]["timesheetId"], ref["id"])

    def test_branch_rejects_conflicting_fields_and_overlaps_in_either_order(self):
        base = dict(date="2026-01-02", otherBranch=True, hours=0, overtime=0)
        budget = test_server.key()
        self.act("submit", id=budget, plan=dict(test_server.sample(), dept="HR"))
        self.act("decide", id=budget, status="approved", approved=1_000_000)
        invalid = [[dict(base, **changes)] for changes in (
            dict(otherBranch=1), dict(otherBranch=False, hours=8, branchName="Elsewhere"),
            dict(branchName="x"*121), dict(hours=1), dict(overtime=1), dict(workFromHome=True),
            dict(includeMeal=True), dict(clockIn="08:00", clockOut="16:00"), dict(breakMinutes=1),
            dict(budgetId=budget))]
        for extra in (base, dict(date=base["date"], budgetId=budget, hours=8),
                      dict(date=base["date"], workFromHome=True, hours=5)):
            invalid.extend(([base, extra], [extra, base]))
        before = self.snapshot()
        for rows in invalid:
            with self.subTest(rows=rows):
                self.act("timesheets.submit", 400, person=self.person, rev=0,
                         period=self.plan["period"], rows=rows)
        self.assertEqual(self.snapshot(), before)

    def test_schedule_is_private_validated_and_persistent_per_month(self):
        staff = self.app.staff(self.owner)
        self.app.act(staff, "payroll.schedule", 403, rev=1, **self.plan)
        self.app.act("", "payroll.schedule", 401, rev=1, **self.plan)
        self.assertEqual(self.app.state(staff)["payroll"], {})
        self.act("payroll.schedule", 409, rev=0, **self.plan)
        for changes in (dict(period="2026-13"), dict(period="2026-02", workdays=29),
                        dict(workdays=32), dict(workdays=0), dict(workdays=20.1), dict(workdays=True),
                        dict(hoursPerDay=False), dict(hoursPerDay=0), dict(hoursPerDay=24.01),
                        dict(hoursPerDay=7.256), dict(hoursPerDay="8")):
            with self.subTest(changes=changes):
                self.act("payroll.schedule", 400, rev=1, **dict(self.plan, **changes))
        row = self.item()
        self.preview(row)
        entry = self.save(row)[0]["entry"]
        updated = dict(self.plan, hoursPerDay=7.25, workdays=22)
        self.act("payroll.schedule", rev=1, **updated)
        leap = dict(period="2028-02", workdays=29, hoursPerDay=8)
        self.act("payroll.schedule", rev=0, **leap)
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        state = self.app.state(self.owner)["payroll"]
        self.assertEqual(state["schedules"], {"2026-01": dict(updated, rev=2), "2028-02": dict(leap, rev=1)})
        self.assertEqual(state["entries"], [entry])


class HomeDayExchangeTests(unittest.TestCase):
    def test_returned_sheet_preserves_remote_flags_in_both_directions_and_history(self):
        pair = test_exchange.ExchangeTests()
        self.addCleanup(pair.doCleanups)
        pair.setUp()
        remote = dict(date="2026-01-12", hours=7, workFromHome=True, includeMeal=False)
        away = dict(date="2026-01-11", otherBranch=True, branchName="Other office", hours=0)
        sheet = dict(period="2026-01", person=pair.sid, rows=[remote, away])
        ref = pair.ceo_act("timesheets.submit", rev=0, **sheet)
        key = ref["id"]
        pair.ceo_act("timesheets.return", id=key, rev=1, reason="Check hours")
        pair.start()
        initial, = pair.m("timesheets.history", id=key)["versions"]
        self.assertTrue(initial["rows"][0]["otherBranch"])
        self.assertTrue(initial["rows"][1]["workFromHome"])
        self.assertFalse(initial["rows"][1]["includeMeal"])
        remote["hours"] = 8
        pair.m("timesheets.submit", rev=2, **sheet)
        packet = pair.export()
        review = pair.tx("preview", packet)["review"]
        pair.tx("apply", packet, review=review, selected=["hours:" + key])
        pair.ceo_act("timesheets.approve", id=key, rev=3)
        history = pair.ceo_act("timesheets.history", id=key)["versions"]
        self.assertEqual([v["hours"] for v in history], [8, 8, 7, 7])
        for revision in history:
            self.assertEqual((revision["days"], revision["mealDays"], revision["otherBranchDays"]), (2, 0, 1))
            self.assertTrue(revision["rows"][0]["otherBranch"])
            self.assertEqual(revision["rows"][0]["branchName"], "Other office")
            self.assertTrue(revision["rows"][1]["workFromHome"])
            self.assertFalse(revision["rows"][1]["includeMeal"])
        latest = pair.ceo_act("versions.list", kind="hours", item=key)["entries"][0]
        snapshot = pair.ceo_act("versions.detail", seq=latest["seq"])["selected"]["data"]
        self.assertEqual(snapshot, history[0])


if __name__ == "__main__":
    unittest.main()
