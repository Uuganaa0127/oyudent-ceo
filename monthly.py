"""Monthly company and individual task lists in the CEO workspace."""
import calendar
import datetime as dt
import json
import re
import uuid

import hr
import server as srv


SCHEMA = """
CREATE TABLE IF NOT EXISTS monthly (
    id TEXT PRIMARY KEY, person TEXT NOT NULL, period TEXT NOT NULL,
    origin TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(origin, period)
);
CREATE INDEX IF NOT EXISTS monthly_person ON monthly(person, period);
CREATE TABLE IF NOT EXISTS monthly_series (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, origin TEXT NOT NULL, starts TEXT NOT NULL,
    ends TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(origin, starts)
);
"""


def _company(value):
    return " ".join(value.split())


def _roster(db):
    return {r["person"]: _company(r.get("company", "")) for r in hr.directory(db) if r["active"]}


def _now_month():
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).strftime("%Y-%m")


def _shift(period, direction):
    count = int(period[:4])*12 + int(period[5:])-1 + direction
    return f"{count//12:04d}-{count%12+1:02d}"


def _day(period, day):
    if not day:
        return ""
    last = calendar.monthrange(int(period[:4]), int(period[5:]))[1]
    return f"{period}-{min(day, last):02d}"


def _rules(db):
    rules = {}
    for row in db.execute("SELECT * FROM monthly_series ORDER BY starts"):
        rules.setdefault(row["origin"], []).append(dict(row, data=json.loads(row["data"])))
    return rules


def _rule(segments, period):
    return next((r for r in segments if r["starts"] <= period <= r["ends"]), None)


def _occurrence(rule, period):
    seed = rule["data"]
    # Superseded rules have a new sequence, so stale virtual rows cannot overwrite
    # a replacement schedule. Reads remain free of database writes.
    key = str(uuid.uuid5(uuid.UUID(rule["origin"]), str(rule["seq"]) + "/" + period))
    return dict(seed, id=key, period=period, due=_day(period, seed["day"]), rev=1,
                copied=False, done=False, completed="", paid=0, paidDate="")


def state(db, user, period=None):
    if not user:
        return {}
    roster = _roster(db)
    mine = roster.get(user["id"], "").casefold()
    rules = _rules(db)
    current = _now_month()
    tasks, upcoming, occupied = [], [], set()
    low = max("1000-01", _shift(current, -119))
    high = _shift(current, 12) if current < "9999-01" else "9999-12"

    def visible(item):
        if user["admin"]:
            return True
        if item.get("salaryAdvance"):
            return False
        if item["person"]:
            return user["id"] == item["person"]
        return not item["company"] or item["company"].casefold() == mine

    def add(item, origin, projected=False):
        if item.get("removed") or not visible(item):
            return
        if (projected and item.get("salaryAdvance") and item["person"] not in roster
                and item["period"] >= current):
            return
        if item["person"]:
            item["company"] = roster.get(item["person"], item["company"])
        segments = rules.get(origin, ())
        rule = _rule(segments, item["period"])
        item.update(repeat=bool(rule), recurring=bool(rule), seriesId=origin if rule else "",
                    repeatUntil=rule["ends"] if rule and rule["ends"] != "9999-12" else "",
                    repeats=bool(_rule(segments, _shift(item["period"], 1))))
        if user["admin"]:
            item.setdefault("cost", 0)
            item.setdefault("paid", 0)
            item.setdefault("paidDate", "")
            item["balance"] = item["remaining"] = item["cost"] - item["paid"]
        else:
            for key in ("cost", "paid", "paidDate", "balance", "remaining", "seriesId", "repeatUntil"):
                item.pop(key, None)
        # Future projections belong in the calendar, not the current work queue.
        if projected and not period and item["period"] > current:
            upcoming.append(item)
        else:
            tasks.append(item)

    # Include overrides from other scopes in the occupied set. Reassignment must
    # never cause the original assignee to see a second, virtual occurrence.
    for row in db.execute("""SELECT origin,period,data FROM monthly
                             WHERE ?='' OR period=? ORDER BY period DESC,rowid DESC""",
                          (period or "", period or "")):
        occupied.add((row["origin"], row["period"]))
        add(json.loads(row["data"]), row["origin"])
    active = set()
    for origin, segments in rules.items():
        for rule in segments:
            if not visible(rule["data"]):
                continue
            if rule["ends"] >= current:
                active.add(origin)
            start = period or max(low, rule["starts"])
            end = min(rule["ends"], period or high)
            if start < rule["starts"]:
                continue
            while start <= end:
                if (origin,start) not in occupied:
                    add(_occurrence(rule,start), origin, True)
                if start == end:
                    break
                start = _shift(start,1)
    tasks.sort(key=lambda x:x["period"], reverse=True)
    return {"items": tasks, "upcoming": upcoming, "activeSeries": len(active),
            "current": current, "from": low, "through": high}


