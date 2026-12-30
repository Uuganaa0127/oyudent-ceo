"""Private post-course and post-event reports. A report never posts or sends data."""
import json

import server as srv
import workflow


SCHEMA = """
CREATE TABLE IF NOT EXISTS recaps (
    id TEXT PRIMARY KEY REFERENCES workflow_items(id), data TEXT NOT NULL
);
"""


def state(db, user):
    if not user or not user["admin"] or srv.is_manager(db):
        return {}
    return {"items": [json.loads(row[0]) for row in db.execute(
        "SELECT data FROM recaps ORDER BY rowid DESC")]}


def _figures(db, plan):
    # Compute on the server inside the same write transaction as the report.
    # Linked expenses may include off-plan costs (line -1) and voided receipts.
    key = plan.get("courseBudgetId")
    legacy = plan.get("courseFinance")
    if key:
        row = db.execute("SELECT total,data FROM budgets WHERE id=? AND dept=?",
                         (key, plan["dept"])).fetchone()
        srv.check(row, "The linked budget changed. Refresh the page.", 409)
        budget = json.loads(row["data"])
        cost = row["total"]
        paid = sum(x["amount"] for x in budget["expenses"] if not x["void"])
        income = budget["plan"]["fee"] * budget["plan"]["paid"]
        received = (budget.get("result") or {}).get("revenue", 0)
    elif not legacy:
        row = db.execute("SELECT data FROM course_budgets WHERE id=?", (plan["id"],)).fetchone()
        if not row:
            return None
        budget = json.loads(row[0])
        cost, paid, income, received = (budget[k] for k in ("cost", "paid", "income", "received"))
    else:
        income = received = 0
    if legacy:
        cost, paid = legacy["cost"], legacy["paid"]
    return dict(cost=cost, paid=paid, income=income, received=received,
                plannedNet=income-cost, actualNet=received-paid)


def operate(db, user, body):
    srv.check(user, "Please sign in.", 401)
    srv.require_owner(user)
    srv.check(not srv.is_manager(db), "CEO workspace only.", 403)
    srv.check(srv.field(body, "action") == "recap.save", "Unknown report action.")
    allowed = {"action", "plan", "rev", "status", "date", "attendance", "location",
               "recipient", "outcomes", "lessons", "followup", "owner", "deadline",
               "refreshFigures", "expectedFigures"}
    srv.check(set(body) <= allowed, "Unexpected report field.")
    key = srv.uid(body, "plan")
    plan = next((p for p in workflow.state(db, user)["projects"]
                 if p["id"] == key and p.get("courseDate")), None)
    srv.check(plan, "Choose a course or event.", 404)
    row = db.execute("SELECT data FROM recaps WHERE id=?", (key,)).fetchone()
    old = json.loads(row[0]) if row else None
    rev = srv.amount(body, "rev", 0, srv.SAFE_INT-1)
    srv.check(rev == (old["rev"] if old else 0), "Report changed. Refresh before editing.", 409)
    status = srv.field(body, "status")
    srv.check(status in ("draft", "ready"), "Choose draft or ready for review.")
    ready = status == "ready"
    followup = srv.field(body, "followup", False, 2000)
    owner = srv.field(body, "owner", False)
    deadline = srv.field(body, "deadline", False, 10)
    if deadline:
        deadline = srv.date_field({"date": deadline})
    if ready and (followup or owner or deadline):
        srv.check(followup and owner and deadline, "Complete the follow-up action, owner and deadline.")
    attendance = None
    if ready or body.get("attendance") is not None:
        attendance = srv.amount(body, "attendance")
    update = body.get("refreshFigures", True)
    srv.check(type(update) is bool, "Choose whether to refresh budget figures.")
    figures = _figures(db, plan) if update or not old else old["finance"]
    if "expectedFigures" in body:
        srv.check(body["expectedFigures"] == figures, "Budget changed. Refresh and review the figures.", 409)
    item = dict(id=key, plan=key, rev=rev+1, updated=srv.now(), status=status,
                kind="event" if plan.get("isEvent") or plan["kind"] == "event" else "course",
                title=plan["title"], date=srv.date_field(body), attendance=attendance,
                location=srv.field(body, "location", ready), recipient=srv.field(body, "recipient", ready),
                outcomes=srv.field(body, "outcomes", ready, 4000), lessons=srv.field(body, "lessons", ready, 4000),
                followup=followup, owner=owner, deadline=deadline, finance=figures)
    db.execute("""INSERT INTO recaps(id,data) VALUES(?,?)
                  ON CONFLICT(id) DO UPDATE SET data=excluded.data""", (key, srv.dump(item)))
    return {"id": key, "rev": item["rev"], "status": status}
