"""Employee timesheet corrections. Only a reviewed owner decision replaces the source."""
import json
import uuid

import hr
import payroll
import server as srv
import timesheets


SCHEMA = """
CREATE TABLE IF NOT EXISTS time_request (
    id TEXT PRIMARY KEY,
    sheet TEXT NOT NULL REFERENCES timesheet(id),
    person TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
    data TEXT NOT NULL,
    original TEXT NOT NULL,
    proposed TEXT NOT NULL,
    pay_review TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS time_request_pending ON time_request(sheet) WHERE status='pending';
CREATE INDEX IF NOT EXISTS time_request_person ON time_request(person);
"""


def state(db, user):
    if not user or user.get("manager") or srv.is_manager(db):
        return {}
    rows = db.execute("""SELECT data FROM time_request WHERE ? OR person=?
                         ORDER BY status='pending' DESC, rowid DESC""", (user["admin"], user["id"]))
    return {"items": [json.loads(row[0]) for row in rows]}


def _pay(db, sheet):
    row = db.execute("SELECT data FROM payroll_entries WHERE person=? AND period=?",
                     (sheet["person"], sheet["period"])).fetchone()
    if row:
        entry = json.loads(row[0])
        payroll._set_split(entry)
        return entry


def _unlocked(entry):
    srv.check(not entry or entry["status"] == "draft",
              "Payroll is locked for this month. The timesheet cannot be changed.", 409)


def _validate(db, original, body):
    employee = hr.employee(db, original["person"])
    srv.check(employee, "Employee is no longer active.", 409)
    rows = body.get("rows")
    srv.check(isinstance(rows, list) and len(rows) <= 124, "Use up to 124 work entries.")
    # Restrict the worker portal to budget references already visible on this
    # sheet. Never allow it to look up arbitrary budgets from a department.
    allowed = {row["budgetId"] for row in original["rows"] if row.get("budgetId")}
    for row in rows:
        budget = srv.field(srv.obj(row), "budgetId", False, 36)
        srv.check(not budget or budget in allowed, "Keep only budgets already on this timesheet.")
    return timesheets._rows(db, employee, original["period"], rows, False,
                            other_branch_days=body.get("otherBranchDays"))


def _propose(db, user, body, *, preview):
    srv.check(not user["admin"], "Only the employee can request a correction.", 403)
    sheet = timesheets._load(db, srv.uid(body, "sheetId"))
    srv.check(sheet["person"] == user["id"], "Timesheet not found.", 404)
    srv.check(sheet["rev"] == srv.amount(body, "rev", 1),
              "The timesheet changed. Reload the latest version before editing.", 409)
    srv.check(not db.execute("SELECT 1 FROM time_request WHERE sheet=? AND status='pending'",
                             (sheet["id"],)).fetchone(), "A correction is already awaiting review.", 409)
    _unlocked(_pay(db, sheet))
    data = _validate(db, sheet, body)
    if preview:
        return data
    srv.check(data["rows"] != sheet["rows"] or data["otherBranchDays"] != sheet.get("otherBranchDays", 0),
              "Change at least one work entry or the number of branch days.")
    reason = srv.field(body, "reason", limit=500)
    summary = dict(id=str(uuid.uuid4()), sheetId=sheet["id"], rev=sheet["rev"],
                   person=sheet["person"], period=sheet["period"], name=sheet["name"], dept=sheet["dept"],
                   reason=reason, status="pending", submitted=srv.now(), decided="", response="")
    proposed = dict(data, id=sheet["id"], rev=sheet["rev"] + 1, period=sheet["period"],
                    person=sheet["person"], name=sheet["name"], dept=sheet["dept"], status="proposed")
    db.execute("""INSERT INTO time_request(id,sheet,person,status,data,original,proposed)
                  VALUES(?,?,?,?,?,?,?)""", (summary["id"], sheet["id"], sheet["person"], "pending",
                                            srv.dump(summary), srv.dump(sheet), srv.dump(proposed)))
    return dict(id=summary["id"], status="pending")


def _load(db, user, key):
    row = db.execute("""SELECT data, original, proposed, pay_review FROM time_request
                        WHERE id=? AND (? OR person=?)""", (key, user["admin"], user["id"])).fetchone()
    srv.check(row, "Request not found.", 404)
    summary = json.loads(row[0])
    data = dict(summary, original=json.loads(row[1]), proposed=json.loads(row[2]))
    if not user["admin"]:
        # Do not expose internal approver identity or unrelated metadata in the
        # employee portal. Workers only need their own attendance comparison.
        keys = ("id", "period", "rev", "status", "rows", "days", "hours", "overtime", "mealDays", "otherBranchDays")
        for side in ("original", "proposed"):
            data[side] = {k: data[side][k] for k in keys if k in data[side]}
    elif row[3]:
        data.update(json.loads(row[3]))
    return summary, data


