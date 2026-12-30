"""Department-scoped proposals, independent CEO authorization, projects and documents."""
import base64
import datetime as dt
import io
import json
import re
import uuid
import zipfile
from xml.sax.saxutils import escape

import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS workflow_items (
    id TEXT PRIMARY KEY, section TEXT NOT NULL, dept TEXT NOT NULL,
    project TEXT NOT NULL, data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS workflow_dept ON workflow_items(dept, section);
CREATE INDEX IF NOT EXISTS workflow_project ON workflow_items(project, section);
CREATE TABLE IF NOT EXISTS workflow_reviewers (
    dept TEXT PRIMARY KEY, reviewer TEXT NOT NULL, rev INTEGER NOT NULL
);
"""
SECTIONS = ("proposals", "projects", "meetings", "tasks", "agreements")


def state(db, user):
    if not user:
        return {}
    out = {section: [] for section in SECTIONS}
    args = (int(user["admin"]), user["dept"])
    out["reviewers"] = [dict(r) for r in db.execute(
        "SELECT * FROM workflow_reviewers WHERE ? OR dept=?", args)]
    counts = {}
    for row in db.execute("""SELECT section,data FROM workflow_items
                            WHERE ? OR dept=? ORDER BY rowid DESC""", args):
        record = json.loads(row["data"])
        out[row["section"]].append(record)
        if row["section"] == "tasks":
            pair = counts.setdefault(record["project"], [0, 0])
            checks = record.setdefault("checklist", [])
            pair[0] += sum(step["done"] for step in checks) if checks else int(record["done"])
            pair[1] += len(checks) or 1
    _course_state(db,user,out)
    for project in out["projects"]:
        done, total = counts.get(project["id"], (0, 0))
        project.update(completedSteps=done, totalSteps=total)
        project["progress"] = (100 * done // total if total
                               else 100 if project["status"] == "completed" else 0)
    return out


def _finance(p, link=None):
    """Only the CEO sees the local ledger. Linked receipts stay in their source ledger."""
    source, allotment = link or ({}, 0)
    linked = []
    for exp in source.get("expenses", []):
        if exp["void"]:
            continue
        linked.append(dict(id=exp["id"], title=exp["detail"], payee=exp["payee"], date=exp["date"],
                           amount=exp["amount"], paid=exp["amount"], outstanding=0, linked=True,
                           payments=[dict(amount=exp["amount"], date=exp["date"], note=exp["payee"])]))
    expenses = source.get("expenses", [])
    # Existing spending records can only be appended or voided.
    source_rev = ("%s:%s:%s:%s:%s" % (source["id"],source["status"],source["approved"],
                  len(expenses),len(linked))) if source else ""
    planned = p.get("courseBudget", source.get("approved") or allotment)
    items = []
    for entry in p.get("courseCosts", []):
        paid = sum(pay["amount"] for pay in entry["payments"])
        items.append(dict(entry, paid=paid, outstanding=entry["amount"]-paid, linked=False))
    items.extend(linked)
    cost = sum(item["amount"] for item in items)
    paid = sum(item["paid"] for item in items)
    return dict(planned=planned, cost=cost, paid=paid, outstanding=cost-paid,
                remaining=max(0,planned-cost), over=max(0,cost-planned),
                linkedPaid=sum(x["amount"] for x in linked), items=items,
                budgetId=source.get("id",""), sourceRev=source_rev)


def _course_state(db, user, out):
    proposals = {x["id"]:x["budget"] for x in out["proposals"] if x.get("budget")}
    links = {}
    for p in out["projects"]:
        p.setdefault("budget", "")
        p.setdefault("kind", "project")
        key = p["budget"] or proposals.get(p["proposal"], "")
        if key and key not in links:
            row = db.execute("SELECT data,total FROM budgets WHERE id=? AND dept=?", (key,p["dept"])).fetchone()
            if row:
                source = json.loads(row[0])
                if source["plan"]["kind"] in ("course", "event"):
                    links[key] = (source,row[1])
    # One course owns each expense link. Explicit plans take precedence over legacy
    # proposal-backed projects, including when both reference the same budget.
    claimed = set()
    def mode(p):
        return p.get("workType") or (p["kind"] if p["kind"] in ("course","event") else "")
    for p in sorted(out["projects"],key=lambda x:mode(x) not in ("course","event")):
        key = p["budget"] or proposals.get(p["proposal"], "")
        link = links.get(key) if key not in claimed else None
        if link and link[0]["plan"]["dept"] != p["dept"]:
            link = None
        p["courseDate"] = ""
        p["courseBudgetId"] = ""
        # Older versions stored every event as a course. Preserve the plan ID
        # and linked payments while putting an event budget in Events.
        p["isEvent"] = False
        if mode(p) in ("course","event") or (link and not mode(p)):
            p["isEvent"] = mode(p) == "event" or bool(link and link[0]["plan"]["kind"] == "event")
            p["courseDate"] = p.get("plannedDate") or (p["due"] if mode(p) else link[0]["plan"]["date"])
            if link:
                p["courseBudgetId"] = key
                claimed.add(key)
            if user["admin"] and (p.get("courseCosts") or p.get("courseBudget")):
                p["courseFinance"] = _finance(p, link)
        # Never expose raw ledger data to staff, even for projects in their department.
        p.pop("courseCosts",None)
        p.pop("courseBudget",None)


def _new(section, dept, user):
    return dict(id=str(uuid.uuid4()), dept=dept, author=user["id"], rev=0, created=srv.now())


def _save(db, section, item):
    item.update(rev=item["rev"] + 1, updated=srv.now())
    db.execute("""INSERT INTO workflow_items VALUES(?,?,?,?,?)
                  ON CONFLICT(id) DO UPDATE SET data=excluded.data""",
               (item["id"], section, item["dept"], item.get("project", ""), srv.dump(item)))
    return {"id": item["id"], "rev": item["rev"]}


def _check_rev(item, body):
    srv.check(srv.amount(body, "rev") == item["rev"],
              "This record changed. Refresh before editing. / Өөрчлөгдсөн тул шинэчилнэ үү.", 409)


def _load(db, user, section, body, key="id"):
    row = db.execute("""SELECT data FROM workflow_items WHERE id=? AND section=?
                        AND (? OR dept=?)""",
                     (srv.uid(body, key), section, int(user["admin"]), user["dept"])).fetchone()
    srv.check(row, "Record not found. / Бүртгэл олдсонгүй.", 404)
    item = json.loads(row[0])
    if key == "id":
        _check_rev(item, body)
    return item


def _person(db, body, dept, key="owner", allow_ceo=True):
    identifier = srv.uid(body, key)
    row = db.execute("SELECT admin,dept FROM accounts WHERE id=? AND active=1",
                     (identifier,)).fetchone()
    srv.check(row and (allow_ceo if row["admin"] else row["dept"] == dept),
              "Choose an active team member. / Идэвхтэй ажилтан сонгоно уу.")
    return identifier


def _dept(user, body):
    dept = srv.field(body, "dept")
    srv.check(user["admin"] or dept == user["dept"], "Select your own department.", 403)
    return dept


def _due(body):
    return srv.date_field({"date": body.get("due")})


def _permit(user, *owners):
    srv.check(user["admin"] or user["id"] in owners,
              "You cannot change this record. / Засах эрхгүй.", 403)


def _history(item, user, action, note=""):
    item["history"].append(dict(at=srv.now(), action=action, by=user["name"], note=note))


def _reviewer(db, user, body):
    srv.require_owner(user)
    dept = _dept(user, body)
    person = _person(db, body, dept, "reviewer", False) if body.get("reviewer") else ""
    old = db.execute("SELECT rev FROM workflow_reviewers WHERE dept=?", (dept,)).fetchone()
    rev = old[0] if old else 0
    _check_rev({"rev": rev}, body)
    db.execute("""INSERT INTO workflow_reviewers VALUES(?,?,?)
                  ON CONFLICT(dept) DO UPDATE SET reviewer=excluded.reviewer,rev=excluded.rev""",
               (dept, person, rev + 1))
    # Explicit CEO reassignment also unblocks a departed reviewer's pending decisions.
    rows = db.execute("SELECT data FROM workflow_items WHERE section='proposals' AND dept=?",
                      (dept,)).fetchall()
    for row in rows:
        item = json.loads(row[0])
        if item["status"] == "department":
            item["reviewer"] = person if person != item["author"] else ""
            item["status"] = "department" if item["reviewer"] else "ceo"
            _history(item, user, "routed")
            _save(db, "proposals", item)
    return {"id": person}


def _proposal(db, user, body):
    dept = _dept(user, body)
    if body.get("id"):
        p = _load(db, user, "proposals", body)
        _permit(user, p["author"])
        srv.check(p["status"] == "revision" and dept == p["dept"],
                  "Only returned proposals can be resubmitted in their original department.", 409)
        _history(p, user, "resubmitted", srv.field(body, "changes", limit=1200))
    else:
        p = dict(_new("proposals", dept, user), history=[])
        _history(p, user, "submitted")
    budget = srv.uid(body, "budget") if body.get("budget") else ""
    goal = srv.uid(body, "goal") if body.get("goal") else ""
    if budget:
        row = db.execute("SELECT total FROM budgets WHERE id=? AND dept=?", (budget, dept)).fetchone()
        srv.check(row, "Choose a budget from this department.")
        cost = row[0]
    else:
        cost = srv.amount(body, "cost")
    if goal:
        srv.check(db.execute("SELECT 1 FROM strategy_goals WHERE id=?", (goal,)).fetchone(),
                  "Select a valid company goal.")
    row = db.execute("""SELECT a.id FROM workflow_reviewers r JOIN accounts a ON a.id=r.reviewer
                         WHERE a.active=1 AND a.dept=r.dept AND a.admin=0 AND r.dept=?
                         AND a.id<>?""", (dept, p["author"])).fetchone()
    reviewer = row[0] if row else ""
    p.update(title=srv.field(body, "title"), summary=srv.field(body, "summary", limit=4000),
             benefit=srv.field(body, "benefit", limit=2000), risks=srv.field(body, "risks", False, 2000),
             cost=cost, income=srv.amount(body, "income"), contacts=srv.amount(body, "contacts"),
             owner=_person(db, body, dept), budget=budget, goal=goal, due=_due(body),
             status="department" if reviewer else "ceo", reviewer=reviewer)
    return _save(db, "proposals", p)


def _decision(db, user, body):
    p = _load(db, user, "proposals", body)
    decision = srv.field(body, "decision")
    if p["status"] == "department":
        srv.check(p["reviewer"] == user["id"] and p["author"] != user["id"],
                  "Only the delegated reviewer can perform this step.", 403)
        srv.check(decision in ("forward", "revision"), "Forward to the CEO or request changes.")
    else:
        srv.require_owner(user)
        srv.check(p["status"] == "ceo", "This proposal is not awaiting CEO review.", 409)
        srv.check(decision in ("approved", "rejected", "revision"), "Invalid decision.")
    note = srv.field(body, "note", decision in ("rejected", "revision"), 2000)
    _history(p, user, decision, note)
    p["status"] = "ceo" if decision == "forward" else decision
    project = ""
    if decision == "approved":
        owner = _person(db, p, p["dept"])
        item = dict(_new("projects", p["dept"], user), proposal=p["id"], owner=owner,
                    due=p["due"], title=p["title"], status="active", outcome="")
        project = _save(db, "projects", item)["id"]
        p["project"] = project
    return dict(_save(db, "proposals", p), project=project)


def _assignee(db, user, body, dept):
    """Private employees don't need a separate account for local planning."""
    if not body.get("owner"):
        return ""
    if user["admin"]:
        import hr
        pid = srv.uid(body, "owner")
        employee = hr.employee(db, pid)
        if employee and (srv.is_personal(db) or employee["dept"] == dept):
            return pid
    return _person(db, body, dept)


def _optional_due(body):
    return _due(body) if body.get("due") else ""


# Four editable to-dos, each with small, independently checkable steps.
PREPARATION = (
    (-28, ("Agree on the course", "Сургалтын хөтөлбөр батлах"),
     ("Confirm instructor and dates", "Багш, огноог баталгаажуулах"),
     ("Reserve the venue", "Танхим захиалах"),
     ("Review budget and seat price", "Төсөв, суудлын үнэ хянах")),
    (-14, ("Open registration", "Бүртгэл эхлүүлэх"),
     ("Approve announcement", "Зар батлах"),
     ("Set up the registration list", "Бүртгэлийн жагсаалт бэлдэх")),
    (-1, ("Prepare the room", "Танхим бэлтгэх"),
     ("Confirm attendees", "Оролцогчдыг баталгаажуулах"),
     ("Prepare kits and handouts", "Багаж, тараах материал бэлтгэх"),
     ("Test equipment", "Тоног төхөөрөмж шалгах")),
    (2, ("Review the course", "Сургалтын үр дүнг дүгнэх"),
     ("Collect feedback", "Санал авах"),
     ("Record attendance, costs and income", "Ирц, зардал, орлого бүртгэх")),
)


EVENT_PREPARATION = (
    (-21, ("Set the event plan","Арга хэмжээний төлөвлөгөө гаргах"),
     ("Set goals and guest capacity","Зорилго, зочдын тоог тогтоох"),
     ("Confirm venue and suppliers","Байршил, нийлүүлэгчээ батлах"),
     ("Review the event budget","Арга хэмжээний төсөв хянах")),
    (-10, ("Invite guests","Зочдод урилга хүргүүлэх"),
     ("Prepare the invitation","Урилга бэлтгэх"),
     ("Confirm registrations","Бүртгэл баталгаажуулах")),
    (-1, ("Check the venue","Байршил шалгах"),
     ("Test sound and displays","Дуу, дэлгэц шалгах"),
     ("Brief the event team","Багт заавар өгөх"),
     ("Prepare the guest list","Зочдын жагсаалт бэлтгэх")),
    (2, ("Follow up after the event","Арга хэмжээний дараах ажил"),
     ("Record attendance and expenses","Ирц, зардал бүртгэх"),
     ("Prepare the event report","Арга хэмжээний тайлан бэлтгэх")),
)


def _plan_fields(item, body, is_event):
    if "venue" in body:
        item["venue"] = srv.field(body, "venue", False)
    if "capacity" in body:
        item["capacity"] = srv.amount(body, "capacity", 0, 1000000)
    if "eventType" in body:
        srv.check(is_event, "Select an event.")
        item["eventType"] = srv.field(body, "eventType", False, 100)


def _start(db, user, body):
    srv.require_owner(user)
    kind = body.get("kind", "project")
    srv.check(kind in ("course", "event", "project"), "Choose a course, event or project.")
    dept = srv.field(body, "dept", False) or user["dept"]
    due = _optional_due(body)
    starter = body.get("starter", "")
    budget = srv.uid(body, "budget") if body.get("budget") else ""
    if kind in ("course", "event"):
        srv.check(due, "Choose the course or event date.")
        srv.check(starter in ("", "en", "mn"), "Check the preparation language.")
    else:
        srv.check(not starter and not budget, "Only courses and events can use a checklist and budget link.")
    if budget:
        row = db.execute("SELECT data FROM budgets WHERE id=? AND dept=?", (budget, dept)).fetchone()
        srv.check(row and json.loads(row[0])["plan"]["kind"] == kind,
                  "Select a matching budget in the same department.")
        links = state(db,user)["projects"]
        srv.check(not any(r.get("courseBudgetId") == budget for r in links),
                  "This budget already has a plan.", 409)
    p = dict(_new("projects", dept, user), kind=kind, proposal="", budget=budget,
             title=srv.field(body, "title"), owner=_assignee(db, user, body, dept) or user["id"],
             due=due, status="active", outcome="")
    if kind in ("event","course"):
        _plan_fields(p, body, kind == "event")
    result = _save(db, "projects", p)
    if starter:
        lang = int(starter == "mn")
        base = dt.date.fromisoformat(due)
        for offset, title, *steps in reversed(EVENT_PREPARATION if kind == "event" else PREPARATION):
            try:
                target = (base + dt.timedelta(days=offset)).isoformat()
            except OverflowError:
                raise srv.Problem("Choose a date with room for preparation and review.")
            _task(db, user, dict(project=p["id"], title=title[lang], due=target,
                                 checklist=[s[lang] for s in steps], offset=offset), starter=True)
    return result


def _checklist(body, task):
    items = body.get("checklist")
    if items is None:
        return task.get("checklist", [])
    srv.check(isinstance(items, list) and len(items) <= 60, "Enter up to 60 checklist steps.")
    previous = {x["title"]:x["done"] for x in task.get("checklist", [])}
    titles = [srv.field({"step":x}, "step") for x in items]
    srv.check(len(set(titles)) == len(titles), "Each step should have a distinct name.")
    return [dict(title=x, done=previous.get(x, False)) for x in titles]


def _project(db, user, body):
    p = _load(db, user, "projects", body)
    _permit(user, p["owner"])
    status = srv.field(body, "status")
    srv.check(status in ("active", "completed"), "Invalid project status.")
    if p["status"] == "completed":
        srv.require_owner(user)
        srv.check(status == "active", "Only the CEO can reopen a completed project.")
    if status == "completed":
        tasks = db.execute("SELECT data FROM workflow_items WHERE project=? AND section='tasks'", (p["id"],))
        srv.check(all(json.loads(r[0])["done"] for r in tasks),
                  "Finish the open tasks first. / Нээлттэй ажлуудаа дуусгана уу.", 409)
    if body.get("owner", p["owner"]) != p["owner"]:
        srv.require_owner(user)
        p["owner"] = _assignee(db, user, body, p["dept"]) or user["id"]
    if not p["proposal"] and "title" in body:
        p["title"] = srv.field(body, "title")
    due = _optional_due(body) if "due" in body else p["due"]
    srv.check(due or (not p["proposal"] and p.get("kind") not in ("course","event")), "Choose a date.")
    if {"courseDate", "venue", "capacity", "eventType"} & body.keys():
        current = next(x for x in state(db,user)["projects"] if x["id"] == p["id"])
        srv.check(current["courseDate"], "Choose a course or event.")
        _plan_fields(p, body, current["isEvent"])
    if "courseDate" in body:
        target_date = srv.date_field({"date":body["courseDate"]})
        if p.get("kind") in ("course","event"):
            due = target_date
        else:
            p["plannedDate"] = target_date
    if p.get("kind") in ("course","event") and p.get("workType")!="project":
        p.pop("plannedDate",None)
    if due != p["due"] and p.get("kind") in ("course","event"):
        # Only shift untouched template deadlines. Manual dates and completed steps stay put.
        rows = db.execute("SELECT data FROM workflow_items WHERE project=? AND section='tasks'", (p["id"],)).fetchall()
        for r in rows:
            task = json.loads(r[0])
            if "offset" in task and not task["done"]:
                try:
                    task["due"] = (dt.date.fromisoformat(due)+dt.timedelta(days=task["offset"])).isoformat()
                except OverflowError:
                    raise srv.Problem("Choose a date with room for preparation and review.")
                _save(db, "tasks", task)
    p.update(status=status, due=due, outcome=srv.field(body, "outcome", status=="completed" and bool(p["proposal"]), 3000))
    return _save(db, "projects", p)


def _task(db, user, body, toggle=False, starter=False):
    task = _load(db, user, "tasks", body) if toggle or body.get("id") else None
    source = task if task else body
    meeting = _load(db, user, "meetings", source, "meeting") if source.get("meeting") else None
    project = _load(db, user, "projects", source, "project") if source.get("project") else None
    srv.check(project or meeting, "Choose a meeting or project.")
    if meeting:
        srv.check(meeting["project"] == (project["id"] if project else ""),
                  "Choose the meeting's own project.")
    if project:
        srv.check(project["status"] == "active", "This project is complete.", 409)
    owners = ([meeting["author"]] if meeting else []) + ([project["owner"]] if project else [])
    if toggle:
        _permit(user, task["owner"], *owners)
        checks = task.get("checklist", [])
        if "step" in body:
            srv.check(checks, "No checklist on this task.")
            step = checks[srv.amount(body, "step", 0, len(checks)-1)]
            step["done"] = not step["done"]
            done = all(item["done"] for item in checks)
        else:
            srv.check(not checks, "Check off the individual steps to complete this task.")
            done = not task["done"]
        task.update(done=done, completed=srv.now() if done else "")
    else:
        _permit(user, *owners)
        dept = (project or meeting)["dept"]
        if not task:
            task = dict(_new("tasks", dept, user), project=project["id"] if project else "",
                        meeting=meeting["id"] if meeting else "", done=False, completed="")
        srv.check(not task["done"], "Reopen a completed task before editing.", 409)
        checks = _checklist(body, task)
        due = _optional_due(body) if "due" in body else task.get("due", "")
        # Staff can retain a CEO-assigned private profile without accessing the HR directory.
        owner = task.get("owner", "")
        if body.get("owner", owner) != owner:
            owner = _assignee(db, user, body, dept)
        if starter:
            task["offset"] = body["offset"]
        elif due != task.get("due"):
            task.pop("offset", None)
        done = bool(checks) and all(step["done"] for step in checks)
        task.update(title=srv.field(body, "title"), owner=owner, due=due,
                    checklist=checks, done=done, completed=srv.now() if done else "")
    return _save(db, "tasks", task)


def _meeting(db, user, body):
    if body.get("id"):
        item = _load(db, user, "meetings", body)
        _permit(user, item["author"])
    else:
        project = _load(db, user, "projects", body, "project") if body.get("project") else None
        dept = project["dept"] if project else _dept(user, body)
        item = dict(_new("meetings", dept, user), project=project["id"] if project else "")
    item.update(title=srv.field(body, "title"), date=srv.date_field(body),
                attendees=srv.field(body, "attendees", False, 1200),
                minutes=srv.field(body, "minutes", limit=6000),
                decisions=srv.field(body, "decisions", False, 4000))
    return _save(db, "meetings", item)


def _agreement(db, user, body):
    old = _load(db, user, "agreements", body) if body.get("id") else None
    project = _load(db, user, "projects", old or body, "project")
    _permit(user, project["owner"])
    item = old or dict(_new("agreements", project["dept"], user), project=project["id"], status="draft")
    item.update(title=srv.field(body, "title"), party=srv.field(body, "party"),
                company=srv.field(body, "company"), scope=srv.field(body, "scope", limit=5000),
                terms=srv.field(body, "terms", limit=4000), due=_due(body),
                value=srv.amount(body, "value"))
    return _save(db, "agreements", item)


def _docx(db, user, body):
    """Export the saved revision as a plain OOXML document without external relationships."""
    draft = _load(db, user, "agreements", body)
    project = _load(db, user, "projects", draft, "project")
    mn = body.get("lang") == "mn"
    def t(en, mongolian):
        return mongolian if mn else en
    def p(text, size=22, bold=False):
        value = escape(re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]', '', str(text)))
        return ('<w:p><w:r><w:rPr>' + ('<w:b/>' if bold else '') + '<w:sz w:val="%d"/>' % size
                + '</w:rPr><w:t xml:space="preserve">' + value.replace('\n','</w:t><w:br/><w:t xml:space="preserve">')
                + '</w:t></w:r></w:p>')
    content = p(t("DRAFT FOR REVIEW • UNSIGNED", "ХЯНАХ ТӨСӨЛ • ГАРЫН ҮСЭГ ЗУРААГҮЙ"), 23, True)
    content += p(draft["title"], 34, True) + p(project["title"] + "   /   v" + str(draft["rev"]))
    for label, value in [(t("Parties","Талууд"), draft["company"] + "   /   " + draft["party"]),
                         (t("Scope","Ажлын хүрээ"), draft["scope"]),
                         (t("Proposed value","Санал болгосон дүн"), "{:,} MNT".format(draft["value"])),
                         (t("Terms and responsibilities","Нөхцөл ба үүрэг"), draft["terms"]),
                         (t("Review date","Хянах огноо"), draft["due"])]:
        content += p(label, 24, True) + p(value)
    content += p(t("Discussion draft only. No signature or payment authorization.",
                   "Хэлэлцэх төсөл. Гарын үсэг зураагүй, төлбөр хийх зөвшөөрөл биш."))
    data = io.BytesIO()
    with zipfile.ZipFile(data, 'w', zipfile.ZIP_DEFLATED) as file:
        file.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        file.writestr('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        file.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +content+ '</w:body></w:document>')
    return {"id":draft["id"], "document":base64.b64encode(data.getvalue()).decode("ascii")}


def operate(db, user, body):
    srv.check(user, "Sign in first.", 401)
    actions = {"start":_start, "proposal":_proposal, "decision":_decision, "reviewer":_reviewer, "project":_project,
               "task":_task, "toggle":lambda d,u,b:_task(d,u,b,True), "meeting":_meeting,
               "agreement":_agreement, "docx":_docx}
    action = srv.field(body, "action").partition(".")[2]
    srv.check(action in actions, "Unknown workflow action.")
    return actions[action](db, user, body)


def seed(db, people, budgets):
    """Nonproduction demo. Production workspaces start empty."""
    if len(people) < 3:
        return
    ceo, team, sales = people[:3]
    day = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    def date(days):
        return (day + dt.timedelta(days=days)).isoformat()
    def proposal(person, title, index, income, contacts, benefit):
        b = next((x["id"] for x in budgets if x["plan"]["dept"]==person["dept"]
                  and x["status"]==index), "")
        return _proposal(db, person, dict(dept=person["dept"], title=title, due=date(18),
              owner=person["id"], income=income, contacts=contacts, budget=b, cost=650000,
              summary="Run a supervised session with hands-on demonstrations.", benefit=benefit,
              risks="Confirm participation before placing supply orders."))
    decision = proposal(team, "Implant workshop preparation", "approved", 5040000, 8,
                        "Give clinicians more hands-on practice with the training kits.")
    project = _decision(db, ceo, dict(**decision, decision="approved", note="Confirm seats first."))["project"]
    meeting = _meeting(db, team, dict(project=project, date=date(-1), title="Instructor briefing",
                  attendees="Training team", minutes="Reviewed the session plan and practice stations.",
                  decisions="Send the participant checklist before the course."))["id"]
    task = _task(db, team, dict(project=project, meeting=meeting, owner=team["id"], due=date(-1),
                  title="Confirm instructor availability"))
    _task(db, team, task, True)
    _task(db, team, dict(project=project, meeting=meeting, owner=team["id"], due=date(2),
                  title="Send the participant checklist"))
    _agreement(db, ceo, dict(project=project, title="Visiting instructor • workshop plan", party="Example instructor",
               company="Oyudent LLC", scope="Prepare and teach two practical sessions.",
               terms="Confirm dates, equipment and instructor travel before review.", value=1340000, due=date(4)))
    proposal(sales, "Clinic partner demonstration", "pending", 0, 8, "Schedule product trials with partner clinics.")
    reviewer = next((p for p in people if p["id"]!=team["id"] and p["dept"]==team["dept"]), None)
    if reviewer:
        _reviewer(db, ceo, dict(dept=team["dept"], reviewer=reviewer["id"], rev=0))
    proposal(team, "Digital dentistry masterclass", "pending", 8400000, 8, "Build a continuing education network.")
