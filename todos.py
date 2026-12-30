"""Private Command tasks. Never include these in shared history or manager files."""
import uuid

import mindmap
import server as srv


SCHEMA = """
CREATE TABLE IF NOT EXISTS personal_todos (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES accounts(id),
    title TEXT NOT NULL,
    due TEXT NOT NULL,
    done INTEGER NOT NULL CHECK(done IN (0,1)),
    rev INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS personal_todos_owner ON personal_todos(owner);
CREATE TABLE IF NOT EXISTS personal_todo_topics (
    task TEXT PRIMARY KEY REFERENCES personal_todos(id) ON DELETE CASCADE,
    topic TEXT NOT NULL
);
"""

_TASKS = """SELECT t.id,t.title,t.due,t.done,t.rev,COALESCE(m.topic,'') AS topic
            FROM personal_todos t LEFT JOIN personal_todo_topics m ON m.task=t.id
            WHERE t.owner=?"""


def _topics(db, user):
    # Only branches or private notes, never arbitrary IDs of business records.
    return set(mindmap.roots(user)) | {n["id"] for n in mindmap.state(db, user)["notes"]}


def state(db, user):
    rows = db.execute(_TASKS + " ORDER BY t.done, t.due='', t.due, t.rowid DESC", (user["id"],))
    tasks = [dict(row, done=bool(row["done"])) for row in rows]
    # A note can be removed independently of the task. Keep the task visible.
    if any(task["topic"] for task in tasks):
        valid = _topics(db, user)
        for task in tasks:
            if task["topic"] not in valid:
                task["topic"] = ""
    return tasks


def operate(db, user, body):
    action = body["action"]
    srv.check(action in ("todos.save", "todos.remove"), "Unknown to-do action.")
    owner = user["id"]
    existing = action == "todos.remove" or body.get("id", "") != ""
    prior_topic = ""
    if existing:
        key = srv.uid(body)
        row = db.execute(_TASKS + " AND t.id=?", (owner, key)).fetchone()
        srv.check(row, "To-do not found.", 404)
        # The request holds a BEGIN IMMEDIATE transaction through the write.
        rev = srv.amount(body, "rev", 1)
        srv.check(rev == row["rev"], "To-do changed. Refresh before editing.", 409)
        if action == "todos.remove":
            db.execute("DELETE FROM personal_todos WHERE owner=? AND id=?", (owner, key))
            return dict(id=key, removed=True)
        prior_topic = row["topic"]
        body = {**dict(row, done=bool(row["done"])), **body}
    else:
        key = str(uuid.uuid4())
        rev = srv.amount(body, "rev") if "rev" in body else 0
        srv.check(rev == 0, "A new to-do must start at revision zero.")

    title = srv.field(body, "title")
    due = srv.field(body, "due", required=False, limit=10)
    if due:
        srv.date_field({"date": due})
    done = body.get("done", False)
    srv.check(isinstance(done, bool), "Choose whether the to-do is complete.")
    topic = srv.field(body, "topic", required=False, limit=40)
    if topic and topic not in _topics(db, user):
        # A stale editor can still complete a task after its note was removed.
        srv.check(topic == prior_topic, "Choose a map topic from your own account.")
        topic = ""

    values = (title, due, done, rev + 1, owner, key)
    if existing:
        db.execute("UPDATE personal_todos SET title=?,due=?,done=?,rev=? WHERE owner=? AND id=?", values)
    else:
        db.execute("INSERT INTO personal_todos(title,due,done,rev,owner,id) VALUES(?,?,?,?,?,?)", values)
    if topic != prior_topic:
        if topic:
            db.execute("INSERT OR REPLACE INTO personal_todo_topics(task,topic) VALUES(?,?)", (key, topic))
        else:
            db.execute("DELETE FROM personal_todo_topics WHERE task=?", (key,))
    return dict(id=key, title=title, due=due, done=done, rev=rev + 1, topic=topic)
