"""Manager and CEO staff planning. Scheduled hours are distinct from actual worked hours."""
import datetime as dt
import json
import re
import uuid

import hr
import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS staffwork (id TEXT PRIMARY KEY, data TEXT NOT NULL);
"""
TYPES = ("shift", "training", "certificate", "checkin", "onboarding")
STATUSES = ("planned", "done", "cancelled")


def state(db, user):
    if not user or not user.get("admin"):
        return {}
    return {"items": [json.loads(row[0]) for row in db.execute("SELECT data FROM staffwork ORDER BY rowid DESC")]}


def _time(body, field):
    value = srv.field(body, field, limit=5)
    srv.check(re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", value), "Enter shift times as HH:MM.")
    return value, int(value[:2]) * 60 + int(value[3:])


def validate(db, body):
    """Normalize only transferable fields. Never trust client-calculated hours or employee details."""
    person = srv.uid(srv.obj(body), "person")
    srv.check(hr.employee(db, person), "Select an active employee.", 404)
    kind = srv.field(body, "type")
    status = srv.field(body, "status")
    srv.check(kind in TYPES and status in STATUSES, "Check the planner category and status.")
    item = dict(person=person, type=kind, status=status, date=srv.date_field(body),
                title=srv.field(body, "title", limit=140), note=srv.field(body, "note", False, 1600))
    if kind == "shift":
        start, begin = _time(body, "start")
        end, finish = _time(body, "end")
        minutes = srv.amount(body, "breakMinutes", 0, 1439) if "breakMinutes" in body else 0
        srv.check(finish > begin, "End must be later than start. Use one day per shift.")
        srv.check(minutes < finish - begin, "Break must be shorter than the shift.")
        item.update(start=start, end=end, breakMinutes=minutes, hours=round((finish-begin-minutes)/60, 2))
    return item


def save(db, user, body):
    srv.check(user, "Please sign in.", 401)
    srv.require_owner(user)
    key = srv.uid(srv.obj(body))
    rev = srv.amount(body, "rev")
    previous = db.execute("SELECT data FROM staffwork WHERE id=?", (key,)).fetchone()
    old = json.loads(previous[0]) if previous else None
    srv.check(rev == (old["rev"] if old else 0), "Planner changed. Refresh before editing.", 409)
    item = validate(db, body)
    if old:
        srv.check(old["person"] == item["person"] and old["type"] == item["type"],
                  "Cancel this item and add a new one to change its employee or type.", 409)
    if item["type"] == "shift" and item["status"] != "cancelled":
        for row in db.execute("SELECT data FROM staffwork WHERE id<>?", (key,)):
            other = json.loads(row[0])
            if (other["type"] == "shift" and other["status"] != "cancelled" and
                    item["person"] == other["person"] and item["date"] == other["date"]):
                srv.check(item["end"] <= other["start"] or other["end"] <= item["start"],
                          "This employee already has an overlapping shift.", 409)
    item.update(id=key, rev=rev+1, updated=srv.now())
    db.execute("""INSERT INTO staffwork VALUES(?,?) ON CONFLICT(id)
                  DO UPDATE SET data=excluded.data""", (key, srv.dump(item)))
    return {"id": key}


def operate(db, user, body):
    srv.check(body.get("action") == "staffwork.save", "Unknown staff planner action.")
    return save(db, user, body)


def seed(db, people, budgets):
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    for index, (kind, title, offset) in enumerate([
        ("shift", "Lab equipment orientation", 0),
        ("certificate", "Product training certificate", 12),
        ("checkin", "Review clinic partnership goals", 2),
        ("training", "Intraoral scanner workshop", 5),
        ("onboarding", "Complete inventory orientation", -1)
    ], 1):
        save(db, people[0], dict(id=str(uuid.uuid4()), rev=0, person=people[index]["id"],
                                type=kind, title=title, date=(today + dt.timedelta(days=offset)).isoformat(),
                                status="planned", start="09:00", end="18:00", breakMinutes=60))
