"""Private overseas course agreement drafts. A status never approves a payment."""
import base64
import datetime as dt
import io
import json
import re
import uuid
import zipfile
from xml.sax.saxutils import escape

import hr
import server as srv
import workflow

SCHEMA = """
CREATE TABLE IF NOT EXISTS travel_agreements (
    id TEXT PRIMARY KEY, course TEXT NOT NULL REFERENCES workflow_items(id), data TEXT NOT NULL
);
"""
TEMPLATES = {
    "en": {
        "teacher": {
            "responsibilities": "Prepare the teaching materials with the host, lead the agreed sessions and answer participants’ questions.",
            "report": "Share a summary of sessions delivered, participant feedback and recommended changes for the next course."
        },
        "staff": {
            "responsibilities": "Attend the agreed training sessions, coordinate logistics with the host and collect course materials for the team.",
            "report": "Summarize the skills learned, list expenses and supporting receipts, and suggest how to share the training with colleagues."
        }
    },
    "mn": {
        "teacher": {
            "responsibilities": "Хүлээн авагч талтай хамт сургалтын материалаа бэлтгэж, тохирсон хичээлээ зааж, оролцогчдын асуултад хариулна.",
            "report": "Заасан хичээлийн тойм, оролцогчдын санал, дараагийн сургалтыг сайжруулах зөвлөмжийг танилцуулна."
        },
        "staff": {
            "responsibilities": "Тохирсон сургалтад хамрагдаж, зохион байгуулалтын асуудлыг хүлээн авагч талтай уялдуулж, багтаа зориулан материал цуглуулна.",
            "report": "Сурсан арга барилаа нэгтгэж, зардал болон баримтын жагсаалт гаргаж, хамт олондоо туршлагаа хуваалцах санал бэлтгэнэ."
        }
    }
}
PAYERS = {"company": ("Company", "Компани"), "host": ("Host", "Хүлээн авагч"),
          "participant": ("Participant", "Оролцогч"), "shared": ("Shared", "Хамтарч"),
          "pending": ("To agree", "Тохиролцоно")}


def state(db, user):
    if not user or not user["admin"] or srv.is_manager(db):
        return {}
    rows = db.execute("SELECT data FROM travel_agreements ORDER BY rowid DESC")
    return {"items": [json.loads(row[0]) for row in rows], "templates": TEMPLATES, "payers": PAYERS}


def _save(db, user, body, item):
    course_id = srv.uid(body, "course")
    course = next((p for p in workflow.state(db, user)["projects"]
                   if p["id"] == course_id and p["courseDate"] and not p.get("isEvent")), None)
    srv.check(course, "Choose a course from the yearly plan. / Жилийн төлөвлөгөөнөөс сургалт сонгоно уу.", 404)
    role = srv.field(body, "role")
    lang = srv.field(body, "lang", False) or "en"
    srv.check(lang in TEMPLATES and role in TEMPLATES[lang], "Choose a role and document language.")
    if item["rev"]:
        srv.check(item["course"] == course_id and role == item["role"], "Create a new draft to change course or role.", 409)
    person = srv.uid(body, "person") if body.get("person") else ""
    if person:
        employee = next((p for p in hr.directory(db) if p["person"] == person and p["active"]), None)
        srv.check(employee or person == item.get("person"), "Choose an active employee.", 404)
        name = employee["name"] if employee else item["name"]
    else:
        name = srv.field(body, "name")
    start, end, due = [srv.date_field({"date": body.get(k)}) for k in ("start", "end", "reportDue")]
    srv.check(start <= end <= due, "Check the trip and report dates. / Аялал, тайлангийн огноог шалгана уу.")
    for key in ("airfare", "lodging", "allowance"):
        payer = srv.field(body, key, False) or "pending"
        srv.check(payer in PAYERS, "Choose who covers each cost.")
        item[key] = payer
    for key in ("company", "host", "location", "recipient"):
        item[key] = srv.field(body, key)
    for key, default in TEMPLATES[lang][role].items():
        item[key] = srv.field(body, key, limit=4000) if key in body else default
    item.update(course=course_id, courseTitle=course["title"], courseDate=course["courseDate"], role=role,
                title=course["title"] + " · " + name, lang=lang, person=person, name=name, start=start,
                end=end, reportDue=due, fee=srv.amount(body, "fee") if "fee" in body else 0,
                notes=srv.field(body, "notes", False, 3000), status="draft", signedDate="")


