"""Offline team copies. The CEO database alone owns permissions and final decisions."""
import base64
import datetime as dt
import hashlib
import hmac
import json
import secrets
import sqlite3
import uuid

import hr
import server as srv
import staffwork
import timesheets

SCHEMA = """
CREATE TABLE IF NOT EXISTS teams_out (
    id TEXT PRIMARY KEY, team TEXT NOT NULL, secret TEXT NOT NULL, baseline TEXT NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0, last_export TEXT NOT NULL DEFAULT '',
    last_hash TEXT NOT NULL DEFAULT '', sequence INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS team_imported (
    team TEXT NOT NULL, item TEXT NOT NULL, source TEXT NOT NULL, destination TEXT NOT NULL,
    PRIMARY KEY(team,item)
);
CREATE TABLE IF NOT EXISTS team_log (id TEXT PRIMARY KEY, data TEXT NOT NULL);
"""
KINDS = ("employee","budget","hours","leave","staffwork","expense")
MAX_PACKET = 22 * 1024 * 1024
MAX_RECORDS = 15000
format_id = "oyudent-team/1"
check,field,dump,uid = srv.check,srv.field,srv.dump,srv.uid


def _first(db):
    return db.execute("SELECT * FROM teams_out LIMIT 1").fetchone()


def _scope(team,dept):
    return not team["dept"] or team["dept"]==dept


def _hash(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False,
                                     allow_nan=False,separators=(",",":")).encode()).hexdigest()


def _stamp(secret,raw):
    return hmac.new(secret.encode(),raw.encode(),hashlib.sha256).hexdigest()


def _packet(team,secret,records,kind,serial,files=None):
    payload=dump(dict(team=team,type=kind,created=srv.now(),sequence=serial,records=records,files=files or {}))
    packet=dict(format=format_id,team=team,type=kind,payload=payload,proof=_stamp(secret,payload))
    if kind=="starter":
        packet["secret"]=secret
    check(len(dump(packet).encode())<=MAX_PACKET,
          "Team file exceeds 22 MB. Use a smaller team or smaller receipt files.")
    return packet


def _read(body,kind,db):
    packet=srv.obj(body.get("packet"))
    check(packet.get("format")==format_id and packet.get("type")==kind,
          "Choose a team starter file." if kind=="starter" else "Choose the file exported by a manager.")
    meta=srv.obj(packet.get("team"))
    key=uid(meta)
    row=None
    if kind=="starter":
        secret=field(packet,"secret",limit=128)
    else:
        row=db.execute("SELECT * FROM teams_out WHERE id=?",(key,)).fetchone()
        check(row and not row["revoked"],"Unknown or revoked team file. Use its original CEO computer.",403)
        secret=row["secret"]
        check(meta==json.loads(row["team"]),"Team information changed.",403)
    raw=packet.get("payload")
    check(isinstance(raw,str) and len(raw.encode())<=MAX_PACKET,"Invalid team file size.")
    check(hmac.compare_digest(_stamp(secret,raw).encode(),field(packet,"proof").encode()),"Team file failed verification.",403)
    data=srv.obj(json.loads(raw))
    check(data.get("type")==kind and data.get("team")==meta,"Team mismatch.",403)
    check(type(meta.get("pay")) is bool and field(meta,"manager",limit=100) and
          field(meta,"dept",False)==meta.get("dept"),"Invalid assignment.")
    check(field(meta,"expires")>srv.now(),"Team file expired. Ask the CEO for a fresh starter.",409)
    srv.amount(data,"sequence")
    field(data,"created")
    records=srv.obj(data.get("records"))
    check(set(records)==set(KINDS) and sum(len(srv.obj(r)) for r in records.values())<=MAX_RECORDS,
          "Check the included records.")
    for collection in records.values():
        for rid,item in collection.items():
            check(uid(dict(id=rid))==rid,"Invalid identifier.")
            srv.obj(item)
    srv.obj(data.get("files"))
    return data,secret,row


