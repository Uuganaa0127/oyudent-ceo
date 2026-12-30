"""Local content calendar. All publishing decisions are manual and recorded locally."""
import json
import re
import uuid

import hr
import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS social_posts (
    id TEXT PRIMARY KEY, plan_date TEXT NOT NULL, plan_time TEXT NOT NULL, data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS social_schedule ON social_posts(plan_date, plan_time);
"""

CHANNELS = ("Facebook", "Instagram", "TikTok", "YouTube", "LinkedIn", "Telegram", "Other")
FORMATS = ("Post", "Story", "Reel", "Video", "Carousel", "Live")
TRANSITIONS = {
    "draft": ("review",),
    "review": ("approved", "draft"),
    "approved": ("scheduled", "draft"),
    "scheduled": ("posted", "draft"),
    "posted": ("scheduled",),
}


def state(db, user):
    if not user or not user["admin"]:
        return {}
    return {"posts": [json.loads(row[0]) for row in db.execute(
        "SELECT data FROM social_posts ORDER BY plan_date, plan_time, rowid")]}


def _fields(db, body):
    owner = srv.field(body, "owner", False)
    if owner:
        owner = srv.uid(body, "owner")
        srv.check(any(e["person"] == owner and e["active"] for e in hr.directory(db)),
                  "Choose an active employee.")
    project = srv.field(body, "project", False)
    if project:
        project = srv.uid(body, "project")
        srv.check(db.execute("SELECT 1 FROM workflow_items WHERE id=? AND section='projects'",
                             (project,)).fetchone(), "Select a project or course.")
    date = srv.date_field(body)
    srv.check(date >= "1000-01-01", "Choose a four-digit year from 1000.")
    time = srv.field(body, "time")
    srv.check(re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", time), "Choose a valid time.")
    channel, kind = srv.field(body, "channel"), srv.field(body, "format")
    srv.check(channel in CHANNELS and kind in FORMATS, "Choose a channel and format.")
    return dict(title=srv.field(body, "title", limit=160), brand=srv.field(body, "brand", limit=120),
                channel=channel, format=kind, caption=srv.field(body, "caption", False, 8000),
                note=srv.field(body, "note", False, 2000), date=date, time=time, owner=owner, project=project)


def operate(db, user, body):
    srv.check(user, "Please sign in.", 401)
    srv.require_owner(user)
    action = srv.field(body, "action")
    srv.check(action in ("social.save", "social.transition", "social.remove"), "Unknown social media action.")
    now = srv.now()
    if action == "social.save" and "id" not in body:
        srv.amount(body, "rev", 0, 0)
        post = dict(id=str(uuid.uuid4()), rev=0, created=now, status="draft")
    else:
        row = db.execute("SELECT data FROM social_posts WHERE id=?", (srv.uid(body),)).fetchone()
        srv.check(row, "Post not found.", 404)
        post = json.loads(row[0])
        srv.check(post["rev"] == srv.amount(body, "rev", 1), "Post changed. Refresh before editing.", 409)
    if action == "social.remove":
        srv.check(post["status"] == "draft", "Only drafts can be removed.", 409)
        db.execute("DELETE FROM social_posts WHERE id=?", (post["id"],))
        return {"id": post["id"]}
    if action == "social.save":
        srv.check(post["status"] == "draft", "Return the post to drafts before editing.", 409)
        srv.check(body.get("status", "draft") == "draft", "Save as a draft before review.")
        post.update(_fields(db, body))
    else:
        target = srv.field(body, "status")
        current = post["status"]
        srv.check(target in TRANSITIONS[current], "This step is unavailable. Check the post status.", 409)
        if target == "review":
            srv.check(post["caption"], "Add a caption before review.")
        elif target == "approved":
            post.update(approvedBy=user["id"], approvedAt=now)
        elif target == "posted":
            srv.check(body.get("confirmed") is True, "Confirm that you already published the post.")
            post["postedAt"] = now
        elif current == "posted":
            post.pop("postedAt", None)
        elif target == "draft":
            post.pop("approvedBy", None)
            post.pop("approvedAt", None)
        post["status"] = target
    post.update(rev=post["rev"]+1, updated=now)
    db.execute("""INSERT INTO social_posts(id,plan_date,plan_time,data) VALUES(?,?,?,?)
                  ON CONFLICT(id) DO UPDATE SET plan_date=excluded.plan_date,
                  plan_time=excluded.plan_time, data=excluded.data""",
               (post["id"], post["date"], post["time"], srv.dump(post)))
    return {"id": post["id"], "rev": post["rev"], "status": post["status"]}
