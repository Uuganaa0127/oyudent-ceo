"""Owner-managed feedback and a minimal, token-gated survey for customers."""
import csv
import datetime as dt
import io
import re
import secrets
import uuid

SCHEMA = """
CREATE TABLE IF NOT EXISTS feedback_campaigns (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    budget_id TEXT REFERENCES budgets(id),
    token TEXT UNIQUE,
    created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback_responses (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES feedback_campaigns(id),
    date TEXT NOT NULL,
    score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 10),
    topic TEXT NOT NULL,
    comment TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    note TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL,
    request_key BLOB,
    created TEXT NOT NULL,
    UNIQUE(campaign_id, request_key)
);
CREATE INDEX IF NOT EXISTS feedback_recent ON feedback_responses(campaign_id,source,created);
"""

import server as srv

TOPICS = ("course", "product", "service", "value", "other")
STATUSES = ("new", "reviewing", "resolved")


def _today():
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date().isoformat()


def state(db, user):
    if not user or not user["admin"]:
        return {}
    campaigns = db.execute("SELECT * FROM feedback_campaigns ORDER BY created DESC, rowid DESC")
    responses = db.execute("""SELECT id,campaign_id,date,score,topic,comment,status,note,source
                              FROM feedback_responses ORDER BY date DESC,rowid DESC""")
    return {"campaigns": [dict(c) for c in campaigns], "responses": [dict(r) for r in responses]}


def _values(body, date):
    srv.check(date <= _today(), "Feedback date cannot be in the future. / Ирээдүйн огноо оруулах боломжгүй.")
    score = srv.amount(body, "score", 0, 10)
    topic = srv.field(body, "topic")
    srv.check(topic in TOPICS, "Choose a feedback topic. / Сэдэв сонгоно уу.")
    return (date, score, topic, srv.field(body, "comment", False, 1200))


def _record(db, campaign, values, source, key=None):
    # A retry after an interrupted connection must not count the same submission twice.
    changed = db.execute("""INSERT INTO feedback_responses
           (id,campaign_id,date,score,topic,comment,source,request_key,created)
           VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(campaign_id,request_key) DO NOTHING""",
                         (str(uuid.uuid4()), campaign, *values, source, key, srv.now()))
    return changed.rowcount


def _upload(db, campaign, body):
    data = srv.field(body, "csv", limit=1_000_000).lstrip("\ufeff")
    rows = csv.reader(io.StringIO(data, newline=""), strict=True)
    count = inserted = 0
    try:
        cols = next(rows, [])
        srv.check([c.strip().lower() for c in cols] == ["date", "score", "topic", "comment"],
                  "Use the CSV template. / CSV загварыг ашиглана уу.")
        processed = []
        for row in rows:
            if not row or row == [""]:
                continue
            count += 1
            srv.check(count <= 500, "Maximum 500 rows. / 500 хүртэлх мөр оруулна уу.")
            try:
                srv.check(len(row) == 4 and re.fullmatch(r"(?:[0-9]|10)", row[1].strip()),
                          "Expected 4 columns and a score of 0–10. / 4 багана, 0–10 оноо оруулна уу.")
                entry = dict(date=row[0], score=int(row[1]), topic=row[2].strip().lower(), comment=row[3])
                processed.append(_values(entry, srv.date_field(entry)))
            except srv.Problem as exc:
                raise srv.Problem(f"Row / Мөр {rows.line_num} — {exc}") from exc
    except csv.Error as exc:
        raise srv.Problem(f"Invalid CSV / CSV алдаатай (row / мөр {rows.line_num}).") from exc
    srv.check(count, "No feedback rows. / Санал хүсэлт оруулаагүй байна.")
    # Duplicate answers within one file are legitimate. Only a repeat of the
    # entire normalized batch is considered a retry, scoped to this survey.
    fingerprint = srv.digest(srv.dump(processed))
    for offset, values in enumerate(processed):
        inserted += _record(db, campaign, values, "csv", fingerprint + offset.to_bytes(2, "big"))
    return {"inserted": inserted, "skipped": count - inserted}


def _public(db, action, body):
    token = srv.field(body, "token", False, 64)
    campaign = db.execute("SELECT id,title FROM feedback_campaigns WHERE token=?", (token,)).fetchone()
    srv.check(campaign, "Survey unavailable. / Судалгаа идэвхгүй байна.", 404)
    if action == "survey.info":
        return {"title": campaign["title"]}
    nonce = srv.uid(body, "nonce")
    values = _values(body, _today())
    cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=10)).isoformat(
        timespec="milliseconds").replace("+00:00", "Z")
    recent = db.execute("""SELECT count(*) FROM feedback_responses
                           WHERE campaign_id=? AND source='link' AND created>=?""",
                        (campaign["id"], cutoff)).fetchone()[0]
    srv.check(recent < 1000, "Please try later. / Дараа дахин оролдоно уу.", 429)
    _record(db, campaign["id"], values, "link", srv.digest(nonce))
    return {}