def _content(db,team):
    out={k:{} for k in KINDS}
    for r in hr.directory(db):
        if not r["active"] or r.get("admin") or not _scope(team,r["dept"]):
            continue
        person=dict(name=r["name"],dept=r["dept"],code=r.get("code",""),title=r.get("title",""),
                    start=r.get("start",""),end=r.get("end",""),contract=r.get("contract","full"),
                    scheduled=r.get("scheduled",0),mode=r.get("mode","monthly"))
        if team["pay"]:
            person.update(rate=r.get("rate",0),overtimeRate=r.get("overtimeRate",0))
        out["employee"][r["person"]]=person
    for kind,table in (("hours","timesheet"),("leave","employee_leave"),("staffwork","staffwork")):
        for row in db.execute("SELECT id,data FROM "+table):
            r=json.loads(row["data"])
            if r["person"] in out["employee"]:
                out[kind][row["id"]]=r
    for row in db.execute("SELECT id,data FROM budgets WHERE ?='' OR dept=?",(team["dept"],team["dept"])):
        r=json.loads(row["data"])
        for x in r.pop("expenses"):
            out["expense"][x["id"]]=dict(x,budgetId=row["id"])
        out["budget"][row["id"]]=r
    return out


def _counts(data):
    return {k:len(data[k]) for k in KINDS}


def decorate(db,result):
    row=_first(db)
    fixed=json.loads(row["baseline"])["employee"] if row else {}
    for person in result["hr"]["records"]:
        person["fixed"]=person["person"] in fixed


def state(db,user):
    if not user or not user["admin"]:
        return {}
    result=dict(team=None,counts={},issued=[],history=[],departments=[],pending=0,lastExport="")
    if srv.is_manager(db):
        row=_first(db)
        if row:
            team=json.loads(row["team"])
            base=json.loads(row["baseline"])
            current=_content(db,team)
            changed=sum(r!=base[k].get(key) for k in KINDS for key,r in current[k].items())
            result.update(team=team,counts=_counts(current),pending=changed,lastExport=row["last_export"])
    else:
        departments={r["dept"] for r in hr.directory(db) if r["active"] and not r.get("admin")}
        departments.update(x[0] for x in db.execute("SELECT DISTINCT dept FROM budgets"))
        result["departments"]=sorted(departments)
        result["issued"]=[dict(json.loads(r[0]),revoked=bool(r[1])) for r in
                          db.execute("SELECT team,revoked FROM teams_out ORDER BY rowid DESC")]
        result["history"]=[json.loads(r[0]) for r in db.execute("SELECT data FROM team_log ORDER BY rowid DESC LIMIT 100")]
    return result


def guard(db,user,body):
    action=body["action"]
    if action in ("exchange.accept","exchange.export","exchange.reset"):
        return
    check(action in ("hr.save","hr.request","timesheets.preview","timesheets.submit","timesheets.history",
                     "budgetimport.submit","budgetimport.preview","submit","spend",
                     "roster.preview","roster.import","staffwork.save"),"Manager action unavailable.",403)
    row=_first(db)
    check(row,"Load a CEO starter file first.",403)
    team=json.loads(row["team"])
    check(team["expires"]>srv.now(),"Assignment expired. Export your work and contact the CEO.",409)
    def in_team(dept):
        check(_scope(team,dept),"Choose the assigned department.",403)
    if action=="hr.save":
        in_team(field(body,"dept"))
        check(not body.get("notes") and body.get("active",True) is True,"Private notes and access stay with the CEO.",403)
        if body.get("person"):
            key=uid(body,"person")
            original=json.loads(row["baseline"])["employee"].get(key)
            check(key!=user["id"] and (not original or
                  (field(body,"name"),field(body,"dept"))==(original["name"],original["dept"])),
                  "Keep the original employee name and department.",403)
        check(team["pay"] or not (body.get("rate") or body.get("overtimeRate")),"Pay rates are disabled.",403)
    elif action.startswith("roster."):
        import roster,sheetread
        for item in roster._people(db,sheetread.read(body)):
            in_team(item["dept"])
            check(team["pay"] or not (item["rate"] or item["overtimeRate"]),"Use zero pay rates for this assignment.",403)
    elif action in ("timesheets.submit","timesheets.preview","hr.request","staffwork.save"):
        person=uid(body,"person")
        e=hr.employee(db,person)
        check(person!=user["id"] and e,"Choose a team member.",403)
        in_team(e["dept"])
    elif action.startswith("budgetimport.") or action=="submit":
        in_team(field(srv.obj(body.get("plan")),"dept"))
    elif action=="spend":
        item=db.execute("SELECT dept FROM budgets WHERE id=?",(uid(body),)).fetchone()
        check(item,"Select an approved team budget.",403)
        in_team(item[0])


