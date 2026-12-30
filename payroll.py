"""Owner-only payroll register. Estimates are reviewed before locking. No transfers."""
import calendar
import datetime as dt
from decimal import Decimal
import json
import re
import uuid

import payroll_schedule
import server as srv

ALLOWANCES = ("meals", "delivery", "cleaning", "training")

SCHEMA = """
CREATE TABLE IF NOT EXISTS payroll_entries (
    id TEXT PRIMARY KEY, person TEXT NOT NULL, period TEXT NOT NULL,
    data TEXT NOT NULL, UNIQUE(period,person)
);
"""
SCHEMA += payroll_schedule.SCHEMA


def _set_split(entry):
    """Allocate the outstanding net. Neither part is a deduction or a payment record."""
    planned = entry.get("secondPayment", 0)
    due = min(planned, entry["net"])
    entry.update(secondPayment=planned, secondDue=due, separateDue=entry["net"] - due)


def state(db, user):
    if not user or not user["admin"]:
        return {}
    rows = db.execute("SELECT data FROM payroll_entries ORDER BY period DESC, rowid DESC")
    entries = [json.loads(r[0]) for r in rows]
    # Present older payslips as unsplit without changing the saved record.
    for entry in entries:
        _set_split(entry)
    return {"entries": entries, "payRules": 1, "paySplit": 1,
            "schedules": payroll_schedule.state(db)}


def _month(data):
    period = srv.field(data, "period")
    srv.check(re.fullmatch(r"[1-9][0-9]{3}-(0[1-9]|1[0-2])", period),
              "Use YYYY-MM for the payroll month.")
    days = calendar.monthrange(int(period[:4]), int(period[-2:]))[1]
    return period, days * 24 * 100


def _hours(data, key, cap, zero=True):
    value = int(Decimal(str(srv.number(data, key, 2, zero))) * 100)
    srv.check(value <= cap, "Hours per day cannot exceed 24." if key == "hoursPerDay"
              else "Hours cannot exceed the number of hours in the month.")
    return value


def _regular_hours(body, mode, cap, result):
    """Keep schedule and paid time in hundredths until proration is complete."""
    if "hoursPerDay" not in body:
        srv.check("paidDays" not in body, "Enter hours per day to calculate pay from days.")
        scheduled = _hours(body, "scheduled", cap, False) if mode == "monthly" else 0
        return _hours(body, "hours", cap), scheduled

    days = result["workdays"]
    srv.check(mode == "monthly" and days > 0, "Choose monthly salary and enter scheduled workdays.")
    daily = _hours(body, "hoursPerDay", 2400, False)
    result["hoursPerDay"] = daily / 100
    scheduled = days * daily
    if "paidDays" in body:
        srv.check(not body.get("timesheetId"), "Paid hours come from the approved timesheet.", 409)
        result["paidDays"] = srv.amount(body, "paidDays", 0, days)
        return result["paidDays"] * daily, scheduled
    return _hours(body, "hours", cap), scheduled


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
    result.update(timesheetId=sheet["id"], timesheetRev=sheet["rev"], workedDays=sheet["days"],
                  otherBranchDays=sheet.get("otherBranchDays", 0))
    return sheet


def _meals(body, existing, profile, result, approved, max_days):
    # Scheduled workdays and distinct days actually worked are separate values.
    source = existing or profile
    fallback = "daily" if not existing and "mealRate" in profile else "manual"
    mode = body.get("mealMode", source.get("mealMode", fallback))
    srv.check(mode in ("manual", "daily"), "Choose a daily or monthly meal allowance.")
    result["mealMode"] = mode
    if mode == "manual":
        result["meals"] = srv.amount({"meals": body.get("meals", (existing or {}).get("meals", 0))}, "meals")
        return
    rate = srv.amount({"mealRate": body.get("mealRate", source.get("mealRate", 10000))}, "mealRate")
    if approved:
        count = approved.get("mealDays", approved["days"])
    elif "paidDays" in result:
        count = result["paidDays"]
    else:
        count = body.get("mealDays", (existing or {}).get("mealDays"))
    days = srv.amount({"mealDays": count}, "mealDays", 0, max_days)
    srv.check(days * rate <= srv.SAFE_INT, "Meal allowance is too large.")
    result.update(mealDays=days, mealRate=rate, meals=days * rate)


