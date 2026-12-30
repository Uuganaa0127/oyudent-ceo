"""Local change history. Snapshots and their business writes share one transaction."""
import json

import server as srv

VERSION = "3.0.0"
TABLES = {
    "employee":"employee", "leave":"employee_leave", "hours":"timesheet",
    "payroll":"payroll_entries", "budget":"budgets", "project":"workflow_items",
    "goal":"strategy_goals", "staffwork":"staffwork", "monthly":"monthly", "social":"social_posts",
    "coursebudget":"course_budgets", "travel":"travel_agreements", "recap":"recaps","bank":"bank_expenses"
}
SCHEMA = """
CREATE TABLE IF NOT EXISTS changes (
    seq INTEGER PRIMARY KEY, kind TEXT NOT NULL, item TEXT NOT NULL,
    at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, data TEXT
);
CREATE INDEX IF NOT EXISTS change_item ON changes(kind,item,seq);
CREATE TABLE IF NOT EXISTS app_releases (version TEXT PRIMARY KEY, started TEXT NOT NULL);
"""


def baseline(db):
    # An existing installation can show the last state at upgrade, never guessed earlier edits.
    for kind,table in TABLES.items():
        db.execute(f"""INSERT INTO changes(kind,item,at,actor,action,data)
            SELECT ?,id,?,'','baseline',data FROM {table} t
            WHERE NOT EXISTS (SELECT 1 FROM changes WHERE kind=? AND item=t.id)""",
            (kind,srv.now(),kind))
    db.execute("INSERT OR IGNORE INTO app_releases VALUES(?,?)",(VERSION,srv.now()))


def track(db,user,action):
    # Connection-local triggers leave no dependency on Python functions in the on-disk schema.
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name='changes'").fetchone():
        return  # The original budget-only schema, before the upgrade.
    db.create_function("change_actor",0,lambda:user["id"])
    db.create_function("change_action",0,lambda:action)
    db.create_function("change_at",0,srv.now)
    if db.execute("SELECT 1 FROM sqlite_temp_master WHERE name='track_employee_insert'").fetchone():
        return
    for kind,table in TABLES.items():
        for event in ("insert","update","delete"):
            key,value = ("OLD.id","NULL") if event=="delete" else ("NEW.id","NEW.data")
            db.execute(f"""CREATE TEMP TRIGGER track_{kind}_{event} AFTER {event} ON main.{table}
                BEGIN INSERT INTO changes(kind,item,at,actor,action,data)
                VALUES('{kind}',{key},change_at(),change_actor(),change_action(),{value}); END""")


def state(db,user):
    return {"count":db.execute("SELECT count(*) FROM changes").fetchone()[0],
            "releases":[dict(r) for r in db.execute("SELECT * FROM app_releases ORDER BY rowid DESC")]}


def _snapshot(row):
    if not row:
        return None
    v = dict(row)
    v["data"] = json.loads(row["data"]) if row["data"] else None
    return v


def _info(r):
    entry = _snapshot(r)
    data = entry.pop("data") or {}
    if not data:
        data = json.loads(r["prior"]) if r["prior"] else {}
    plan = data.get("plan")
    title = (plan.get("title") if isinstance(plan,dict) else "") or data.get("title") or data.get("name") or r["item"][:8]
    if r["kind"]=="employee":
        title = data.get("name",title)
    entry.update(title=title,period=data.get("period",""))
    entry.pop("prior",None)
    return entry


def operate(db,user,body):
    srv.require_owner(user)
    action = srv.field(body,"action")
    if action=="versions.list":
        args,clause=[],[]
        kind=srv.field(body,"kind",False)
        if kind:
            srv.check(kind in TABLES,"Choose a record type.")
            clause.append("c.kind=?")
            args.append(kind)
        if body.get("item"):
            clause.append("c.item=?")
            args.append(srv.uid(body,"item"))
        if body.get("before"):
            clause.append("c.seq<?")
            args.append(srv.amount(body,"before",1))
        where = " WHERE "+" AND ".join(clause) if clause else ""
        result = list(db.execute("""SELECT c.*,a.name AS author,
            CASE WHEN c.data IS NULL THEN (SELECT data FROM changes
              WHERE kind=c.kind AND item=c.item AND seq<c.seq ORDER BY seq DESC LIMIT 1) END AS prior
            FROM changes c LEFT JOIN accounts a ON a.id=c.actor"""+where+" ORDER BY c.seq DESC LIMIT 41",args))
        return dict(entries=[_info(row) for row in result[:40]],more=len(result)>40)
    srv.check(action in ("versions.detail","versions.restore"),"Unknown version action.")
    row = db.execute("SELECT * FROM changes WHERE seq=?", (srv.amount(body,"seq",1),)).fetchone()
    srv.check(row,"Version not found.",404)
    args = (row["kind"],row["item"])
    sql = "SELECT * FROM changes WHERE kind=? AND item=? "
    last = db.execute(sql+"ORDER BY seq DESC LIMIT 1",args).fetchone()
    restore = row["kind"]=="employee" and last["seq"]!=row["seq"] and bool(last["data"] and row["data"])
    if action=="versions.detail":
        previous = db.execute(sql+"AND seq<? ORDER BY seq DESC LIMIT 1",(*args,row["seq"])).fetchone()
        return dict(previous=_snapshot(previous),selected=_snapshot(row),latest=_snapshot(last),canRestore=restore)
    srv.check(restore,"Only prior employee profiles can be restored.",409)
    srv.check(srv.amount(body,"latest",1)==last["seq"],"Profile changed. Refresh the history.",409)
    import hr
    old, current = json.loads(row["data"]),json.loads(last["data"])
    # Never change identity, access or archived status during a restore.
    for key in ("rev","name","dept","active"):
        old[key] = current[key]
    return hr.operate(db,user,dict(action="hr.save",**old))


def backup_before_upgrade(db, data):
    """Preserve a consistent copy of a populated earlier database, including committed WAL data."""
    from contextlib import closing
    import datetime as dt
    import os
    import sqlite3
    import tempfile
    tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "accounts" not in tables or not db.execute("SELECT 1 FROM accounts LIMIT 1").fetchone():
        return
    if "app_releases" in tables and db.execute("SELECT 1 FROM app_releases WHERE version=?",(VERSION,)).fetchone():
        return
    directory=data/"backups"
    directory.mkdir(exist_ok=True,mode=0o700)
    stamp=dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d-%H%M%S")
    fd, path=tempfile.mkstemp(dir=directory,prefix=f"before-{VERSION}-{stamp}-",suffix=".part")
    os.close(fd)
    with closing(sqlite3.connect(path)) as copy:
        db.backup(copy)
        if copy.execute("PRAGMA quick_check").fetchone()[0]!="ok":
            raise ValueError("Database backup could not be verified. Upgrade stopped.")
    os.replace(path,path[:-5]+".sqlite3")
    print("Private pre-upgrade backup saved in",directory)