def operate(db, user, body):
    action = body["action"]
    if action in ("survey.info", "survey.submit"):
        return _public(db, action, body)
    srv.check(user, "Please sign in.", 401)
    srv.require_owner(user)
    if action == "feedback.create":
        title = srv.field(body, "title", limit=120)
        budget = srv.uid(body, "budget_id") if body.get("budget_id") else None
        if budget:
            srv.check(db.execute("SELECT 1 FROM budgets WHERE id=?", (budget,)).fetchone(),
                      "Budget not found. / Төсөв олдсонгүй.", 404)
        identifier = str(uuid.uuid4())
        db.execute("INSERT INTO feedback_campaigns VALUES (?,?,?,?,?)",
                   (identifier, title, budget, secrets.token_urlsafe(32), srv.now()))
        return {"id": identifier}
    identifier = srv.uid(body)
    if action == "feedback.update":
        status = srv.field(body, "status")
        srv.check(status in STATUSES, "Invalid status. / Төлөв буруу байна.")
        note = srv.field(body, "note", False, 1200)
        changed = db.execute("UPDATE feedback_responses SET status=?,note=? WHERE id=?",
                             (status, note, identifier))
        srv.check(changed.rowcount, "Response not found. / Хариулт олдсонгүй.", 404)
        return {}
    srv.check(action in ("feedback.link", "feedback.record", "feedback.import"), "Unknown action.")
    row = db.execute("SELECT id FROM feedback_campaigns WHERE id=?", (identifier,)).fetchone()
    srv.check(row, "Survey not found. / Судалгаа олдсонгүй.", 404)
    if action == "feedback.link":
        srv.check(type(body.get("active")) is bool)
        # Reopening always creates a fresh capability. Old links never come back to life.
        token = secrets.token_urlsafe(32) if body["active"] else None
        db.execute("UPDATE feedback_campaigns SET token=? WHERE id=?", (token, identifier))
    elif action == "feedback.record":
        _record(db, identifier, _values(body, srv.date_field(body)), "manual")
    else:
        return _upload(db, identifier, body)
    return {}


def seed(db, people, budgets):
    """Fictional answers in the explicitly requested demo workspace only."""
    if db.execute("SELECT 1 FROM feedback_campaigns").fetchone():
        return
    owner = people[0]
    course = next((b for b in budgets if b["plan"]["kind"] == "course" and b["status"] == "closed"),
                  next((b for b in budgets if b["plan"]["kind"] != "general"), None))
    classes = operate(db, owner, {"action": "feedback.create",
                                  "title": course["plan"]["title"][:120] if course else "Practical training",
                                  "budget_id": course and course["id"]})["id"]
    store = operate(db, owner, {"action": "feedback.create", "title": "Showroom & delivery"})["id"]
    today = dt.date.fromisoformat(_today())
    samples = [
        (store, 112, 6, "service", "Could delivery times be more precise?"),
        (store, 93, 9, "product", "The starter kit has everything our clinic needs."),
        (store, 72, 10, "service", "Thank you for the setup support."),
        (store, 59, 7, "value", "Please include a price list for refills."),
        (store, 41, 9, "service", "Түргэн шуурхай хүргэж өгсөнд баярлалаа."),
        (store, 21, 10, "product", "The demonstration made it easy to choose."),
        (classes, 8, 8, "course", "A short checklist would help me remember the steps."),
        (classes, 6, 9, "course", "Багш маш ойлгомжтой тайлбарласан."),
        (classes, 4, 10, "course", "Excellent hands-on practice in a small group."),
        (store, 3, 5, "service", "I had to call twice to confirm a delivery time."),
        (classes, 2, 9, "course", "Please offer an advanced session."),
        (store, 1, 10, "product", "Our team is already using the new kits."),
    ]
    for campaign, days, score, topic, comment in samples:
        date = (today - dt.timedelta(days=days)).isoformat()
        _record(db, campaign, (date, score, topic, comment), "manual")
        if days >= 3:
            status = "resolved" if days >= 4 else "reviewing"
            db.execute("UPDATE feedback_responses SET status=? WHERE rowid=last_insert_rowid()", (status,))
