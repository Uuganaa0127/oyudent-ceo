"""CEO-designed surveys. Respondents use a revocable capability, never an account."""
import datetime as dt
import json
import secrets
import uuid

import server as srv
import feedback

SCHEMA = """
CREATE TABLE IF NOT EXISTS survey_forms (
    id TEXT PRIMARY KEY, created TEXT NOT NULL, updated TEXT NOT NULL,
    revision INTEGER NOT NULL, status TEXT NOT NULL, token TEXT UNIQUE,
    budget_id TEXT REFERENCES budgets(id), feedback_id TEXT REFERENCES feedback_campaigns(id),
    spec TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS survey_entries (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id TEXT NOT NULL REFERENCES survey_forms(id),
    request_key BLOB NOT NULL, created TEXT NOT NULL, answers TEXT NOT NULL,
    UNIQUE(form_id, request_key)
);
CREATE INDEX IF NOT EXISTS survey_entries_order ON survey_entries(form_id,seq);
CREATE INDEX IF NOT EXISTS survey_entries_time ON survey_entries(form_id,created);
"""
TOPICS = ("course", "product", "clinic", "team", "event", "custom")
CLASSIFY = {"course": "course", "event": "course", "product": "product", "clinic": "service", "custom": "other"}
KINDS = ("nps", "rating", "single", "multiple", "text")


def _view(row):
    return dict(json.loads(row["spec"]), id=row["id"], status=row["status"], created=row["created"],
                updated=row["updated"], revision=row["revision"], token=row["token"],
                budgetId=row["budget_id"], feedbackId=row["feedback_id"], count=row["quantity"])


def state(db, user):
    if not user or not user["admin"]:
        return {}
    rows = db.execute("""SELECT f.*, (SELECT count(*) FROM survey_entries e WHERE e.form_id=f.id) quantity
                      FROM survey_forms f ORDER BY updated DESC, rowid DESC""")
    return {"surveys": [_view(row) for row in rows]}


def _question(value):
    q = srv.obj(value)
    kind = srv.field(q, "type")
    srv.check(kind in KINDS and type(q.get("required")) is bool, "Check the question type or required setting.")
    opts = q.get("options", [])
    if kind in ("single", "multiple"):
        srv.check(isinstance(opts, list) and 2 <= len(opts) <= 12, "Enter 2 to 12 options. / 2–12 сонголт оруулна уу.")
        opts = [srv.field({"option": v}, "option", limit=160) for v in opts]
        srv.check(len({v.casefold() for v in opts}) == len(opts), "Remove duplicate options. / Давхардсан сонголтыг арилгана уу.")
    else:
        opts = []
    return dict(prompt=srv.field(q, "prompt", limit=320), type=kind, required=q["required"], options=opts)


def _spec(db, body):
    topic = srv.field(body, "topic")
    language = srv.field(body, "language")
    srv.check(topic in TOPICS and language in ("en", "mn"), "Choose a topic and language.")
    questions = body.get("questions")
    srv.check(isinstance(questions, list) and 1 <= len(questions) <= 25,
              "Include 1 to 25 questions. / 1–25 асуулт оруулна уу.")
    questions = [_question(q) for q in questions]
    count = sum(q["type"] == "nps" for q in questions)
    srv.check(count <= 1, "Use one recommendation question per survey. / Нэг зөвлөмжийн асуулт оруулна уу.")
    sync = body.get("sync", False)
    srv.check(type(sync) is bool and (not sync or (topic in CLASSIFY and count == 1)),
              "A customer recommendation question is required to include scores in feedback.")
    budget = srv.uid(body, "budgetId") if body.get("budgetId") else None
    if budget:
        srv.check(db.execute("SELECT 1 FROM budgets WHERE id=?", (budget,)).fetchone(), "Budget not found.", 404)
    return budget, dict(title=srv.field(body, "title", limit=120), intro=srv.field(body, "intro", False, 700),
                        language=language, topic=topic, questions=questions, sync=sync)


