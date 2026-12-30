"""Timesheet corrections and linked draft pay, using isolated employee and owner sessions."""
from pathlib import Path
import unittest

import server
import test_server
import time_requests


class TimeRequestsTests(unittest.TestCase):
    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.worker = self.app.staff(self.owner)
        self.person = self.app.state(self.worker)["user"]["id"]
        self.period = "2026-02"
        self.rows = [dict(date=f"{self.period}-{n:02}", hours=8) for n in range(1, 21)]
        self.sheet = self.app.act(self.worker, "timesheets.submit", person=self.person,
                                  period=self.period, rev=0, rows=self.rows).body["id"]

    def act(self, user, action, status=200, **body):
        return self.app.act(user, "time_requests." + action, status, **body).body

    def propose(self, action="submit", status=200, actor=None, **changes):
        data = dict(sheetId=self.sheet, rev=1, rows=self.rows[:-1], otherBranchDays=1, reason="Other branch")
        return self.act(actor or self.worker, action, status, **{**data, **changes})

    def detail(self, request_id, actor=None):
        return self.act(actor or self.owner, "detail", id=request_id)

    def approve(self, request_id, status=200, **changes):
        data = dict(id=request_id, proof=self.detail(request_id)["proof"])
        return self.act(self.owner, "approve", status, **{**data, **changes})

    def hours(self):
        return self.app.act(self.owner, "timesheets.history", id=self.sheet).body["versions"]

    def pay(self, **changes):
        self.app.act(self.owner, "timesheets.approve", id=self.sheet, rev=1)
        fields = dict(id=test_server.key(), version=0, person=self.person, period=self.period,
                      timesheetId=self.sheet, mode="monthly", rate=3_000_000, hoursPerDay=8,
                      hours=160, workdays=20, overtime=0, overtimeRate=22000,
                      taxMode="auto", taxBase=2_500_000, mealMode="daily", mealRate=10000,
                      secondPayment=755255, other=1000, advance=1250000, bonus=5000, training=1500,
                      notes="Private payroll")
        self.app.act(self.owner, "payroll.save", **{**fields, **changes})
        return self.payslip()

    def payslip(self):
        slip, = self.app.state(self.owner)["payroll"]["entries"]
        return slip

    def snapshot(self):
        with server.database(self.app.srv.db_file) as db:
            return [list(map(tuple, db.execute(f"SELECT * FROM {name}"))) for name in (
                "timesheet", "timesheet_revision", "payroll_entries", "changes", "audit", "time_request")]

    def test_approval_preserves_original_recalculates_meals_pay_tax_and_split(self):
        pay = self.pay()
        original, first = self.hours()
        before = self.snapshot()
        preview = self.propose("preview", rev=2)
        self.assertEqual((preview["days"], preview["mealDays"], preview["otherBranchDays"]), (20, 19, 1))
        self.assertEqual(self.snapshot(), before)
        key = self.propose(rev=2, net=50, hours=95, statusFlag="approved")["id"]
        self.assertEqual(self.hours(), [original, first])
        pending = self.snapshot()
        report = self.detail(key)
        self.assertEqual(self.snapshot(), pending)
        self.assertEqual(report["original"], original)
        self.assertEqual(report["proposed"]["hours"], 152)
        self.assertEqual(report["proposed"]["rev"], 3)
        self.assertFalse(report["blocker"])
        self.assertEqual(report["currentPay"], pay)
        proposed = report["proposedPay"]
        self.assertEqual(proposed["version"], 2)
        self.assertEqual(proposed["net"], pay["net"] - 160000)
        self.assertEqual(proposed["separateDue"], pay["separateDue"] - 160000)
        self.assertEqual(proposed["meals"], 190000)
        self.assertEqual(proposed["employeeWithheld"], 496750)
        for k in ("rate", "bonus", "overtimeRate", "other", "training", "advance", "notes", "secondPayment"):
            self.assertEqual(proposed[k], pay[k])
        self.assertEqual(self.detail(key)["proof"], report["proof"])
        self.act(self.owner, "approve", id=key, proof=report["proof"], response="Checked", net=0)
        saved = self.payslip()
        self.assertEqual(saved, dict(proposed, updatedAt=saved["updatedAt"]))
        self.assertEqual(saved["timesheetRev"], 3)
        updated, frozen, submitted = self.hours()
        self.assertEqual((frozen, submitted), (original, first))
        self.assertEqual((updated["rev"], updated["status"], updated["hours"]), (3, "approved", 152))
        self.assertEqual(updated["correctionId"], key)
        self.assertEqual(self.detail(key)["proposedPay"], saved)
        self.assertEqual(self.detail(key, self.worker)["response"], "Checked")
        self.act(self.owner, "approve", 409, id=key, proof=report["proof"])
        self.act(self.owner, "reject", 409, id=key, response="Repeated")

    def test_privacy_duplicate_review_rejection_and_retry(self):
        self.pay()
        other = self.app.staff(self.owner, "other@example.test")
        self.propose(status=404, actor=other, rev=2)
        self.propose(status=403, actor=self.owner, rev=2)
        self.propose(status=409, rev=1)
        self.propose(status=400, rev=2, reason="  ")
        self.propose(status=400, rev=2, rows=self.rows, otherBranchDays=0)
        key = self.propose(rev=2)["id"]
        self.propose(status=409, rev=2)
        self.act(other, "detail", 404, id=key)
        self.act(self.worker, "approve", 403, id=key, proof="invalid")
        self.act(self.worker, "reject", 403, id=key, response="No")
        self.act(self.owner, "reject", 400, id=key, response="")
        self.assertEqual(self.app.state(other)["time_requests"]["items"], [])
        self.assertEqual(self.app.state(self.worker)["time_requests"]["items"][0]["status"], "pending")
        self.assertEqual(self.app.state(self.owner)["time_requests"]["items"][0]["person"], self.person)
        for stage in ("pending", "rejected"):
            if stage == "rejected":
                self.act(self.owner, "reject", id=key, response="Check dates")
            detail = self.detail(key, self.worker)
            self.assertEqual(detail["status"], stage)
            for token in ("actorId", "currentPay", "proposedPay", "proof", "Private payroll", "net", "secondPayment"):
                self.assertNotIn(token, server.dump(detail))
                self.assertNotIn(token, server.dump(self.app.state(self.worker)["time_requests"]))
        self.assertEqual(self.payslip()["version"], 1)
        self.assertEqual(len(self.hours()), 2)
        self.assertNotEqual(self.propose(rev=2)["id"], key)

    def test_submitted_clock_changes_and_home_days(self):
        revised = [dict(date="2026-02-02", clockIn="09:00", clockOut="17:30", breakMinutes=30),
                   dict(date="2026-02-03", workFromHome=True, includeMeal=False, hours=6, overtime=1)]
        key = self.propose(rows=revised, otherBranchDays=2)["id"]
        view = self.detail(key)
        self.assertEqual((view["currentPay"], view["proposedPay"]), (None, None))
        self.assertEqual(view["proposed"]["days"], 4)
        self.assertEqual(view["proposed"]["mealDays"], 1)
        self.assertEqual(view["proposed"]["hours"], 14)
        self.assertEqual(view["proposed"]["overtime"], 1)
        self.approve(key)
        approved, prior = self.hours()
        self.assertEqual((approved["status"], prior["status"]), ("approved", "submitted"))
        self.assertEqual(approved["rows"][0]["clockIn"], "09:00")
        self.assertTrue(approved["rows"][1]["workFromHome"])
        self.assertEqual(self.app.state(self.owner)["payroll"]["entries"], [])

    def test_only_dates_employee_and_budget_already_on_sheet_allowed(self):
        key = test_server.key()
        self.app.act(self.owner, "submit", id=key, plan=test_server.sample())
        self.app.act(self.owner, "decide", id=key, status="approved", approved=1000000)
        for row in (dict(date="2026-01-01", hours=8), dict(date="2026-02-01", hours=9, budgetId=key),
                    dict(date="2026-02-01", hours=5, otherBranch=True)):
            self.propose(status=400, rows=[row])
        self.propose(status=400, otherBranchDays=10)
        self.propose(status=400, otherBranchDays=-1)
        self.assertFalse(self.app.state(self.owner)["time_requests"]["items"])

    def test_stale_payroll_proof_and_lock(self):
        pay = self.pay()
        key = self.propose(rev=2)["id"]
        proof = self.detail(key)["proof"]
        self.app.act(self.owner, "payroll.save", **dict(pay, bonus=50000))
        before = self.snapshot()
        self.act(self.owner, "approve", 409, id=key, proof=proof)
        self.assertEqual(before, self.snapshot())
        fresh = self.detail(key)["proof"]
        self.assertNotEqual(fresh, proof)
        self.app.act(self.owner, "payroll.finalize", id=pay["id"], version=2)
        self.assertTrue(self.detail(key)["blocker"])
        self.act(self.owner, "approve", 409, id=key, proof=fresh)
        self.act(self.owner, "reject", id=key, response="Closed")
        self.propose(status=409, rev=2)
        self.assertEqual(len(self.hours()), 2)

    def test_stale_sheet_rejected_after_another_decision(self):
        key = self.propose()["id"]
        proof = self.detail(key)["proof"]
        self.app.act(self.owner, "timesheets.approve", id=self.sheet, rev=1)
        self.assertTrue(self.detail(key)["blocker"])
        self.act(self.owner, "approve", 409, id=key, proof=proof)
        self.act(self.owner, "reject", id=key, response="Superseded")
        self.assertEqual(self.hours()[0]["hours"], 160)

    def test_branch_only_count_and_manual_draft(self):
        manual = self.pay(timesheetId="", mealDays=20)
        key = self.propose(rev=2, rows=[], otherBranchDays=15)["id"]
        detail = self.detail(key)
        self.assertTrue(detail["warning"])
        self.assertEqual((detail["proposed"]["days"], detail["proposed"]["hours"]), (15, 0))
        self.approve(key)
        self.assertEqual(self.payslip(), manual)
        self.assertEqual(self.hours()[0]["rows"], [])

    def test_invalid_payment_totals_block_review_without_partial_timesheet_changes(self):
        self.pay()
        key = self.propose(rev=2, rows=self.rows[:3])["id"]
        before = self.snapshot()
        view = self.detail(key)
        self.assertIn("exceed gross pay", view["blocker"])
        self.assertEqual(view["proof"], "")
        self.assertEqual(before, self.snapshot())
        self.act(self.owner, "approve", 400, id=key, proof="invalid")
        self.assertEqual(before, self.snapshot())

    def test_switch_from_other_branch_only_to_local_pay_restores_verified_withholding(self):
        self.app.act(self.owner, "timesheets.return", id=self.sheet, rev=1, reason="Paid at West")
        self.app.act(self.worker, "timesheets.submit", person=self.person, period=self.period,
                     rev=2, rows=[], otherBranchDays=20)
        self.app.act(self.owner, "timesheets.approve", id=self.sheet, rev=3)
        self.app.act(self.owner, "payroll.save", id=test_server.key(), person=self.person, version=0,
                     period=self.period, timesheetId=self.sheet, workdays=20, hoursPerDay=8,
                     mode="monthly", hours=0, rate=0, overtime=0, overtimeRate=0,
                     taxMode="none", bonus=0, other=0, mealMode="daily", mealRate=10000)
        key = self.propose(rev=4, rows=self.rows, otherBranchDays=0)["id"]
        self.assertIn("withholding", self.detail(key)["blocker"])
        self.assertEqual(self.payslip()["net"], 0)
        self.app.act(self.owner, "hr.save", rev=0, person=self.person, code="E01", name="Staff",
                     dept="Сургалт", contract="full", mode="monthly", scheduled=160,
                     rate=3000000, overtimeRate=22000, taxEnabled=True, taxBase=2500000, mealRate=10000)
        detail = self.detail(key)
        self.assertFalse(detail["blocker"])
        self.assertEqual(detail["proposedPay"]["taxMode"], "auto")
        self.assertEqual(detail["proposedPay"]["employeeWithheld"], 496750)
        self.assertEqual(detail["proposedPay"]["net"], 2703250)
        self.approve(key)
        self.assertEqual(self.payslip()["net"], 2703250)

    def test_manager_has_no_access(self):
        manager = server.initialize(Path(self.app.directory.name) / "mgr", manager=True)
        with server.database(manager) as db:
            user = dict(id=test_server.key(), name="Manager", admin=True)
            self.assertEqual(time_requests.state(db, user), {})
            with self.assertRaises(server.Problem) as caught:
                time_requests.operate(db, user, dict(action="time_requests.detail", id=test_server.key()))
            self.assertEqual(caught.exception.status, 403)
