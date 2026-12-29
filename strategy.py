"""Shared direction, company goals, team profiles and private weekly forecasts."""
import datetime as dt
from decimal import Decimal, ROUND_HALF_UP
import json
import uuid

import server as srv


SCHEMA = """
CREATE TABLE IF NOT EXISTS strategy_vision (
    id INTEGER PRIMARY KEY CHECK (id=1), vision TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS strategy_profiles (
    id TEXT PRIMARY KEY REFERENCES accounts(id), data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS strategy_goals (
    id TEXT PRIMARY KEY, data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS strategy_priorities (
    id TEXT PRIMARY KEY, data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS strategy_checkins (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id),
    week TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(owner,week)
);
CREATE INDEX IF NOT EXISTS checkins_week ON strategy_checkins(week);
"""


def _today():
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()


def _week():
    today = _today()
    return (today - dt.timedelta(days=today.weekday())).isoformat()


def _roster(db):
    accounts = list(db.execute("SELECT id,admin FROM accounts WHERE active=1"))
    ceo = next((p["id"] for p in accounts if p["admin"]), "")
    profiles = {row["id"]: json.loads(row["data"]) for row in db.execute(
        "SELECT id,data FROM strategy_profiles")}
    roster = {}
    for person in accounts:
        key = person["id"]
        roster[key] = profiles.get(key, dict(id=key, title="CEO" if person["admin"] else "",
                                             manager="", location="", skills="", focus="", bio="", rev=0))
    for profile in roster.values():
        if profile["manager"] not in roster:
            profile["manager"] = ceo if profile["id"] != ceo else ""
    return roster, ceo


def _progress(goal):
    values = (Decimal(str(goal[k])) for k in ("baseline", "current", "target"))
    start, value, target = values
    ratio = (value - start) * 100 / (target - start)
    if ratio >= 100:
        return 100
    return int(max(0, min(99, ratio.to_integral_value(rounding=ROUND_HALF_UP))))


def state(db, user):
    vision = db.execute("SELECT vision,updated FROM strategy_vision").fetchone()
    profiles, _ = _roster(db)
    visible = set()
    if not user["admin"]:
        visible = {r[0] for r in db.execute("SELECT id FROM budgets WHERE dept=?", (user["dept"],))}
    goals = []
    for row in db.execute("SELECT data FROM strategy_goals ORDER BY rowid DESC"):
        goal = json.loads(row["data"])
        if not user["admin"]:
            goal["budgets"] = [b for b in goal["budgets"] if b in visible]
        goal["progress"] = _progress(goal)
        goals.append(goal)
    priorities = [json.loads(row[0]) for row in db.execute(
        "SELECT data FROM strategy_priorities ORDER BY rowid DESC")]
    entries = db.execute("""SELECT data FROM strategy_checkins
                          WHERE ? OR owner=? ORDER BY week DESC, rowid DESC""",
                         (user["admin"], user["id"]))
    return dict(vision=vision["vision"] if vision else "", updated=vision["updated"] if vision else "",
                week=_week(), profiles=list(profiles.values()), goals=goals,
                priorities=priorities, checkins=[json.loads(row[0]) for row in entries])


def _get(db, table, key):
    row = db.execute("SELECT data FROM " + table + " WHERE id=?", (key,)).fetchone()
    srv.check(row, "Record not found.", 404)
    return json.loads(row[0])


def _metric(body, key):
    value = body.get(key)
    srv.check(type(value) in (float, int) and -srv.SAFE_INT <= value <= srv.SAFE_INT,
              "Enter a valid number for " + key + ".")
    srv.check(Decimal(str(value)).normalize().as_tuple().exponent >= -4,
              "Use up to four decimal places for " + key + ".")
    return value


def _write(db, table, body, record):
    old = db.execute("SELECT data FROM " + table + " WHERE id=?", (record["id"],)).fetchone()
    rev = json.loads(old[0])["rev"] if old else 0
    srv.check(body.get("rev", 0) == rev, "This record has changed. Refresh and try again.", 409)
    record.update(rev=rev + 1, updated=srv.now())
    db.execute("INSERT INTO " + table + "(id,data) VALUES(?,?) "
               "ON CONFLICT(id) DO UPDATE SET data=excluded.data", (record["id"], srv.dump(record)))
    return {"id": record["id"]}