def _issue(db,body):
    manager=field(body,"manager",limit=100)
    dept=field(body,"dept",False)
    pay=body.get("pay",False)
    check(type(pay) is bool,"Choose whether to share pay rates.")
    expires=(dt.datetime.now(dt.timezone.utc)+dt.timedelta(days=90)).isoformat(timespec="milliseconds").replace("+00:00","Z")
    team=dict(id=str(uuid.uuid4()),manager=manager,dept=dept,pay=pay,created=srv.now(),expires=expires)
    content=_content(db,team)
    check(sum(_counts(content).values())<=MAX_RECORDS,"Choose a smaller department.")
    secret=secrets.token_urlsafe(32)
    packet=_packet(team,secret,content,"starter",0)
    db.execute("INSERT INTO teams_out(id,team,secret,baseline) VALUES(?,?,?,?)",
               (team["id"],dump(team),secret,dump(content)))
    return dict(id=team["id"],packet=packet)


def _accept(db,user,body):
    check(not _first(db),"Clear the earlier manager copy first.",409)
    data,secret,_=_read(body,"starter",db)
    team,base=data["team"],data["records"]
    check(not data["files"],"Unexpected starter attachments.")
    for key,e in base["employee"].items():
        check(_scope(team,field(e,"dept")) and key!=user["id"],"Employee outside assignment.",403)
        check(not e.get("notes") and (team["pay"] or not (e.get("rate") or e.get("overtimeRate"))),
              "Unexpected private fields.",403)
        code=field(e,"code",False,40)
        hr._save(db,dict(e,rev=0,person="",active=True,notes="",code=code or key,
                         rate=e.get("rate",0),overtimeRate=e.get("overtimeRate",0)),new_id=key)
        if not code:
            row=json.loads(db.execute("SELECT data FROM employee WHERE id=?",(key,)).fetchone()[0])
            row["code"]=""
            db.execute("UPDATE employee SET data=? WHERE id=?",(dump(row),key))
    for key,b in base["budget"].items():
        plan,total=srv.validate_plan(b.get("plan"))
        check(_scope(team,plan["dept"]) and key==uid(b),"Invalid team budget.")
        check(field(b,"status") in ("approved","rejected","pending","closed"),"Invalid budget status.")
        entry=dict(b,expenses=[],plan=plan)
        db.execute("INSERT INTO budgets VALUES(?,?,?,?,?)",(key,plan["dept"],total,dump(entry),field(b,"created")))
    expenses={}
    for key,e in base["expense"].items():
        bid=uid(e,"budgetId")
        check(bid in base["budget"] and uid(e)==key,"Invalid team expense.")
        expenses.setdefault(bid,[]).append({k:v for k,v in e.items() if k!="budgetId"})
        db.execute("INSERT INTO expenses VALUES(?,?,NULL,NULL)",(key,bid))
    for bid,items in expenses.items():
        db.execute("UPDATE budgets SET data=? WHERE id=?",(dump(dict(base["budget"][bid],expenses=items)),bid))
    for kind,table in (("hours","timesheet"),("leave","employee_leave"),("staffwork","staffwork")):
        for key,r in base[kind].items():
            check(uid(r)==key and uid(r,"person") in base["employee"],"Team record has no matching employee.")
            if kind=="hours":
                db.execute("INSERT INTO timesheet VALUES(?,?,?,?)",(key,r["person"],field(r,"period"),dump(r)))
                db.execute("INSERT INTO timesheet_revision VALUES(?,?,?)",(key,srv.amount(r,"rev",1),dump(r)))
            elif kind=="leave":
                db.execute("INSERT INTO employee_leave VALUES(?,?,?)",(key,r["person"],dump(r)))
            else:
                clean=dict(staffwork.validate(db,r),id=key,rev=srv.amount(r,"rev",1),updated=field(r,"updated"))
                check(clean==r,"Invalid planner record.")
                db.execute("INSERT INTO staffwork VALUES(?,?)",(key,dump(clean)))
    check(_content(db,team)==base,"Starter file contains unsupported values. Ask for a new copy.")
    db.execute("INSERT INTO teams_out(id,team,secret,baseline) VALUES(?,?,?,?)",
               (team["id"],dump(team),secret,dump(base)))
    return dict(id=team["id"])


def _build_return(db):
    row=_first(db)
    check(row,"Load a team file first.",409)
    team=json.loads(row["team"])
    data=_content(db,team)
    check(sum(_counts(data).values())<=MAX_RECORDS,"Team file is too large. Contact the CEO.")
    files={}
    for receipt in db.execute("SELECT id,mime,content FROM expenses WHERE content IS NOT NULL"):
        if receipt["id"] in data["expense"]:
            files[receipt["id"]]="data:"+receipt["mime"]+";base64,"+base64.b64encode(receipt["content"]).decode()
    seq=row["sequence"]+1
    packet=_packet(team,row["secret"],data,"return",seq,files)
    return team,data,seq,packet