def _answers(spec, values):
    questions = spec["questions"]
    srv.check(isinstance(values, list) and len(values) == len(questions), "Check the number of answers.")
    cleaned = []
    for i, (q, value) in enumerate(zip(questions, values), 1):
        kind = q["type"]
        error = f"Check answer {i}. / {i}-р хариултаа шалгана уу."
        if kind == "text" and value is not None:
            value = srv.field({"answer": value}, "answer", False, 1200) or None
        if kind == "multiple" and value == []:
            value = None
        if value is None:
            srv.check(not q["required"], error)
        elif kind in ("rating", "nps"):
            low, high = (1, 5) if kind == "rating" else (0, 10)
            srv.check(type(value) is int and low <= value <= high, error)
        elif kind in ("single", "multiple"):
            indices = value if kind == "multiple" else [value]
            srv.check(isinstance(indices, list) and 1 <= len(indices) <= len(q["options"]) and
                      all(type(v) is int and 0 <= v < len(q["options"]) for v in indices) and
                      len(indices) == len(set(indices)), error)
        cleaned.append(value)
    return cleaned


def _sync(db, row, spec, answers, nonce):
    """One submitted NPS score becomes exactly one standard feedback response."""
    if not spec["sync"]:
        return
    pairs = list(zip(spec["questions"], answers))
    score = next(a for q, a in pairs if q["type"] == "nps")
    if score is None:
        return
    campaign = row["feedback_id"]
    if not campaign:
        campaign = str(uuid.uuid4())
        # The normal single-question link is disabled by default.
        db.execute("INSERT INTO feedback_campaigns(id,title,budget_id,created) VALUES(?,?,?,?)",
                   (campaign, spec["title"], row["budget_id"], srv.now()))
        db.execute("UPDATE survey_forms SET feedback_id=? WHERE id=?", (campaign, row["id"]))
    comment = next((a for q, a in pairs if q["type"] == "text" and a), "")
    values = (feedback._today(), score, CLASSIFY[spec["topic"]], comment)
    feedback._record(db, campaign, values, "link", srv.digest("survey-form-"+nonce))


def _public(db, body):
    token = srv.field(body, "token", False, 80)
    row = db.execute("SELECT * FROM survey_forms WHERE status='open' AND token=?", (token,)).fetchone()
    srv.check(row, "Survey unavailable. / Судалгаа идэвхгүй байна.", 404)
    spec = json.loads(row["spec"])
    if body["action"] == "respond.info":
        return {k: spec[k] for k in ("title", "intro", "questions", "language")}
    nonce = srv.uid(body, "nonce")
    key = srv.digest(nonce)
    if db.execute("SELECT 1 FROM survey_entries WHERE form_id=? AND request_key=?", (row["id"], key)).fetchone():
        return {}
    cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=10)).isoformat(
        timespec="milliseconds").replace("+00:00", "Z")
    count = db.execute("SELECT count(*) FROM survey_entries WHERE form_id=? AND created>=?",
                       (row["id"], cutoff)).fetchone()[0]
    srv.check(count < 1000, "Please try later. / Дараа дахин оролдоно уу.", 429)
    values = _answers(spec, body.get("answers"))
    db.execute("INSERT INTO survey_entries(form_id, request_key, created, answers) VALUES(?,?,?,?)",
               (row["id"], key, srv.now(), srv.dump(values)))
    _sync(db, row, spec, values, nonce)
    return {}


def _results(db, key, body):
    # Descending sequence cursors keep each download stable during incoming submissions.
    before = srv.amount(body, "before", 1) if "before" in body else srv.SAFE_INT
    rows = db.execute("""SELECT seq, created, answers FROM survey_entries
                      WHERE form_id=? AND seq<? ORDER BY seq DESC LIMIT 101""", (key, before)).fetchall()
    page = [dict(created=r["created"], answers=json.loads(r["answers"])) for r in rows[:100]]
    return dict(id=key, responses=page, before=rows[99]["seq"] if len(rows) > 100 else None)