def _period(body):
    value = srv.field(body, "period", limit=7)
    srv.check(re.fullmatch(r"[1-9][0-9]{3}-(0[1-9]|1[0-2])", value), "Choose a valid month.")
    return value


def _read(db, user, body):
    key = srv.uid(srv.obj(body))
    row = db.execute("SELECT data,origin FROM monthly WHERE id=?", (key,)).fetchone()
    if row:
        item, origin = json.loads(row["data"]), row["origin"]
    else:
        period = _period(body) if body.get("period") else None
        # Explicit period supports browsing future months. Older callers only
        # address items from the initial state.
        available = state(db, dict(user, admin=True), period)
        item = next((r for r in available["items"] + available["upcoming"] if r["id"] == key), None)
        srv.check(item, "Task not found.", 404)
        origin = item["seriesId"]
        for k in ("seriesId","repeat","recurring","repeatUntil","repeats","remaining","balance"):
            item.pop(k, None)
    srv.check(not item.get("removed") and (user["admin"] or
              (item["person"] == user["id"] and not item.get("salaryAdvance"))),
              "Task not found.", 404)
    if "period" in body:
        srv.check(item["period"] == _period(body), "Edit this task in its original month.")
    srv.check(item["rev"] == srv.amount(body, "rev", 1), "Task changed. Refresh before editing.", 409)
    return item, origin


def _persist(db, item, origin):
    item.update(rev=item["rev"]+1, updated=srv.now())
    db.execute("""INSERT INTO monthly VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE
                  SET person=excluded.person, data=excluded.data""",
               (item["id"], item["person"], item["period"], origin, srv.dump(item)))


def _series(db, item, origin, body, old_due):
    action = srv.field(body, "repeatAction", False) or "keep"
    repeat = body.get("repeat", False)
    srv.check(type(repeat) is bool and action in ("keep","future","stop"), "Choose a repeat option.")
    if not repeat and action == "keep":
        return
    period = item["period"]
    segments = _rules(db).get(origin, ())
    old = _rule(segments, period)
    srv.check(action != "stop" or old, "This task is not recurring.", 409)
    srv.check(not repeat or not old, "This task already repeats.", 409)
    srv.check(repeat or old, "This task does not repeat.", 409)
    if action != "stop":
        end = _period({"period":body["repeatUntil"]}) if body.get("repeatUntil") else "9999-12"
        srv.check(period < end, "Choose a final month after this month.")
    # End or replace only the unmaterialized schedule. Previously paid, checked
    # or individually edited future rows are independent and stay intact.
    cutoff = _shift(period,-1) if action != "stop" else period
    db.execute("DELETE FROM monthly_series WHERE origin=? AND starts>?", (origin,cutoff))
    db.execute("UPDATE monthly_series SET ends=? WHERE origin=? AND ends>?", (cutoff,origin,cutoff))
    if action == "stop":
        return
    day = int(item["due"][-2:]) if item["due"] else 0
    if old and old_due == item["due"] == _day(period, old["data"]["day"]):
        day = old["data"]["day"]
    seed = {key:item[key] for key in ("title","company","person","priority","note","cost","created","updated")}
    if item.get("salaryAdvance"):
        seed["salaryAdvance"] = True
    seed["day"] = day
    db.execute("INSERT INTO monthly_series(origin,starts,ends,data) VALUES(?,?,?,?)",
               (origin,period,end,srv.dump(seed)))


def _money(item, body):
    cost = srv.amount({"cost":body.get("cost", item.get("cost", 0))},"cost")
    paid = srv.amount({"paid":body.get("paid", item.get("paid", 0))},"paid",0,cost)
    when = srv.field({"date":body.get("paidDate",item.get("paidDate",""))}, "date", False, 10)
    if paid and not when:
        when = str(dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date())
    item.update(cost=cost, paid=paid, paidDate=srv.date_field({"date":when}) if paid else "")


def _check_advance_periods(db, person, origin, start, end):
    # Check dates as intervals, even for schedules outside the visible calendar.
    message = "This employee already has a salary advance in that period. Edit the existing schedule."
    for row in db.execute("""SELECT data FROM monthly_series WHERE origin<>?
                             AND starts<=? AND ends>=?""", (origin, end, start)):
        seed = json.loads(row[0])
        srv.check(not (seed.get("salaryAdvance") and seed["person"] == person), message, 409)
    # Overrides can outlive a shortened or stopped series.
    for row in db.execute("""SELECT data FROM monthly WHERE person=? AND origin<>?
                             AND period BETWEEN ? AND ?""", (person, origin, start, end)):
        task = json.loads(row[0])
        srv.check(not task.get("salaryAdvance") or task.get("removed"), message, 409)