def check_capacity(db,action):
    # Abort the whole write transaction if a manager could no longer export their work.
    if action in ("hr.save","hr.request","timesheets.submit","budgetimport.submit","submit",
                  "spend","roster.import","staffwork.save","exchange.accept"):
        _build_return(db)


def _export(db):
    team,data,seq,packet=_build_return(db)
    db.execute("UPDATE teams_out SET last_export=?,last_hash=?,sequence=? WHERE id=?",
               (srv.now(),_hash(data),seq,team["id"]))
    return dict(id=team["id"],packet=packet)


def _reset(db,body):
    row=_first(db)
    check(row and row["id"]==uid(body),"No matching assignment.",409)
    team=json.loads(row["team"])
    current=_content(db,team)
    check(field(body,"confirm")==team["manager"],"Type the manager name to clear this copy.")
    check(_hash(current)==row["last_hash"] or current==json.loads(row["baseline"]),
          "Export the latest edits before clearing the team.",409)
    for table in ("timesheet_revision","timesheet","employee_leave","staffwork","budget_imports",
                  "expenses","budgets","employee","teams_out","changes"):
        db.execute("DELETE FROM "+table)
    return {}


def operate(db,user,body):
    srv.require_owner(user)
    action=body["action"]
    if srv.is_manager(db):
        if action=="exchange.accept":
            return _accept(db,user,body)
        if action=="exchange.export":
            return _export(db)
        if action=="exchange.reset":
            return _reset(db,body)
    elif action=="exchange.issue":
        return _issue(db,body)
    elif action=="exchange.revoke":
        key=uid(body)
        check(db.execute("UPDATE teams_out SET revoked=1 WHERE id=? AND revoked=0",(key,)).rowcount,
              "Team file is already revoked or unavailable.",409)
        return dict(id=key)
    elif action in ("exchange.preview","exchange.apply"):
        return _review(db,user,body)
    raise srv.Problem("Use the appropriate CEO or manager workspace.",403)


def _label(kind,key,r,records):
    emp=records["employee"].get(r.get("person",""),{}) if isinstance(r.get("person",""),str) else {}
    plan=r.get("plan") if isinstance(r.get("plan"),dict) else {}
    budget=records["budget"].get(r.get("budgetId",""),{}) if isinstance(r.get("budgetId",""),str) else {}
    linked=budget.get("plan") if isinstance(budget.get("plan"),dict) else {}
    dept=r.get("dept") or emp.get("dept") or plan.get("dept") or linked.get("dept") or ""
    name=emp.get("name") or r.get("name") or ""
    parts={"employee":[name,r.get("code")],"hours":[name,r.get("period")],
           "leave":[name,r.get("kind"),r.get("start")],"staffwork":[name,r.get("title"),r.get("date")],
           "budget":[plan.get("title"),plan.get("date")],
           "expense":[linked.get("title"),r.get("detail"),r.get("amount"),"MNT"]}
    label=" · ".join(str(v)[:150] for v in parts[kind] if v and isinstance(v,(int,float,str)))
    return dict(title=label or key[:8],dept=str(dept)[:240])