def _sections(item):
    """One saved snapshot supplies both the print layout and the Word export."""
    mn = item["lang"] == "mn"
    def t(en, mon):
        return mon if mn else en
    teacher = item["role"] == "teacher"
    role = t("Teacher", "Багш") if teacher else t("Staff member", "Ажилтан")
    title = t("Overseas teaching agreement", "Гадаадад сургалт явуулах багшийн гэрээ") if teacher else t(
        "Overseas training agreement for staff", "Ажилтны гадаад сургалтын гэрээ")
    status = {"draft": t("Draft for discussion", "Хэлэлцэх төсөл"),
              "review": t("Under review", "Хянаж байна"),
              "signed": t("Recorded as signed separately", "Тусад нь гарын үсэг зурсан гэж бүртгэсэн")}[item["status"]]
    result = [
        (title, status + " " + item["signedDate"] + " · v" + str(item["rev"])),
        (t("Course", "Сургалт"), item["courseTitle"] + " · " + item["courseDate"]),
        (t("Parties", "Талууд"), item["company"] + " · " + role + " — " + item["name"]),
        (t("Host and destination", "Хүлээн авагч ба очих газар"), item["host"] + " · " + item["location"]),
        (t("Travel dates", "Аяллын хугацаа"), item["start"] + " — " + item["end"]),
        (t("Teaching duties", "Багшийн үүрэг") if teacher else t("Staff duties", "Ажилтны үүрэг"), item["responsibilities"]),
        (t("Teaching fee", "Багшийн хөлс") if teacher else t("Course fee", "Сургалтын төлбөр"),
         "{:,} MNT".format(item["fee"])),
        (t("Travel costs", "Аяллын зардал"), "  ·  ".join(
            label + " — " + PAYERS[item[key]][int(mn)] for key, label in (
                ("airfare", t("Airfare", "Нислэг")), ("lodging", t("Lodging", "Байр")),
                ("allowance", t("Daily allowance", "Томилолтын мөнгө"))))),
        (t("Post-trip report", "Томилолтын дараах тайлан"), item["report"]),
        (t("Recipient and deadline", "Хүлээн авах хүн ба хугацаа"), item["recipient"] + " · " + item["reportDue"])]
    if item["notes"]:
        result.append((t("Additional terms", "Нэмэлт нөхцөл"), item["notes"]))
    result.append((t("Signatures", "Гарын үсэг"), t("Company representative", "Компанийн төлөөлөгч")
                   + " __________________    " + role + " __________________\n" +
                   t("This copy contains no signatures or payment authorization.",
                     "Энэ хувь нь гарын үсэг, төлбөрийн зөвшөөрөл агуулаагүй.")))
    return result


def _word(sections):
    def paragraph(value, heading, size):
        clean = escape(re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]', '', value))
        clean = clean.replace("\n", "</w:t><w:br/><w:t>")
        return ('<w:p><w:pPr>' + ('<w:keepNext/>' if heading else '') +
                '<w:spacing w:after="75"/></w:pPr><w:r><w:rPr>' + ('<w:b/>' if heading else '') +
                f'<w:sz w:val="{size}"/></w:rPr><w:t xml:space="preserve">{clean}</w:t></w:r></w:p>')
    blocks = "".join(paragraph(label, True, 30 if i == 0 else 22) + paragraph(value, False, 21)
                     for i, (label, value) in enumerate(sections))
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as out:
        out.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        out.writestr("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        out.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + blocks + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:right="1000" w:bottom="900" w:left="1000" w:header="450" w:footer="450" w:gutter="0"/></w:sectPr></w:body></w:document>')
    return base64.b64encode(data.getvalue()).decode("ascii")


def operate(db, user, body):
    srv.check(user, "Sign in first.", 401)
    srv.require_owner(user)
    srv.check(not srv.is_manager(db), "CEO workspace only.", 403)
    action = srv.field(body, "action")
    srv.check(action in ("travel.save", "travel.status", "travel.docx", "travel.print"), "Unknown agreement action.")
    if action == "travel.save" and "id" not in body:
        item = dict(id=str(uuid.uuid4()), rev=0, created=srv.now())
    else:
        row = db.execute("SELECT data FROM travel_agreements WHERE id=?", (srv.uid(body),)).fetchone()
        srv.check(row, "Agreement not found.", 404)
        item = json.loads(row[0])
    srv.check(srv.amount(body, "rev") == item["rev"], "Agreement changed. Refresh before continuing.", 409)
    if action in ("travel.docx", "travel.print"):
        sections = _sections(item)
        return {"id": item["id"], **({"document": _word(sections)} if action == "travel.docx" else {"sections": sections})}
    srv.check(item.get("status") != "signed", "Signed record is locked. Make a new draft.", 409)
    if action == "travel.save":
        _save(db, user, body, item)
    else:
        status = srv.field(body, "status")
        changes = {"draft": ("review",), "review": ("draft", "signed")}
        srv.check(status in changes[item["status"]], "Review the draft before recording a signature.", 409)
        if status == "signed":
            item["signedDate"] = srv.date_field({"date": body.get("signedDate")})
            today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
            srv.check(item["signedDate"] <= today.isoformat(), "A recorded signature cannot be in the future.")
        item["status"] = status
    item.update(rev=item["rev"]+1, updated=srv.now())
    db.execute("""INSERT INTO travel_agreements VALUES (?,?,?) ON CONFLICT(id)
                  DO UPDATE SET data=excluded.data""", (item["id"], item["course"], srv.dump(item)))
    return {"id": item["id"], "rev": item["rev"]}