def _advance_schedule(db, item, body, person, due, origin):
    srv.check(person and due and item["cost"] > 0,
              "Select an employee, a due date and a positive fixed amount.")
    srv.check(person == item.get("person", person), "The advance belongs to a different employee.")
    start = item["period"]
    end = start
    if body.get("repeat") or body.get("repeatAction") == "future":
        end = _period({"period":body["repeatUntil"]}) if body.get("repeatUntil") else "9999-12"
    _check_advance_periods(db, person, origin, start, end)
    if not origin:
        slip = db.execute("SELECT data FROM payroll_entries WHERE person=? AND period=?",
                          (person, start)).fetchone()
        srv.check(not slip or json.loads(slip[0])["status"] != "final",
                  "This payslip is locked. Start the schedule in another month.", 409)
    item["salaryAdvance"] = True


def _payment_status(item):
    item["done"] = item["paid"] == item["cost"]
    item["completed"] = (item.get("completed") or srv.now()) if item["done"] else ""


def _insert(db, item, origin=None):
    now = srv.now()
    item.update(id=str(uuid.uuid4()), rev=1, created=now, updated=now, done=False, completed="",
                copied=bool(origin))
    db.execute("INSERT INTO monthly VALUES (?,?,?,?,?)",
               (item["id"], item["person"], item["period"], origin or item["id"], srv.dump(item)))


def _copy(db, user, body):
    period = _period(body)
    srv.check(period != "9999-12", "Choose an earlier month.")
    target = _shift(period, 1)
    selected = body.get("items")
    srv.check(isinstance(selected, list) and selected, "Choose unfinished tasks.")
    roster = _roster(db)
    rules = _rules(db)
    copied = 0
    for ref in selected:
        item, origin = _read(db, user, {**srv.obj(ref), "period": period})
        srv.check(item["period"] == period and not item["done"], "Choose unfinished tasks from one month.")
        if origin in rules and (_rule(rules[origin],period) or _rule(rules[origin],target)):
            continue
        if item.get("paid") or item.get("salaryAdvance"):
            continue
        if item["person"]:
            if item["person"] not in roster:
                continue
            item["company"] = roster[item["person"]]
        # A second click must not duplicate or overwrite an edited destination task.
        if db.execute("SELECT 1 FROM monthly WHERE origin=? AND period=?", (origin, target)).fetchone():
            continue
        item.update(period=target, paid=0, paidDate="")
        if item["due"]:
            item["due"] = _day(target, int(item["due"][-2:]))
        _insert(db, item, origin)
        copied += 1
    return dict(period=target, copied=copied, skipped=len(selected)-copied)