def _save_profile(db, user, body):
    roster, ceo = _roster(db)
    key = srv.uid(body)
    srv.check(key in roster, "Choose an active person.")
    srv.check(key == user["id"] or user["admin"], "You can only edit your own profile.", 403)
    current = roster[key]
    manager = body.get("manager", current["manager"])
    srv.check(user["admin"] or manager == current["manager"], "Only the CEO can change managers.", 403)
    srv.check(isinstance(manager, str) and
              ((key == ceo and not manager) or (key != ceo and manager in roster)),
              "Choose an active manager. The CEO leads the organization.")
    seen = {key}
    ancestor = manager
    while ancestor:
        srv.check(ancestor not in seen, "This manager would create a reporting loop.")
        seen.add(ancestor)
        ancestor = roster[ancestor]["manager"]
    fields = {k: srv.field(body, k, False, limit) for k, limit in
              (("title", 120), ("location", 120), ("skills", 500), ("bio", 1000), ("focus", 500))}
    return _write(db, "strategy_profiles", body, dict(id=key, manager=manager, **fields))


def _goal(db, user, body):
    srv.require_owner(user)
    key = srv.uid(body) if body.get("id") else str(uuid.uuid4())
    if body.get("id"):
        _get(db, "strategy_goals", key)
    owner = srv.uid(body, "owner")
    srv.check(owner in _roster(db)[0], "Choose an active owner.")
    values = {k: _metric(body, k) for k in ("baseline", "target", "current")}
    srv.check(values["target"] != values["baseline"], "The target must differ from the starting value.")
    ids = body.get("budgets", [])
    srv.check(isinstance(ids, list), "Choose linked budgets.")
    budget_ids = list(dict.fromkeys(srv.uid({"id": b}) for b in ids))
    available = {row[0] for row in db.execute("SELECT id FROM budgets")}
    srv.check(all(b in available for b in budget_ids), "Linked budget not found.")
    goal = dict(id=key, title=srv.field(body, "title"), owner=owner, unit=srv.field(body, "unit", limit=40),
                due=srv.date_field({"date": body.get("due")}), budgets=budget_ids, **values)
    return _write(db, "strategy_goals", body, goal)


def _priority(db, user, body):
    roster, _ = _roster(db)
    key = srv.uid(body) if body.get("id") else str(uuid.uuid4())
    owner = srv.uid(body, "owner")
    srv.check(owner in roster, "Choose an active owner.")
    if body.get("id"):
        old = _get(db, "strategy_priorities", key)
        srv.check(user["admin"] or user["id"] == old["owner"] or
                  user["id"] == roster.get(old["owner"], {}).get("manager"),
                  "Only the assignee, manager or CEO can edit this priority.", 403)
    srv.check(user["admin"] or user["id"] in (owner, roster[owner]["manager"]),
              "Choose yourself or one of your direct reports.", 403)
    goal = srv.uid(body, "goal")
    _get(db, "strategy_goals", goal)
    done = body.get("done", False)
    srv.check(type(done) is bool, "Invalid status.")
    item = dict(id=key, owner=owner, goal=goal, title=srv.field(body, "title"),
                due=srv.date_field({"date": body.get("due")}), done=done)
    return _write(db, "strategy_priorities", body, item)


def _checkin(db, user, body, week):
    srv.check(body.get("owner", user["id"]) == user["id"], "Submit your own forecast.", 403)
    srv.check(srv.field(body, "week") == week, "This week has closed. Refresh to start a new forecast.", 409)
    prior = db.execute("SELECT id,data FROM strategy_checkins WHERE owner=? AND week=?",
                       (user["id"], week)).fetchone()
    rev = json.loads(prior["data"])["rev"] if prior else 0
    srv.check(body.get("rev", 0) == rev, "This forecast has changed. Refresh and try again.", 409)
    key = prior["id"] if prior else str(uuid.uuid4())
    goal = srv.uid(body, "goal") if body.get("goal") else ""
    snapshot = dict(name=user["name"], dept=user["dept"])
    forecast = None
    if goal:
        linked = _get(db, "strategy_goals", goal)
        snapshot.update({k: linked[k] for k in ("title", "unit", "current", "target", "due")})
        forecast = _metric(body, "forecast")
    record = dict(id=key, owner=user["id"], week=week, goal=goal, snapshot=snapshot,
                  forecast=forecast, confidence=srv.amount(body, "confidence", 0, 100),
                  focus=srv.field(body, "focus", limit=1200), blocker=srv.field(body, "blocker", False, 1200),
                  updated=srv.now(), rev=rev + 1)
    db.execute("""INSERT INTO strategy_checkins(id,owner,week,data) VALUES(?,?,?,?)
               ON CONFLICT(owner,week) DO UPDATE SET data=excluded.data""",
               (key, user["id"], week, srv.dump(record)))
    return {"id": key}