def _write(db,user,team,base,kind,key,r,old,attached):
    """Validate all input through the ordinary write paths. File authority stops at submission."""
    if kind=="employee":
        check(_scope(team,field(r,"dept")),"Employee outside assigned department.",403)
        directory=hr.directory(db)
        prior=next((x for x in directory if x["person"]==key),None)
        if old:
            check(prior and prior["active"] and old["name"]==r.get("name") and old["dept"]==r.get("dept"),
                  "Employee identity or active status changed.",409)
        else:
            check(not prior and not db.execute("SELECT 1 FROM accounts WHERE id=?",(key,)).fetchone(),
                  "Employee identity is already in use.",409)
            norm=lambda text:" ".join(text.split()).casefold()
            check(not any(norm(p["name"])==norm(field(r,"name")) and norm(p["dept"])==norm(field(r,"dept"))
                          for p in directory),"Name already exists in this department.",409)
        allowed={"code","name","dept","title","contract","start","end","mode","scheduled"}
        if team["pay"]:
            allowed.update(("rate","overtimeRate"))
        check(set(r)==allowed,"Unknown or restricted employee field.",403)
        prior=prior or {}
        item=dict(r,person=key if old else "",rev=prior.get("rev",0),active=True,notes=prior.get("notes",""))
        if not team["pay"]:
            item.update(rate=prior.get("rate",0),overtimeRate=prior.get("overtimeRate",0))
            # Preserve an existing salary basis when no private rate has been shared.
            check(not prior.get("rate") or r["mode"]==prior.get("mode"),
                  "The CEO must review this change of pay basis separately.",409)
        hr._save(db,item,new_id=key)
        return
    if kind in ("hours","leave","staffwork"):
        if not old:
            table={"hours":"timesheet","leave":"employee_leave","staffwork":"staffwork"}[kind]
            check(not db.execute("SELECT 1 FROM "+table+" WHERE id=?",(key,)).fetchone(),
                  "Record identifier is already in use.",409)
        pid=uid(r,"person")
        person=hr.employee(db,pid)
        check(person and _scope(team,person["dept"]),"No active employee in this team.",409)
        if old:
            check(old["person"]==pid,"Employee reference changed.",409)
    actor=dict(user,name=team["manager"])
    if kind=="hours":
        check(r.get("status")=="submitted" and (not old or
              (old["status"]=="returned" and old["period"]==r.get("period"))),
              "Only new or returned hours can be submitted.",409)
        check(not db.execute("SELECT 1 FROM payroll_entries WHERE person=? AND period=?",
                             (pid,field(r,"period"))).fetchone(),"Payroll already exists for this month.",409)
        for line in r.get("rows",[]) if isinstance(r.get("rows"),list) else []:
            if srv.obj(line).get("budgetId"):
                check(uid(line,"budgetId") in base["budget"],"Budget was not in the team file.")
        timesheets.operate(db,actor,dict(action="timesheets.submit",person=pid,period=r["period"],
                          rows=r.get("rows"),otherBranchDays=r.get("otherBranchDays"),
                          rev=old["rev"] if old else 0),new_id=key)
    elif kind=="leave":
        check(not old and r.get("status")=="pending","Only new leave requests may be imported.",409)
        hr._leave(db,actor,dict(r,action="hr.request"),new_id=key)
    elif kind=="staffwork":
        staffwork.save(db,user,dict(r,id=key,rev=old["rev"] if old else 0))
    elif kind=="budget":
        check(not old and r.get("status")=="pending" and not r.get("approved"),"Only new budget requests can be imported.",409)
        plan,_=srv.validate_plan(r.get("plan"))
        check(_scope(team,plan["dept"]),"This budget is outside the team.",403)
        for item in db.execute("SELECT data FROM budgets WHERE dept=?",(plan["dept"],)):
            other=json.loads(item[0])["plan"]
            check((plan["date"],plan["title"].casefold())!=(other["date"],other["title"].casefold()),
                  "A request with this title, date and department already exists.",409)
        srv.operate(db,actor,dict(action="submit",id=key,plan=plan))
    elif kind=="expense":
        bid=uid(r,"budgetId")
        original=base["budget"].get(bid)
        check(not old and not r.get("void") and original and original["status"]=="approved",
              "Only new expenses for an originally approved budget are allowed.",409)
        match=db.execute("SELECT data FROM budgets WHERE id=?",(bid,)).fetchone()
        live=json.loads(match[0]) if match else {}
        check(live.get("status")=="approved" and live["plan"]==original["plan"] and
              live["approved"]==original["approved"],"The budget is no longer approved as issued.",409)
        check(bool(r.get("receipt"))==bool(attached),"Receipt missing or unmatched.")
        for expense in live["expenses"]:
            check(expense["void"] or any(expense[k]!=r.get(k) for k in ("date","payee","amount","detail","line")),
                  "An identical expense already exists. Check the ledger.",409)
        srv.operate(db,actor,dict(action="spend",id=bid,expense=dict(r,id=key,receipt=attached)))


