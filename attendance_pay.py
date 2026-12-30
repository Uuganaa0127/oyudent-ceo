"""Calculate a reviewed month's attendance with the ordinary timesheet and pay rules."""
from collections import defaultdict
from contextlib import contextmanager
import json
import uuid

import hr
import monthly
import payroll
import server as srv
import timesheets
from payroll_schedule import require_schedule


@contextmanager
def _stage(db, save):
    # A preview rolls back all submitted and approved sheets, pay and history.
    # A failed save also reverts any earlier employees in this batch.
    db.execute("SAVEPOINT attendance_pay")
    complete = False
    try:
        yield
        complete = True
    finally:
        if not (complete and save):
            db.execute("ROLLBACK TO attendance_pay")
        db.execute("RELEASE attendance_pay")


def _sheet(db, user, person, period, rows, branch_days):
    prior = db.execute("SELECT id FROM timesheet WHERE person=? AND period=?",
                       (person, period)).fetchone()
    if prior:
        sheet = timesheets.get_approved(db, prior[0])
        employee = hr.employee(db, person)
        srv.check(employee, "Choose an active employee.", 404)
        incoming = timesheets._rows(db, employee, period, rows, False, other_branch_days=branch_days)
        # Clock files may omit client labels. Retain the approved labels,
        # notes and budget titles. Never silently ignore a new client. The actual
        # intervals, work location, meal eligibility and assignments must match.
        def intervals(records):
            keys = ("date", "clockIn", "clockOut", "breakMinutes", "hours", "overtime",
                    "workFromHome", "includeMeal", "otherBranch", "branchName", "budgetId")
            return [tuple(r.get(k) for k in keys) for r in records]

        srv.check(incoming["otherBranchDays"] == sheet.get("otherBranchDays", 0)
                  and intervals(incoming["rows"]) == intervals(sheet["rows"]),
                  "Attendance differs from the approved timesheet. Review it in Timesheets.", 409)
        srv.check(all(not row.get("client") or row["client"] == old.get("client")
                      for row, old in zip(incoming["rows"], sheet["rows"])),
                  "Client differs from the approved timesheet. Review it in Timesheets.", 409)
        return sheet, True

    ref = timesheets.operate(db, user, dict(action="timesheets.submit", period=period,
                                           person=person, rev=0, rows=rows, otherBranchDays=branch_days))
    timesheets.operate(db, user, dict(action="timesheets.approve", **ref))
    return timesheets.get_approved(db, ref["id"]), False


def _record_advance(db, user, period, item, person, tasks, recorded):
    """Record an earlier payment in Monthly to-do without creating a transfer."""
    if "advancePaid" not in item:
        srv.check("advanceDate" not in item, "Enter the paid amount with its payment date.")
        return None
    paid = srv.amount(item, "advancePaid", 1)
    srv.check(not recorded, "This advance is already recorded. Review it in Monthly to-do.", 409)
    paid_date = srv.date_field({"date": item.get("advanceDate", period + "-15")})
    srv.check(paid_date[:7] == period, "Choose the payment date in this pay month.")
    srv.check(len(tasks) <= 1, "Review multiple advance tasks in Monthly to-do.", 409)
    if tasks:
        ref = tasks[0]
        srv.check(paid <= ref["cost"], "The advance exceeds the scheduled amount. Check Monthly to-do.")
    else:
        ref = monthly.operate(db, user, dict(action="monthly.save", person=person, period=period,
                                            rev=0, salaryAdvance=True, repeat=False, cost=paid))
    monthly.operate(db, user, dict(action="monthly.pay", period=period, id=ref["id"], rev=ref["rev"],
                                  paid=paid, paidDate=paid_date))
    return paid_date