def _apply(db, owner, request, pay):
    original, proposed = request["original"], request["proposed"]
    current = timesheets._load(db, request["sheetId"])
    srv.check(current == original, "This request refers to a superseded timesheet. Reject it and request a new edit.", 409)
    _unlocked(pay)
    normalized = _validate(db, original, proposed)
    srv.check(all(proposed.get(k) == value for k, value in normalized.items()),
              "The reviewed work entries are out of date. Request a new edit.", 409)
    updated = dict(current, **normalized)
    updated.update(status="approved", reason="", correctionId=request["id"])
    timesheets._save(db, owner, updated)
    if not pay:
        return None, ""
    if not pay.get("timesheetId"):
        return pay, "This draft uses manual hours. Review it separately in Payroll."
    srv.check(pay["timesheetId"] == updated["id"] and pay.get("timesheetRev", original["rev"]) == original["rev"],
              "The payroll draft uses a different timesheet revision. Review it in Payroll first.", 409)
    # The owner may have customized the draft. Start from the reviewed pay
    # inputs, replacing the attendance figures only. Reuse normal validation
    # for allocations, meal rules, the advance, tax, split and month limits.
    body = dict(pay, action="payroll.save", hours=updated["hours"], overtime=updated["overtime"],
                otherBranchDays=updated["otherBranchDays"])
    # A fully external month forces taxMode=none even for taxable employees.
    # Never treat that temporary zero-pay exemption as a withholding preference.
    if (original.get("otherBranchDays") == original["days"]
            and updated["otherBranchDays"] < updated["days"]):
        row = db.execute("SELECT data FROM employee WHERE id=?", (pay["person"],)).fetchone()
        employee = json.loads(row[0]) if row else {}
        srv.check("taxEnabled" in employee,
                  "The original timesheet had no local pay. Set withholding for this employee in Salary first.", 409)
        body.update(taxMode="auto" if employee["taxEnabled"] else "none", taxBase=employee.get("taxBase", 0))
        if not pay["rate"] and employee["mode"] == pay["mode"]:
            body.update(rate=employee["rate"], overtimeRate=employee["overtimeRate"])
    payroll.operate(db, owner, body)
    return _pay(db, updated), ""


def _review(db, owner, request, approve=False, proof=""):
    """Use the normal write path to project changes, rolling previews back in full."""
    pay = _pay(db, request)
    result = dict(currentPay=pay, proposedPay=None, blocker="", warning="", proof="")
    db.execute("SAVEPOINT correction_review")
    commit = False
    try:
        proposed_pay, warning = _apply(db, owner, request, pay)
        # A regenerated updatedAt timestamp differs from preview to approval.
        # Include both the actual draft and all deterministic proposed values.
        comparison = {k: v for k, v in proposed_pay.items() if k != "updatedAt"} if proposed_pay else None
        token = srv.digest(srv.dump([request["id"], request["original"], request["proposed"], pay, comparison])).hex()
        if approve:
            srv.check(token == proof, "The timesheet or payroll changed. Review the comparison again.", 409)
            commit = True
        result.update(proposedPay=proposed_pay, warning=warning, proof=token)
    except srv.Problem as exc:
        if approve:
            raise
        result["blocker"] = str(exc)
    finally:
        if not commit:
            db.execute("ROLLBACK TO correction_review")
        db.execute("RELEASE correction_review")
    return result


def operate(db, user, body):
    srv.check(user, "Sign in first.", 401)
    srv.check(not user.get("manager") and not srv.is_manager(db), "Use the employee or owner workspace.", 403)
    action = srv.field(body, "action")
    if action in ("time_requests.preview", "time_requests.submit"):
        return _propose(db, user, body, preview=action == "time_requests.preview")
    srv.check(action in ("time_requests.detail", "time_requests.approve", "time_requests.reject"),
              "Unknown correction request action.")
    if action != "time_requests.detail":
        srv.require_owner(user)
    summary, request = _load(db, user, srv.uid(body))
    if action == "time_requests.detail":
        if user["admin"] and summary["status"] == "pending":
            request.update(_review(db, user, request))
        return request
    srv.check(summary["status"] == "pending", "This request has already been reviewed.", 409)
    approve = action == "time_requests.approve"
    response = srv.field(body, "response", required=not approve, limit=500)
    if approve:
        review = _review(db, user, request, approve=True, proof=srv.field(body, "proof"))
        review["proof"] = ""
    else:
        # Rejection remains available for stale requests and locked months.
        review = dict(currentPay=_pay(db, request), proposedPay=None, blocker="", warning="", proof="")
    summary.update(status="approved" if approve else "rejected", decided=srv.now(), response=response)
    saved = db.execute("""UPDATE time_request SET status=?,data=?,pay_review=?
                          WHERE id=? AND status='pending'""",
                       (summary["status"], srv.dump(summary), srv.dump(review), summary["id"]))
    srv.check(saved.rowcount == 1, "This request has already been reviewed.", 409)
    return dict(id=summary["id"], status=summary["status"])