def operate(db, user, body):
    action = body["action"]
    if action == "strategy.vision":
        srv.require_owner(user)
        vision = srv.field(body, "vision", limit=4000)
        old = db.execute("SELECT updated FROM strategy_vision").fetchone()
        srv.check(not old or old[0] == body.get("updated"), "Vision changed. Refresh and try again.", 409)
        db.execute("INSERT OR REPLACE INTO strategy_vision VALUES(1,?,?)", (vision, srv.now()))
        return {"id": "vision"}
    if action == "strategy.profile":
        return _save_profile(db, user, body)
    if action == "strategy.goal":
        return _goal(db, user, body)
    if action == "strategy.progress":
        goal = _get(db, "strategy_goals", srv.uid(body))
        srv.check(user["admin"] or goal["owner"] == user["id"], "Only the owner can update this metric.", 403)
        goal["current"] = _metric(body, "current")
        return _write(db, "strategy_goals", body, goal)
    if action == "strategy.priority":
        return _priority(db, user, body)
    if action == "strategy.checkin":
        return _checkin(db, user, body, _week())
    raise srv.Problem("Unknown strategy action.")


def seed(db, people, budgets):
    if not people:
        return
    ceo = people[0]
    day = _today()
    operate(db, ceo, dict(action="strategy.vision", vision=(
        "Make practical dental education accessible across Mongolia. Grow our network of clinics, "
        "support instructors and measure success by the skills our learners take back to work.")))
    for i, person in enumerate(people):
        role, skills, focus = [
            ("CEO", "Partnerships, leadership", "Opening courses in new regions"),
            ("Program lead", "Course design, facilitation", "Coordinating the new clinical workshop"),
            ("Partnerships lead", "Outreach, events", "Building the clinic referral network"),
            ("Marketing lead", "Digital media, campaigns", "Promoting our next course"),
            ("Service lead", "Equipment support, training", "Checking scanner readiness"),
            ("Warehouse coordinator", "Inventory, logistics", "Preparing supplies for workshops"),
            ("Teaching assistant", "Course support, facilitation", "Welcoming new learners"),
        ][min(i, 6)]
        operate(db, ceo, dict(action="strategy.profile", id=person["id"], title=role, skills=skills,
                              focus=focus, location="Ulaanbaatar", manager=people[1]["id"] if i == 6 else
                              (ceo["id"] if i else "")))
    goals = []
    for i, (title, unit, current, target) in enumerate([
            ("Train 120 dental professionals", "learners", 82, 120),
            ("Build 20 active clinic partnerships", "clinics", 11, 20)]):
        owner = people[(i+1) % len(people)]["id"]
        link = [budgets[i]["id"]] if i < len(budgets) else []
        result = operate(db, ceo, dict(action="strategy.goal", owner=owner, title=title, current=current,
                                       baseline=0, target=target, due=(day + dt.timedelta(days=45)).isoformat(),
                                       unit=unit, budgets=link))
        goals.append(result["id"])
        operate(db, ceo, dict(action="strategy.priority", owner=owner, goal=result["id"],
                              title=["Confirm workshop attendance", "Visit five partner clinics"][i],
                              due=(day + dt.timedelta(days=6)).isoformat()))
    for i, person in enumerate(people[:5]):
        for weeks_ago in (1, 0):
            if weeks_ago == 0 and i == 0:
                continue
            week = (day - dt.timedelta(days=day.weekday() + 7 * weeks_ago)).isoformat()
            _checkin(db, person, dict(week=week, goal=goals[0 if i in (1, 3, 4) else 1],
                                      forecast=[14, 90, 14, 91, 88][i] - weeks_ago,
                                      confidence=[85, 90, 65, 85, 95][i] - weeks_ago*5,
                                      focus=["Agree on the next clinic visit", "Confirm eight more enrollments",
                                             "Secure three partner commitments", "Publish the workshop campaign",
                                             "Prepare all training scanners for hands-on practice"][i],
                                      blocker="Waiting for agreement review" if i == 2 else ""), week)