def _withhold(body, existing, profile, result):
    # Standard monthly resident estimate. Preserve manual legacy drafts even
    # when the employee's settings change. Never use an advance as a tax credit.
    source = existing or profile
    default = "manual"
    if not existing and "taxEnabled" in profile:
        default = "auto" if profile["taxEnabled"] else "none"
    mode = body.get("taxMode", source.get("taxMode", default))
    srv.check(mode in ("auto", "none", "manual"), "Choose the withholding method.")
    result["taxMode"] = mode
    if mode == "manual":
        result.update(tax=srv.amount(body, "tax"), insurance=srv.amount(body, "insurance"))
    elif mode == "none":
        result.update(tax=0, insurance=0)
    else:
        year = int(result["period"][:4])
        srv.check(year in (2026, 2027), "Use verified manual deductions outside 2026 and 2027.")
        override = srv.amount({"taxBase": body.get("taxBase", source.get("taxBase", 0))}, "taxBase")
        base = override or result["gross"]
        # Employee contributions have a ceiling. Employer liability is separate.
        rates = (1250, 1350, 1450) if year == 2026 else (1240, 1330, 1430)
        employer_rate = body.get("employerRateBps", (existing or {}).get("employerRateBps", rates[0]))
        srv.check(type(employer_rate) is int and employer_rate in rates, "Check the employer contribution tier.")
        capped = min(base, 7920000 if year == 2026 else 10000000)
        insurance = _share(capped, 1150, 10000)
        taxable = base - insurance
        # Monthly equivalents of the annual bands and credit, rounded once to MNT.
        floor = 0 if year == 2026 else 792000
        weighted = (max(0, min(taxable, 10000000) - floor) * 10
                    + max(0, min(taxable, 15000000) - 10000000) * 15
                    + max(0, taxable - 15000000) * 20)
        before = (weighted + 50) // 100
        allowance = 0
        if year == 2026 and taxable <= 3000000:
            allowance = 20000 - max(0, (taxable - 1) // 500000) * 2000
        credit = min(before, allowance)
        result.update(taxBase=override, assessmentBase=base, insuranceBase=capped,
                      insurance=insurance, taxableIncome=taxable, taxBeforeCredit=before,
                      taxCredit=credit, tax=before-credit, employerRateBps=employer_rate,
                      employerInsurance=_share(base, employer_rate, 10000))
    result["employeeWithheld"] = result["tax"] + result["insurance"]


def _task_advance(db, person, period):
    # A projected recurrence is always unpaid. Only saved payment records count.
    rows = db.execute("SELECT data FROM monthly WHERE person=? AND period=?", (person, period))
    return sum(task.get("paid", 0) for task in (json.loads(row[0]) for row in rows)
               if task.get("salaryAdvance") and not task.get("removed"))


def _set_net(entry):
    withheld = entry["tax"] + entry["insurance"] + entry["other"] + entry["advance"]
    if withheld > entry["gross"]:
        raise srv.Problem(f"Deductions exceed gross pay by ₮{withheld - entry['gross']:,}. "
                          "Check hours, tax salary and the advance paid.")
    entry.update(deductions=withheld, net=entry["gross"] - withheld)
    _set_split(entry)


def update_advance(db, task):
    """Recalculate an existing draft inside the payment's write transaction."""
    row = db.execute("SELECT data FROM payroll_entries WHERE person=? AND period=?",
                     (task["person"], task["period"])).fetchone()
    if not row:
        return
    entry = json.loads(row[0])
    srv.check(entry["status"] == "draft", "This payslip is already locked.", 409)
    srv.check(entry.get("advance", 0) == entry.get("taskAdvance", 0),
              "This draft has a manual advance. Check it and clear that field in Payroll before recording the same payment here.", 409)
    paid = _task_advance(db, task["person"], task["period"])
    entry.update(advance=paid, taskAdvance=paid, version=entry["version"] + 1, updatedAt=srv.now())
    _set_net(entry)
    db.execute("UPDATE payroll_entries SET data=? WHERE id=?", (srv.dump(entry), entry["id"]))


def _period_gross(db, period, exclude=""):
    rows = db.execute("SELECT data FROM payroll_entries WHERE period=? AND id<>?", (period, exclude))
    return sum(json.loads(row[0])["gross"] for row in rows)


def _draft(db, body, existing, *, period_gross=None):
    period, cap = _month(body)
    result = _identity(db, body, existing)
    source = db.execute("SELECT data FROM employee WHERE id=?", (result["person"],)).fetchone()
    profile = json.loads(source[0]) if source else {}
    if srv.is_personal(db):
        srv.check(not db.execute("SELECT 1 FROM accounts WHERE id=? AND admin=1",(result["person"],)).fetchone(),
                  "Add the employee before calculating pay.")
    for key in ("company","code"):
        result[key] = (existing or {}).get(key) or profile.get(key, "")
    days = body.get("workdays", (existing or {}).get("workdays",0))
    result["workdays"] = srv.amount({"days":days},"days",0,cap//2400)
    for key in ("delivery", "cleaning", "training", "advance"):
        result[key] = srv.amount({key: body.get(key, (existing or {}).get(key,0))},key)
    # A draft keeps its reviewed plan, including zero, across profile changes.
    default = (existing or profile).get("secondPayment", 0)
    result["secondPayment"] = srv.amount({"secondPayment": body.get("secondPayment", default)}, "secondPayment")
    paid = _task_advance(db, result["person"], period)
    if "taskAdvance" in body:
        srv.check(srv.amount(body, "taskAdvance") == paid,
                  "The recorded salary advance changed. Refresh and check the amount.", 409)
    result["taskAdvance"] = paid
    if paid:
        result["advance"] = paid
    mode = srv.field(body, "mode")
    srv.check(mode in ("monthly", "hourly"), "Choose a monthly salary or hourly pay.")
    hours, scheduled = _regular_hours(body, mode, cap, result)
    overtime = _hours(body, "overtime", cap)
    srv.check(hours + overtime <= cap, "Paid hours exceed total hours in this month.")
    rate = srv.amount(body, "rate")
    overtime_rate = srv.amount(body, "overtimeRate", 1 if overtime else 0)
    result.update({k: srv.amount(body, k) for k in ("bonus", "other")})
    regular = _share(rate, hours, scheduled if scheduled else 100)
    extra = _share(overtime_rate, overtime, 100)
    result.update(period=period, mode=mode, hours=hours / 100, scheduled=scheduled / 100,
                  overtime=overtime / 100, rate=rate, overtimeRate=overtime_rate, regular=regular,
                  overtimePay=extra)
    approved = _link(db, body, existing, result)
    if not approved and "paidDays" in result:
        local = result["paidDays"]
        branches = body.get("otherBranchDays", (existing or {}).get("otherBranchDays", 0))
        count = srv.amount({"otherBranchDays": branches}, "otherBranchDays", 0, cap//2400-local)
        result.update(otherBranchDays=count, workedDays=local+count)
    elif not approved and "otherBranchDays" in body:
        srv.check(srv.amount(body, "otherBranchDays") == 0, "Enter paid days or use an approved timesheet.")
    elsewhere = bool(result.get("otherBranchDays") and result["otherBranchDays"] == result["workedDays"])
    srv.check(rate or elsewhere, "Enter a positive salary or hourly rate.")
    # An approved sheet backed by a scheduled day count pays all regular
    # hours at straight time. Explicit overtime has already been split out.
    srv.check(mode != "monthly" or hours <= scheduled or (approved and "hoursPerDay" in result),
              "Put extra hours under overtime, separate from regular hours.")
    _meals(body, existing, profile, result, approved, cap//2400)
    gross = regular + extra + result["bonus"] + sum(result[k] for k in ALLOWANCES)
    result["gross"] = gross
    srv.check(gross <= srv.SAFE_INT, "Gross pay is too large.")
    # Time paid entirely by another branch counts toward attendance only.
    # Never generate a fixed tax liability against zero earnings here.
    if elsewhere:
        srv.check(gross == 0, "All worked days were paid elsewhere. Remove local pay and allowances.")
        result.update(taxMode="none", tax=0, insurance=0, employeeWithheld=0)
    else:
        _withhold(body, existing, profile, result)
    _set_net(result)
    identifier = body["id"].lower()
    srv.check(not db.execute("SELECT 1 FROM payroll_entries WHERE period=? AND person=? AND id<>?",
                             (period, result["person"], identifier)).fetchone(),
              "This employee already has pay for that month.", 409)
    # An attendance batch accumulates the server-side total once for the month.
    if period_gross is None:
        period_gross = _period_gross(db, period, identifier)
    srv.check(period_gross + gross <= srv.SAFE_INT, "Combined monthly payroll is too large.")
    result.update(notes=srv.field(body, "notes", False, 2000), status="draft",
                  allocations=_allocations(db, body.get("allocations", []), hours, regular))
    return result


def operate(db, user, body, *, period_gross=None):
    srv.check(user, "Please sign in.", 401)
    srv.require_owner(user)
    action = srv.field(body, "action")
    if action == "payroll.schedule":
        return payroll_schedule.save(db, body)
    if action in ("payroll.attendancePreview", "payroll.attendanceSave"):
        import attendance_pay
        return attendance_pay.operate(db, user, body)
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
            entry = _draft(db, body, entry, period_gross=period_gross)
        else:
            # Always lock the reviewed server-side calculation, never client-supplied totals.
            srv.check(entry.get("taskAdvance", 0) == _task_advance(db, entry["person"], entry["period"]),
                      "The advance changed. Recalculate this payslip before locking.", 409)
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
    day = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    month = str(day)[:7]
    previous = str(day.replace(day=1) - dt.timedelta(days=1))[:7]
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

        # Prior demo payroll is locked and carries no current-course allocations.
        prior = dict(entry, id=str(uuid.uuid4()), period=previous, allocations=[], overtime=0,
                     bonus=80000 if index in (0, 3) else 0, hours=148 if index == 1 else 168)
        operate(db, people[0], prior)
        operate(db, people[0], dict(action="payroll.finalize", id=prior["id"], version=1))