def _calculate(db, user, schedule, item, person, tasks, recorded, period_gross, save):
    period = schedule["period"]
    srv.check(not db.execute("SELECT 1 FROM payroll_entries WHERE period=? AND person=?",
                             (period, person)).fetchone(),
              "This employee already has pay for that month. Review it in Payroll.", 409)
    row = db.execute("SELECT data FROM employee WHERE id=?", (person,)).fetchone()
    profile = json.loads(row[0]) if row else {}
    sheet, existing = _sheet(db, user, person, period, item.get("rows"), item.get("otherBranchDays"))
    elsewhere = sheet.get("otherBranchDays", 0) == sheet["days"]
    if not elsewhere:
        srv.check(profile.get("rate"), "Set the employee's salary or hourly rate in HR.")
        srv.check("taxEnabled" in profile and "mealRate" in profile,
                  "Choose withholding and enter meals per day in HR. Enter 0 for no meals.")
    srv.check(not sheet["overtime"] or profile["overtimeRate"], "Set the overtime rate in HR.")
    paid_date = _record_advance(db, user, period, item, person, tasks, recorded)
    # payroll.save reads the current profile, counts meal-eligible dates
    # and deducts the amount recorded in Monthly to-do exactly once.
    draft = dict(action="payroll.save", id=str(uuid.uuid4()), version=0, person=person,
                 period=period, timesheetId=sheet["id"], mode=profile.get("mode", "monthly"),
                 rate=profile.get("rate", 0),
                 workdays=schedule["workdays"], hours=sheet["hours"], overtime=sheet["overtime"],
                 overtimeRate=profile.get("overtimeRate", 0), bonus=0, other=0)
    if elsewhere:
        draft.update(taxMode="none", mealMode="daily", mealRate=profile.get("mealRate", 0))
    if draft["mode"] == "monthly":
        draft["hoursPerDay"] = schedule["hoursPerDay"]
    payroll.operate(db, user, draft, period_gross=period_gross)
    entry = json.loads(db.execute("SELECT data FROM payroll_entries WHERE id=?",
                                  (draft["id"],)).fetchone()[0])

    # Bind each review to the normalized input and server calculation. Fresh
    # identifiers and timestamps are intentionally different on the save pass.
    review = {k: v for k, v in entry.items() if k not in ("id", "updatedAt") and
              (existing or k != "timesheetId")}
    # Bind the proposal to the prior schedule and the actual payment date.
    # Never use the new random ID of a one-time advance as part of the proof.
    prior = [(t["id"], t["rev"], t["cost"]) for t in tasks]
    proof = srv.digest(srv.dump([review, profile.get("rev", 0), sheet["rows"], schedule,
                                 prior, recorded, paid_date])).hex()
    if save:
        srv.check(item.get("proof") == proof,
                  "Attendance or payroll changed. Review the updated calculation before saving.", 409)
    return dict(existingSheet=existing, entry=entry if save else review, proof=proof)


def operate(db, user, body):
    srv.require_owner(user)
    srv.check(not srv.is_manager(db), "Calculate pay in the CEO workspace.", 403)
    schedule = require_schedule(db, body)
    period = schedule["period"]
    items = body.get("items")
    srv.check(isinstance(items, list) and 1 <= len(items) <= 1000, "Include 1 to 1,000 employees.")
    people = [srv.uid(srv.obj(item), "person") for item in items]
    srv.check(len(people) == len(set(people)), "Include each employee only once.")
    advances = defaultdict(list)
    for task in monthly.state(db, user, period)["items"]:
        if task.get("salaryAdvance"):
            advances[task["person"]].append(task)
    period_gross = payroll._period_gross(db, period)
    save = body["action"] == "payroll.attendanceSave"
    results = []
    with _stage(db, save):
        for person, item in zip(people, items):
            tasks = advances[person]
            recorded = payroll._task_advance(db, person, period)
            try:
                result = _calculate(db, user, schedule, item, person, tasks, recorded, period_gross, save)
                period_gross += result["entry"]["gross"]
            except srv.Problem as error:
                if save:
                    raise
                result = dict(error=str(error))
            results.append(dict(person=person, scheduledAdvance=sum(t["cost"] for t in tasks),
                                advanceRecorded=recorded, **result))
    return dict(period=period, items=results)