def operate(db, user, body):
    srv.check(user, "Please sign in.", 401)
    action = srv.field(body, "action")
    if action == "monthly.period":
        return state(db, user, _period(body))
    if action != "monthly.toggle":
        srv.require_owner(user)
    if action == "monthly.copy":
        return _copy(db, user, body)
    srv.check(action in ("monthly.save", "monthly.remove", "monthly.toggle", "monthly.pay"), "Unknown monthly task action.")
    new = action == "monthly.save" and "id" not in body
    if new:
        srv.amount(body, "rev", 0, 0)
        item = {"period": _period(body)}
        origin = ""
    else:
        item, origin = _read(db, user, body)
    advance = item.get("salaryAdvance", False)
    if action == "monthly.save":
        kind = body.get("salaryAdvance", advance)
        srv.check(type(kind) is bool and (new or kind == advance), "The task type cannot change.")
        advance = kind
        if advance:
            srv.check(body.get("paid", item.get("paid", 0)) == item.get("paid", 0) and
                      body.get("paidDate", item.get("paidDate", "")) == item.get("paidDate", ""),
                      "Record salary payments separately in Monthly to-do.", 409)
            if new:
                body = {"due":item["period"]+"-15", "repeat":True, "priority":"high",
                        "title":"Salary advance", **body}
    if action == "monthly.remove":
        srv.check(not item.get("paid"), "Clear the payment before removing this task.", 409)
        if _rule(_rules(db).get(origin, ()), item["period"]):
            # Keep the occupied month so its template does not immediately recreate it.
            item["removed"] = True
            _persist(db, item, origin)
        else:
            db.execute("DELETE FROM monthly WHERE id=?", (item["id"],))
        return {"id": item["id"]}
    if action == "monthly.toggle":
        srv.check(not advance, "Record the actual salary payment to complete this task.")
        done = body.get("done")
        srv.check(type(done) is bool, "Choose completed or open.")
        srv.check(item["done"] != done, "Task already has that status.", 409)
        item.update(done=done, completed=srv.now() if done else "")
    elif action == "monthly.pay":
        paid = srv.amount(body, "paid", 0, item.get("cost", 0))
        _money(item, {"paid": paid, "paidDate": body.get("paidDate", "")})
        if advance and paid:
            today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date().isoformat()
            srv.check(item["paidDate"] <= today, "Use the actual payment date, no later than today.")
    else:
        srv.check(item["period"] == _period(body), "Edit this task in its original month.")
        person = srv.field(body, "person", False)
        if person:
            person = srv.uid(body, "person")
            roster = _roster(db)
            srv.check(person in roster or (item.get("person") == person and body.get("repeatAction") == "stop"),
                      "Select an active employee.", 404)
            company = roster.get(person, item.get("company", ""))
        else:
            company = _company(srv.field(body, "company", False, 120))
        due = srv.field(body, "due", False, 10)
        if due:
            srv.check(srv.date_field(dict(date=due))[:7] == item["period"], "Choose a date in this month.")
        priority = srv.field(body, "priority")
        srv.check(priority in ("normal", "high"), "Select a priority.")
        old_due = item.get("due")
        _money(item, body)
        if advance:
            _advance_schedule(db, item, body, person, due, origin)
        item.update(person=person, company=company, title=srv.field(body, "title", limit=160),
                    note=srv.field(body, "note", False, 1200), priority=priority, due=due)
    if advance:
        _payment_status(item)
    if new:
        _insert(db, item)
        origin = item["id"]
    else:
        _persist(db, item, origin)
    if action == "monthly.save":
        _series(db, item, origin, body, old_due)
    elif advance and action == "monthly.pay":
        import payroll
        payroll.update_advance(db, item)
    return {"id": item["id"], "rev": item["rev"]}


def seed(db, people, budgets):
    """Only the temporary demo uses these fictional tasks."""
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    last = calendar.monthrange(today.year, today.month)[1]
    for person, company, title, due, urgent, done in (
        (0, "Oyudent LLC", "Review the training calendar", last, True, False),
        (0, "Centech LLC", "Finalize the equipment service schedule", last, False, False),
        (0, "", "Share this month’s targets with all teams", 1, False, True),
        (1, "", "Confirm instructor travel and equipment", today.day, True, False),
        (1, "", "Send course materials to participants", last, False, False),
        (2, "", "Follow up with partner clinics", max(1, today.day-1), False, False),
        (3, "", "Prepare the campaign report", 1, False, True),
        (4, "", "Review open service tickets", today.day, False, False),
        (5, "", "Count training kits in stock", last, False, False),
    ):
        if person >= len(people):
            continue
        result = operate(db, people[0], dict(action="monthly.save", rev=0, title=title, company=company,
                         priority="high" if urgent else "normal", person=people[person]["id"] if person else "",
                         period=str(today)[:7], due=str(today.replace(day=due))))
        if done:
            operate(db, people[0], dict(action="monthly.toggle", done=True, **result))
    # A partial payment illustrates why paid and completed stay independent.
    operate(db, people[0], dict(action="monthly.save", rev=0, person="", company="Oyudent LLC",
                               title="Training room rental", priority="normal", period=str(today)[:7],
                               due=str(today.replace(day=last)), repeat=True, cost=750000, paid=300000,
                               paidDate=str(today)))

    prior = today.replace(day=1) - dt.timedelta(days=1)
    for owner, company, title, amount, done in (
        (0, "Oyudent LLC", "Training room rental", 720000, True),
        (0, "Centech LLC", "Service vehicle expenses", 135000, True),
        (1, "", "Confirm the course venue", 0, True),
        (2, "", "Review clinic equipment orders", 0, True),
        (3, "", "Collect campaign feedback", 0, False),
        (4, "", "Schedule equipment checks", 0, True),
        (5, "", "Reconcile inventory", 0, True),
    ):
        if owner >= len(people):
            continue
        result = operate(db, people[0], dict(action="monthly.save", rev=0, title=title, company=company,
                         person=people[owner]["id"] if owner else "", priority="normal",
                         period=str(prior)[:7], due=str(prior), cost=amount, paid=amount, paidDate=str(prior)))
        if done:
            operate(db, people[0], dict(action="monthly.toggle", done=True, **result))