def operate(db, user, body):
    action = body["action"]
    if action in ("respond.info", "respond.submit"):
        return _public(db, body)
    srv.check(user, "Please sign in.", 401)
    srv.require_owner(user)
    if action == "forms.save" and not body.get("id"):
        budget, spec = _spec(db, body)
        key, now = str(uuid.uuid4()), srv.now()
        db.execute("""INSERT INTO survey_forms(id,created,updated,revision,status,budget_id,spec)
                      VALUES(?,?,?,1,'draft',?,?)""", (key, now, now, budget, srv.dump(spec)))
        return {"id": key}
    key = srv.uid(body)
    row = db.execute("SELECT * FROM survey_forms WHERE id=?", (key,)).fetchone()
    srv.check(row, "Survey not found.", 404)
    srv.check(srv.amount(body, "revision", 1) == row["revision"],
              "Survey changed. Refresh and retry. / Судалгаа өөрчлөгдсөн. Шинэчилнэ үү.", 409)
    if action == "forms.results":
        return _results(db, key, body)
    status, link, budget, spec = row["status"], row["token"], row["budget_id"], row["spec"]
    if action == "forms.save":
        srv.check(status != "open" and not db.execute("SELECT 1 FROM survey_entries WHERE form_id=?", (key,)).fetchone(),
                  "Duplicate a published survey to change questions. / Судалгааг хуулж өөрчилнө үү.", 409)
        budget, fresh = _spec(db, body)
        spec, status = srv.dump(fresh), "draft"
    elif action == "forms.close":
        srv.check(status == "open", "Survey is not open.", 409)
        link, status = None, "closed"
    elif action == "forms.publish":
        srv.check(status in ("draft", "closed"), "Survey is already open.", 409)
        link, status = secrets.token_urlsafe(32), "open"
    elif action == "forms.rotate":
        srv.check(status == "open", "Open the survey first.", 409)
        link = secrets.token_urlsafe(32)
    else:
        raise srv.Problem("Unknown survey action.")
    db.execute("""UPDATE survey_forms SET updated=?,revision=revision+1,status=?,token=?,budget_id=?,spec=?
                  WHERE id=?""", (srv.now(), status, link, budget, spec, key))
    return {"id": key}


def seed(db, people, budgets):
    if db.execute("SELECT 1 FROM survey_forms").fetchone():
        return
    owner = people[0]
    def question(prompt, kind, *options):
        return dict(prompt=prompt, type=kind, required=kind != "text", options=list(options))
    course = next((b for b in budgets if b["plan"]["kind"] == "course" and b["status"] == "closed"), None)
    title = (course["plan"]["title"] if course else "Hands-on workshop")[:100]
    form = operate(db, owner, dict(action="forms.save", title=title+" · Feedback", language="en", topic="course",
        intro="Help us improve the next workshop. Choose one or more topics for the next session.",
        budgetId=course and course["id"], questions=[
            question("How useful was the practical session?", "rating"),
            question("How was the pace?", "single", "Too slow", "Just right", "Too fast"),
            question("Which topics interest you?", "multiple", "Design", "Materials", "Finishing"),
            question("What would you change?", "text")]))
    operate(db, owner, dict(action="forms.publish", id=form["id"], revision=1))
    row = db.execute("SELECT token FROM survey_forms WHERE id=?", (form["id"],)).fetchone()
    for answers in [[5,1,[0,1],None],[4,2,[1],"More practice."],[4,1,[0,2],None],[5,1,[2],"Great examples."]]:
        operate(db, None, dict(action="respond.submit", token=row["token"], nonce=str(uuid.uuid4()), answers=answers))
    operate(db, owner, dict(action="forms.save", title="Weekly team pulse", topic="team", language="en",
        questions=[question("How manageable is your workload this week?", "rating"),
                   question("Which process would you improve?", "text")]))
