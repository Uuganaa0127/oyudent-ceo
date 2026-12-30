"""Private course estimates and actuals in MNT, separate from spending approvals."""
import json

import server as srv
import workflow

SCHEMA = """
CREATE TABLE IF NOT EXISTS course_budgets (
    id TEXT PRIMARY KEY REFERENCES workflow_items(id), data TEXT NOT NULL
);
"""


def state(db, user):
    if not user or not user["admin"] or srv.is_manager(db):
        return {}
    return {"items": [json.loads(row[0]) for row in db.execute(
        "SELECT data FROM course_budgets ORDER BY rowid DESC")]}


def _line(value):
    row = srv.obj(value)
    srv.check(set(row) <= {"title", "cost", "paid"} and ("cost" in row or "paid" in row),
              "Enter an estimate, an actual payment or both for each expense.")
    return dict(title=srv.field(row, "title"),
                cost=srv.amount(row, "cost") if "cost" in row else 0,
                paid=srv.amount(row, "paid") if "paid" in row else 0)


def operate(db, user, body):
    srv.check(user, "Please sign in.", 401)
    srv.require_owner(user)
    srv.check(not srv.is_manager(db), "CEO workspace only.", 403)
    srv.check(srv.field(body, "action") == "coursebudget.save", "Unknown course budget action.")
    srv.check(set(body) == {"action", "id", "rev", "lines", "income", "received"},
              "Save the course, revision, expense lines and both income amounts.")
    key = srv.uid(body)
    # A course may be linked directly or through an approved proposal. Keep
    # the original request as the only source of money figures in either case.
    work = workflow.state(db, user)
    course = next((p for p in work["projects"]
                   if p["id"] == key and p["courseDate"]), None)
    srv.check(course, "Choose a course or event from its yearly plan.", 404)
    srv.check(not course.get("courseFinance"), "This plan already has recorded payments.", 409)
    linked = course["budget"] or any(p["id"] == course["proposal"] and p.get("budget")
                                     for p in work["proposals"])
    srv.check(not linked, "This plan has a linked budget. Use the existing request.", 409)
    row = db.execute("SELECT data FROM course_budgets WHERE id=?", (key,)).fetchone()
    rev = srv.amount(body, "rev", 0, srv.SAFE_INT - 1)
    srv.check(rev == (json.loads(row[0])["rev"] if row else 0),
              "Budget changed. Refresh before editing.", 409)
    srv.check(isinstance(body["lines"], list) and len(body["lines"]) <= 200,
              "Enter up to 200 expense lines.")
    lines = [_line(line) for line in body["lines"]]
    cost = sum(line["cost"] for line in lines)
    paid = sum(line["paid"] for line in lines)
    srv.check(max(cost, paid) <= srv.SAFE_INT, "Course expense total is too large.")
    income = srv.amount(body, "income")
    received = srv.amount(body, "received")
    item = dict(id=key, title=course["title"], rev=rev + 1, updated=srv.now(),
                lines=lines, cost=cost, paid=paid, remaining=cost - paid,
                income=income, received=received, plannedNet=income - cost, actualNet=received - paid)
    db.execute("""INSERT INTO course_budgets(id,data) VALUES(?,?)
                  ON CONFLICT(id) DO UPDATE SET data=excluded.data""", (key, srv.dump(item)))
    return {"id": key, "rev": item["rev"]}
