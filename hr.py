"""Private employment records, account links, leave requests and pay defaults."""
import datetime as dt
import json
import re
import time
import uuid

import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS employee (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS employee_bank (
    person TEXT PRIMARY KEY REFERENCES employee(id) ON DELETE CASCADE,
    bank_name TEXT NOT NULL, bank_account TEXT NOT NULL
);
-- Keep worker authentication out of employee JSON, transfers and revision history.
CREATE TABLE IF NOT EXISTS worker_pin (
    person TEXT PRIMARY KEY REFERENCES employee(id) ON DELETE CASCADE,
    salt BLOB NOT NULL, verifier BLOB NOT NULL, rounds INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS worker_pin_inactive AFTER UPDATE OF data ON employee
WHEN json_extract(NEW.data,'$.active')=0
BEGIN DELETE FROM worker_pin WHERE person=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS worker_pin_disabled AFTER UPDATE OF active,admin ON accounts
WHEN NEW.active=0 OR NEW.admin=1
BEGIN DELETE FROM worker_pin WHERE person=NEW.id; END;
CREATE TABLE IF NOT EXISTS employee_invite (
    invitation TEXT PRIMARY KEY REFERENCES invites(id) ON DELETE CASCADE,
    person TEXT NOT NULL UNIQUE REFERENCES employee(id)
);
CREATE TABLE IF NOT EXISTS employee_leave (
    id TEXT PRIMARY KEY, person TEXT NOT NULL, data TEXT NOT NULL
);
"""
CONTRACTS = ("full", "part", "contract", "intern")
LEAVE = ("annual", "personal", "sick", "unpaid", "other")
PAY_DEFAULTS = ("taxEnabled", "taxBase", "mealRate", "secondPayment")


def employee(db, person_id):
    row = db.execute("SELECT id,name,dept,active FROM accounts WHERE id=?", (person_id,)).fetchone()
    if row:
        return dict(row) if row["active"] else None
    row = db.execute("SELECT data FROM employee WHERE id=?", (person_id,)).fetchone()
    if row:
        e = json.loads(row[0])
        return dict(id=person_id, name=e["name"], dept=e["dept"]) if e["active"] else None
    row = db.execute("SELECT data FROM payroll_entries WHERE person=? ORDER BY period DESC LIMIT 1",
                     (person_id,)).fetchone()
    if row:
        e = json.loads(row[0])
        if e["manual"]:
            return dict(id=person_id, name=e["name"], dept=e["dept"])
    return None


def directory(db):
    records = {row["id"]:json.loads(row["data"]) for row in db.execute("SELECT * FROM employee")}
    for row in db.execute("SELECT data FROM payroll_entries ORDER BY period DESC"):
        e = json.loads(row[0])
        if e["manual"]:
            records.setdefault(e["person"],dict(person=e["person"],name=e["name"],dept=e["dept"],
                                               active=True,rev=0,mode=e["mode"]))
    personal = srv.is_personal(db)
    for row in db.execute("SELECT id,email,dept,name,admin,active FROM accounts"):
        key = row["id"]
        # The local access identity is not an employee or payroll recipient.
        if key not in records and (not row["active"] or (personal and row["admin"])):
            continue
        e = records.setdefault(key,dict(person=key,rev=0))
        e.update(account=True,admin=bool(row["admin"]),active=bool(row["active"]),
                 email=row["email"],dept=row["dept"],name=row["name"])
    for r in db.execute("""SELECT person, email FROM employee_invite JOIN invites
                           ON invitation=invites.id WHERE expires>?""",(int(time.time()),)):
        records[r[0]]["invited"] = r[1]
    for record in records.values():
        record.setdefault("company", "")
    return list(records.values())


def state(db,user):
    leaves = db.execute("SELECT data FROM employee_leave WHERE ? OR person=? ORDER BY rowid DESC",
                        (user["admin"],user["id"]))
    owner = bool(user["admin"] and not srv.is_manager(db))
    result = dict(records=directory(db) if user["admin"] else [],leave=[json.loads(row[0]) for row in leaves],
                  canScheduleAdvance=owner)
    if owner:
        # A new UI may be served by an older process that ignores this field.
        result["canSetSecondPayment"] = True
        for record in result["records"]:
            record.setdefault("secondPayment", 0)
        # Never put a full account in workspace state, directory records,
        # version snapshots, payroll, or employee transfer files.
        result["bankProfiles"] = {
            key: dict(bankName=name, maskedAccount="•••• " + tail)
            for key,name,tail in db.execute(
                "SELECT person,bank_name,substr(bank_account,-4) FROM employee_bank")
        }
    return result


def _save_bank(db, person, body):
    if "bankName" not in body and "bankAccount" not in body:
        return
    srv.check("bankName" in body and "bankAccount" in body, "Enter both bank and account number.")
    name = srv.field(body, "bankName", False, 120)
    raw = srv.field(body, "bankAccount", False, 68)
    if not name and not raw:
        db.execute("DELETE FROM employee_bank WHERE person=?", (person,))
        return
    srv.check(name and name.isprintable(), "Enter a bank name.")
    srv.check(re.fullmatch(r"[a-zA-Z0-9]+(?:[ -]+[a-zA-Z0-9]+)*", raw),
              "Use letters, digits, spaces or hyphens for the account number.")
    account = raw.replace(" ", "").replace("-", "").upper()
    srv.check(re.fullmatch(r"[0-9]{6,34}|[A-Z]{2}[0-9]{2}[A-Z0-9]{6,30}", account),
              "Check the account number or IBAN.")
    db.execute("""INSERT INTO employee_bank(person,bank_name,bank_account) VALUES(?,?,?)
               ON CONFLICT(person) DO UPDATE SET bank_name=excluded.bank_name,
               bank_account=excluded.bank_account""", (person,name,account))


def _bank_details(db, body):
    srv.check(not srv.is_manager(db), "Bank details are private to the CEO.", 403)
    person = srv.uid(body, "person")
    row = db.execute("""SELECT bank_name,bank_account,employee.data
                        FROM employee_bank JOIN employee ON employee.id=employee_bank.person
                        WHERE employee_bank.person=?""",(person,)).fetchone()
    srv.check(row, "Bank details not found.", 404)
    srv.check(srv.amount(body, "rev", 1) == json.loads(row[2])["rev"],
              "Employee changed. Refresh the employee record.", 409)
    return dict(id=person, bankName=row[0], bankAccount=row[1])


def _date(body,k):
    return srv.date_field(dict(date=body[k])) if body.get(k) else ""


def _save(db,body,*,new_id=None):
    key = srv.uid(body,"person") if body.get("person") else (new_id or str(uuid.uuid4()))
    old = next((r for r in directory(db) if r["person"]==key),None) if body.get("person") else None
    srv.check(old or not body.get("person"),"Employee not found.",404)
    rev = srv.amount(body,"rev")
    srv.check(rev == (old or {}).get("rev",0),"Employee changed. Refresh before editing.",409)
    fixed = old and (old.get("account") or old.get("invited"))
    if fixed:
        name,dept = old["name"],old["dept"]
    else:
        name,dept = srv.field(body,"name"),srv.field(body,"dept")
    active = body.get("active",True)
    srv.check(type(active) is bool and (not fixed or active==old["active"]),
              "Manage account and invitation access in Departments.")
    code = srv.field(body,"code",limit=40)
    srv.check(not db.execute("SELECT 1 FROM employee WHERE code=? AND id<>?",(code.casefold(),key)).fetchone(),
              "Employee code is already in use.",409)
    # Manager transfers, roster imports and older clients omit CEO-only settings.
    # Keep omitted values, including a legacy profile's manual (unset) mode.
    srv.check(not any(k in body for k in PAY_DEFAULTS) or not srv.is_manager(db),
              "Set private pay preferences in the CEO workspace.", 403)
    company = (" ".join(srv.field(body,"company",False,120).split()) if "company" in body
               else (old or {}).get("company",""))
    srv.check(not company or not srv.is_manager(db), "Set the company in the CEO workspace.",403)
    e = dict(person=key,code=code,dept=dept,name=name,company=company,active=active,rev=rev+1,updated=srv.now(),
             title=srv.field(body,"title",False,120),contract=srv.field(body,"contract"),
             start=_date(body,"start"),end=_date(body,"end"),mode=srv.field(body,"mode"),
             rate=srv.amount(body,"rate"),overtimeRate=srv.amount(body,"overtimeRate"),
             scheduled=srv.number(body,"scheduled",2,True),notes=srv.field(body,"notes",False,2000))
    for k in PAY_DEFAULTS:
        if k not in body:
            if old and k in old:
                e[k] = old[k]
        elif k == "taxEnabled":
            srv.check(type(body[k]) is bool, "Choose whether to withhold tax and insurance.")
            e[k] = body[k]
        else:
            e[k] = srv.amount(body, k)
    if "taxEnabled" in e:
        e.setdefault("taxBase", 0)
    srv.check(e["contract"] in CONTRACTS and e["mode"] in ("monthly","hourly"),"Choose a contract and pay basis.")
    srv.check(e["scheduled"] <= 744, "Check scheduled hours.")
    srv.check(not e["end"] or not e["start"] or e["end"] >= e["start"],"Contract end precedes the start date.")
    db.execute("""INSERT INTO employee VALUES(?,?,?) ON CONFLICT(id)
                  DO UPDATE SET code=excluded.code, data=excluded.data""",(key,code.casefold(),srv.dump(e)))
    return {"id":key,"rev":e["rev"]}


def claimed(db,invite):
    """Keep the same identity for pre-login history, timesheets and payroll."""
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name='employee_invite'").fetchone():
        return None
    row = db.execute("SELECT person FROM employee_invite WHERE invitation=?", (invite["id"],)).fetchone()
    if not row:
        return None
    e = employee(db,row[0])
    srv.check(e and e["dept"]==invite["dept"] and
              not db.execute("SELECT 1 FROM accounts WHERE id=?",(row[0],)).fetchone(),
              "Ask the CEO for a new invitation.",409)
    return e


def _invite(db,user,body):
    key = srv.uid(body,"person")
    record = db.execute("SELECT data FROM employee WHERE id=?", (key,)).fetchone()
    srv.check(record and not db.execute("SELECT 1 FROM accounts WHERE id=?", (key,)).fetchone(),
              "Choose an employee without an account.")
    saved = json.loads(record[0])
    srv.check(saved["active"] and srv.amount(body,"rev")==saved["rev"],"Refresh this employee first.",409)
    email = srv.email_field(body)
    result = srv.operate(db,user,dict(action="invite",dept=saved["dept"],email=email))
    db.execute("INSERT INTO employee_invite SELECT id,? FROM invites WHERE email=?", (key,email))
    return dict(id=key,code=result["code"])


def _leave(db,user,body,*,new_id=None):
    action = body["action"]
    if action=="hr.request":
        person = srv.uid(body,"person") if user["admin"] and body.get("person") else user["id"]
        srv.check(user["admin"] or body.get("person",person)==person, "Submit only your own leave.",403)
        member = employee(db,person)
        srv.check(member,"Choose an active employee.")
        key = new_id or str(uuid.uuid4())
        start,end = _date(body,"start"),_date(body,"end")
        kind = srv.field(body,"kind")
        srv.check(start and end and start<=end and kind in LEAVE,"Check leave type and dates.")
        for row in db.execute("SELECT data FROM employee_leave WHERE person=?",(person,)):
            prior = json.loads(row[0])
            srv.check(prior["status"] not in ("pending","approved") or end<prior["start"] or start>prior["end"],
                      "These dates overlap an existing leave request.",409)
        item = dict(id=key,person=person,name=member["name"],dept=member["dept"],rev=1,
                    kind=kind,start=start,end=end,note=srv.field(body,"note",False,500),
                    created=srv.now(),status="pending",decision="")
        db.execute("INSERT INTO employee_leave VALUES(?,?,?)",(key,person,srv.dump(item)))
    else:
        key = srv.uid(body)
        row = db.execute("SELECT data FROM employee_leave WHERE id=? AND (person=? OR ?)",
                         (key,user["id"],user["admin"])).fetchone()
        srv.check(row,"Leave request not found.",404)
        item = json.loads(row[0])
        srv.check(item["rev"]==srv.amount(body,"rev"),"Leave request changed.",409)
        status = srv.field(body,"status")
        if status=="cancelled":
            srv.check(item["status"]=="pending" or (user["admin"] and item["status"]=="approved"),
                      "Only pending requests or approved leave can be cancelled.",409)
        else:
            srv.require_owner(user)
            srv.check(item["status"]=="pending" and status in ("approved","rejected"),"Review pending leave.",409)
        item.update(status=status,rev=item["rev"]+1,reviewed=srv.now(),
                    decision=srv.field(body,"decision",status=="rejected",500))
        db.execute("UPDATE employee_leave SET data=? WHERE id=?",(srv.dump(item),key))
    return {"id":key}


def operate(db,user,body):
    if body["action"] in ("hr.request","hr.review"):
        return _leave(db,user,body)
    srv.require_owner(user)
    if body["action"]=="hr.bankDetails":
        return _bank_details(db,body)
    if body["action"]=="hr.save":
        if "bankName" in body or "bankAccount" in body or "advancePlan" in body:
            srv.check(not srv.is_manager(db), "Bank and advance settings are private to the CEO.", 403)
        saved = _save(db,body)
        _save_bank(db,saved["id"],body)
        if "advancePlan" not in body:
            return saved
        # Keep the schedule in Monthly to-do. The employee and unpaid
        # recurring task share a transaction, including duplicate checks.
        plan = srv.obj(body["advancePlan"])
        period = srv.field(plan, "period", limit=7)
        amount = srv.amount(plan, "cost", 1)
        task = srv.operate(db, user, dict(action="monthly.save", salaryAdvance=True,
                          person=saved["id"], period=period, cost=amount, rev=0))
        return dict(saved, advanceId=task["id"])
    if body["action"]=="hr.invite":
        return _invite(db,user,body)
    raise srv.Problem("Unknown HR action.")


def seed(db,people,budgets):
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    for i,p in enumerate(people[1:],1):
        title = db.execute("SELECT data FROM strategy_profiles WHERE id=?", (p["id"],)).fetchone()
        _save(db,dict(person=p["id"],rev=0,code=f"OD-{i:03d}",title=json.loads(title[0])["title"] if title else "",
                      company="Centech LLC" if i in (2,4,5) else "Oyudent LLC",
                      start="2025-06-01",mode="hourly" if i==2 else "monthly",contract="part" if i==2 else "full",
                      scheduled=168,rate=16000 if i==2 else 3200000-(i-1)*150000,overtimeRate=27000))
    _leave(db,people[3],dict(action="hr.request",start=str(today),end=str(today),kind="annual"))
