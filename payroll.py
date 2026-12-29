"""Owner-only payroll register. No transfers, inferred taxes or public budget writes."""
import calendar
import datetime as dt
from decimal import Decimal
import json
import re
import uuid

import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS payroll_entries (
    id TEXT PRIMARY KEY, person TEXT NOT NULL, period TEXT NOT NULL,
    data TEXT NOT NULL, UNIQUE(period,person)
);
"""


def state(db, user):
    if not user or not user["admin"]:
        return {}
    rows = db.execute("SELECT data FROM payroll_entries ORDER BY period DESC, rowid DESC")
    return {"entries": [json.loads(r[0]) for r in rows]}


def _month(data):
    period = srv.field(data, "period")
    srv.check(re.fullmatch(r"[1-9][0-9]{3}-(0[1-9]|1[0-2])", period),
              "Use YYYY-MM for the payroll month.")
    days = calendar.monthrange(int(period[:4]), int(period[-2:]))[1]
    return period, days * 24 * 100


def _hours(data, key, cap, zero=True):
    value = int(Decimal(str(srv.number(data, key, 2, zero))) * 100)
    srv.check(value <= cap, "Hours cannot exceed the number of hours in the month.")
    return value


def _share(amount, part, whole):
    # Integer hundredths of an hour keep half-up rounding exact, including .005 MNT edges.
    return (2 * amount * part + whole) // (2 * whole)


def _allocations(db, rows, hours, regular):
    srv.check(isinstance(rows, list) and len(rows) <= 60, "Use up to 60 allocations.")
    results, used, assigned, seen = [], 0, 0, set()
    for row in rows:
        bid = srv.uid(srv.obj(row), "budgetId")
        srv.check(bid not in seen, "Combine hours for the same course or event.")
        seen.add(bid)
        duration = _hours(row, "hours", 74400, False)
        used += duration
        srv.check(used <= hours, "Allocated hours exceed regular hours.")
        match = db.execute("SELECT data FROM budgets WHERE id=?", (bid,)).fetchone()
        budget = json.loads(match[0]) if match else None
        srv.check(budget and budget["status"] in ("approved", "closed") and
                  budget["plan"]["kind"] in ("course", "event"),
                  "Choose an approved or closed course or event.")
        # Round cumulative shares so distributing all hours allocates regular pay exactly.
        subtotal = _share(regular, used, hours)
        results.append(dict(budgetId=bid, title=budget["plan"]["title"],
                            hours=duration / 100, cost=subtotal - assigned))
        assigned = subtotal
    return results


def _identity(db, data, existing):
    if existing:
        srv.check(data.get("person") == existing["person"] and data.get("period") == existing["period"],
                  "The employee and month cannot change on an existing entry.")
        return {k: existing[k] for k in ("person", "name", "dept", "manual")}
    if not data.get("person"):
        # No account required. These private employee identities are never added to the team.
        employee = dict(person=str(uuid.uuid4()), name=srv.field(data, "name"),
                        dept=srv.field(data, "dept"), manual=True)
        import hr
        names = [(x["name"],x["dept"]) for x in hr.directory(db)]
        for row in db.execute("SELECT data FROM payroll_entries"):
            old = json.loads(row[0])
            if old["manual"]:
                names.append((old["name"], old["dept"]))
        srv.check(all((name.casefold(), dept.casefold()) !=
                      (employee["name"].casefold(), employee["dept"].casefold()) for name, dept in names),
                  "Select this worker from the list or use a distinct name.", 409)
        return employee
    pid = srv.uid(data, "person")
    account = db.execute("SELECT name,dept FROM accounts WHERE active=1 AND id=?", (pid,)).fetchone()
    if account:
        return dict(person=pid, name=account[0], dept=account[1], manual=False)
    import hr
    worker = hr.employee(db,pid)
    srv.check(worker,"Choose an active employee.",404)
    return dict(person=pid, name=worker["name"], dept=worker["dept"], manual=True)


def _link(db, data, existing, result):
    import timesheets
    key = data.get("timesheetId") or ""
    prior = (existing or {}).get("timesheetId")
    srv.check(not prior or prior==key, "Keep the approved timesheet linked.",409)
    if not key:
        return
    sheet = timesheets.get_approved(db,srv.uid(data,"timesheetId"))
    srv.check(sheet["person"]==result["person"] and sheet["period"]==result["period"],
              "This timesheet belongs to another employee or month.",409)
    srv.check((sheet["hours"],sheet["overtime"]) == (result["hours"],result["overtime"]),
              "Hours must match the approved timesheet.",409)
    result.update(timesheetId=sheet["id"],timesheetRev=sheet["rev"])


def _draft(db, body, existing):
    period, cap = _month(body)
    result = _identity(db, body, existing)
    mode = srv.field(body, "mode")
    srv.check(mode in ("monthly", "hourly"), "Choose a monthly salary or hourly pay.")
    hours = _hours(body, "hours", cap)
    overtime = _hours(body, "overtime", cap)
    scheduled = _hours(body, "scheduled", cap, False) if mode == "monthly" else 0
    srv.check(mode != "monthly" or hours <= scheduled,
              "Put extra hours under overtime, separate from regular hours.")
    srv.check(hours + overtime <= cap, "Paid hours exceed total hours in this month.")
    rate = srv.amount(body, "rate", 1)
    overtime_rate = srv.amount(body, "overtimeRate", 1 if overtime else 0)
    result.update({k: srv.amount(body, k) for k in ("bonus", "tax", "insurance", "other")})
    regular = _share(rate, hours, scheduled if scheduled else 100)
    extra = _share(overtime_rate, overtime, 100)
    gross = regular + extra + result["bonus"]
    withheld = result["tax"] + result["insurance"] + result["other"]
    srv.check(withheld <= gross, "Deductions exceed gross pay.")
    srv.check(gross <= srv.SAFE_INT, "Gross pay is too large.")
    period_total = gross
    for row in db.execute("SELECT data FROM payroll_entries WHERE period=? AND id<>?", (period, body["id"].lower())):
        other = json.loads(row[0])
        srv.check(other["person"] != result["person"], "This employee already has pay for that month.", 409)
        period_total += other["gross"]
    srv.check(period_total <= srv.SAFE_INT, "Combined monthly payroll is too large.")
    result.update(period=period, mode=mode, hours=hours / 100, scheduled=scheduled / 100,
                  overtime=overtime / 100, rate=rate, overtimeRate=overtime_rate, regular=regular,
                  overtimePay=extra, gross=gross, deductions=withheld, net=gross - withheld,
                  notes=srv.field(body, "notes", False, 2000), status="draft",
                  allocations=_allocations(db, body.get("allocations", []), hours, regular))
    _link(db, body, existing, result)
    return result


def operate(db, user, body):
    srv.check(user, "Please sign in.", 401)
    srv.require_owner(user)
    action = srv.field(body, "action")
    srv.check(action in ("payroll.save", "payroll.finalize", "payroll.delete"), "Unknown payroll action.")
    identifier = srv.uid(body)
    version = srv.amount(body, "version")
    row = db.execute("SELECT data FROM payroll_entries WHERE id=?", (identifier,)).fetchone()
    entry = json.loads(row[0]) if row else None
    srv.check(entry or (version == 0 and action == "payroll.save"), "Payroll entry not found.", 404)
    if entry:
        srv.check(entry["status"] == "draft", "This payslip is already locked.", 409)
        srv.check(version == entry["version"], "This entry has changed. Refresh and try again.", 409)
    if action == "payroll.delete":
        db.execute("DELETE FROM payroll_entries WHERE id=?", (identifier,))
    else:
        if action == "payroll.save":
            entry = _draft(db, body, entry)
        else:
            # Always lock the reviewed server-side calculation, never client-supplied totals.
            entry["status"] = "final"
        entry.update(id=identifier, version=version + 1, updatedAt=srv.now())
        if row:
            db.execute("UPDATE payroll_entries SET data=? WHERE id=?", (srv.dump(entry), identifier))
        else:
            db.execute("INSERT INTO payroll_entries VALUES (?,?,?,?)",
                       (identifier, entry["person"], entry["period"], srv.dump(entry)))
    return {"id": identifier}


def seed(db, people, budgets):
    """Sample amounts are fictional inputs, with no tax or insurance rate assumed."""
    month = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).strftime("%Y-%m")
    candidates = [b for b in budgets if b["status"] in ("approved", "closed")
                  and b["plan"]["kind"] in ("course", "event")]
    for index, person in enumerate(people[1:6]):
        bid = candidates[index % len(candidates)]["id"] if candidates else None
        entry = dict(action="payroll.save", id=str(uuid.uuid4()), version=0, period=month,
                     person=person["id"], mode="hourly" if index == 1 else "monthly",
                     rate=16000 if index == 1 else 3200000 - index * 150000,
                     scheduled=168, hours=152.5 if index == 1 else 168,
                     overtime=2 if index == 0 else 0, overtimeRate=27000 if index == 0 else 0,
                     bonus=150000 if index == 0 else 0, tax=175000, insurance=227000, other=0,
                     allocations=[dict(budgetId=bid, hours=8)] if bid and index < 2 else [])
        operate(db, people[0], entry)
        if index in (0, 2):
            operate(db, people[0], dict(action="payroll.finalize", id=entry["id"], version=1))