def _scan(db,user,data,row):
    team,records=data["team"],data["records"]
    base=json.loads(row["baseline"])
    live=_content(db,team)
    prior={r["item"]:(r["source"],r["destination"]) for r in db.execute(
        "SELECT * FROM team_imported WHERE team=?",(team["id"],))}
    check(set(data["files"])<=set(records["expense"]),"Unmatched receipts.")
    changes,missing,available=[],[],set()
    for kind in KINDS:
        for key,item in base[kind].items():
            if key not in records[kind]:
                missing.append(dict(kind=kind,**_label(kind,key,item,base)))
        for key,incoming in records[kind].items():
            name=kind+":"+key
            current=live[kind].get(key)
            original=base[kind].get(key)
            prior_hash=prior.get(name)
            change=dict(id=name,kind=kind,mode="same",reason="",before=current,after=incoming,needs=[],
                        **_label(kind,key,incoming,records))
            changes.append(change)
            if prior_hash and _hash(incoming)==prior_hash[0]:
                change["mode"]="applied"
                continue
            if not prior_hash and original==incoming:
                if current!=original:
                    change["kept"]=True
                continue
            db.execute("SAVEPOINT team_row")
            try:
                if prior_hash:
                    check(_hash(current)==prior_hash[1],"The CEO record changed after your last import.",409)
                else:
                    check(original==current,"The CEO record changed since this team file was sent.",409)
                if kind!="employee":
                    check(uid(incoming)==key,"Record ID mismatch.")
                if kind in ("staffwork","hours","leave"):
                    person=uid(incoming,"person")
                    check(person in records["employee"],"Employee absent from the manager file.")
                    if person not in live["employee"]:
                        dependency="employee:"+person
                        check(dependency in available,"Import or resolve the employee first.",409)
                        change["needs"]=[dependency]
                attachment=data["files"].get(key) if kind=="expense" else None
                _write(db,user,team,base,kind,key,incoming,current,attachment)
                if attachment:
                    change["attachment"]=attachment
                change["mode"]="new" if current is None else "changed"
                available.add(name)
            except (srv.Problem,sqlite3.IntegrityError,KeyError,TypeError,ValueError,OverflowError) as exc:
                db.execute("ROLLBACK TO team_row")
                change.update(mode="conflict",reason=str(exc) if isinstance(exc,srv.Problem) else "Invalid or duplicate record.")
            finally:
                db.execute("RELEASE team_row")
    return dict(team=team,created=data["created"],changes=changes,missing=missing,
                review=_hash([data["sequence"],records,_hash(data["files"]),team,live,prior,
                              [(c["id"],c["mode"],c["needs"]) for c in changes]]))


def _review(db,user,body):
    data,_,row=_read(body,"return",db)
    team=data["team"]
    check(data["sequence"]>=max(1,row["sequence"]),"Newer manager data already imported. Use the latest export.",409)
    db.execute("SAVEPOINT team_preview")
    try:
        preview=_scan(db,user,data,row)
    finally:
        db.execute("ROLLBACK TO team_preview")
        db.execute("RELEASE team_preview")
    if body["action"]=="exchange.preview":
        return preview
    check(body.get("review")==preview["review"],"Records changed. Preview the file again before applying.",409)
    selected=body.get("selected")
    check(isinstance(selected,list) and 0<len(selected)<=MAX_RECORDS and all(isinstance(x,str) for x in selected)
          and len(set(selected))==len(selected),"Select one or more changes.")
    selected=set(selected)
    allowed=[c for c in preview["changes"] if c["id"] in selected and c["mode"] in ("new","changed")]
    check(len(allowed)==len(selected),"Only reviewed, available changes can be imported.",409)
    base=json.loads(row["baseline"])
    counts,labels={},[]
    import versions
    for change in allowed:
        versions.track(db,user,"exchange.apply")
        check(set(change["needs"])<=selected,"Also select the matching new employee.",409)
        kind,key=change["id"].split(":")
        _write(db,user,team,base,kind,key,change["after"],change["before"],change.get("attachment"))
        counts[kind]=counts.get(kind,0)+1
        labels.append(change["title"])
    after=_content(db,team)
    for change in allowed:
        kind,key=change["id"].split(":")
        check(key in after[kind],"Imported record was not visible. No changes were applied.",409)
        db.execute("INSERT OR REPLACE INTO team_imported VALUES(?,?,?,?)",
                   (team["id"],change["id"],_hash(change["after"]),_hash(after[kind][key])))
    db.execute("UPDATE teams_out SET sequence=? WHERE id=?",(data["sequence"],team["id"]))
    result=dict(id=str(uuid.uuid4()),manager=team["manager"],dept=team["dept"],created=srv.now(),
                team=team["id"],counts=counts,total=len(allowed),labels=labels,sequence=data["sequence"])
    db.execute("INSERT INTO team_log VALUES(?,?)",(result["id"],dump(result)))
    return result
