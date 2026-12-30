"""Create new private employee records from a reviewed spreadsheet, never logins."""
from decimal import Decimal
import re
import unicodedata

import hr
import server as srv
import sheetread

SCHEMA = ""
COLUMNS = {
    "code": ("code", "employee code", "код"),
    "name": ("name", "employee name", "нэр"),
    "dept": ("dept", "department", "хэлтэс"),
    "title": ("title", "job title", "албан тушаал"),
    "contract": ("contract", "contract type", "гэрээ"),
    "start": ("start", "start date", "эхлэх огноо"),
    "mode": ("mode", "pay mode", "paymode", "цалингийн төрөл"),
    "rate": ("rate", "үнэлгээ", "үндсэн цалин"),
    "scheduled": ("scheduled", "scheduled hours", "төлөвлөсөн цаг"),
    "overtimeRate": ("overtimerate", "overtime rate", "илүү цагийн үнэлгээ"),
    "company": ("company", "employer", "компани", "байгууллага"),
}


def state(db, user):
    return {}


def _key(value):
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def _identity(row):
    return _key(row["name"]), _key(row["dept"])


def _parse(raw):
    record = {k: srv.field(raw, k, k != "title", limit)
              for k, limit in (("code", 40), ("name", 240), ("dept", 240), ("title", 120))}
    record["start"] = srv.date_field(dict(date=raw["start"]))
    if "company" in raw:
        record["company"] = srv.field(raw,"company",False,120)
    contract, mode = _key(raw["contract"]), _key(raw["mode"])
    record["contract"] = {"full-time":"full", "part-time":"part", "бүтэн":"full",
                          "full time":"full", "part time":"part", "contractor":"contract",
                          "бүтэн цаг":"full", "хагас цаг":"part", "дадлагажигч":"intern",
                          "хагас":"part", "гэрээт":"contract", "дадлага":"intern"}.get(contract, contract)
    record["mode"] = {"сарын":"monthly", "цагийн":"hourly", "сараар":"monthly", "цагаар":"hourly"}.get(mode, mode)
    srv.check(record["contract"] in hr.CONTRACTS, "Use full, part, contract or intern.")
    srv.check(record["mode"] in ("monthly","hourly"), "Use monthly or hourly.")
    for k in ("rate","overtimeRate"):
        srv.check(re.fullmatch(r"[0-9]{1,16}(?:\.0+)?", raw[k]), f"Use whole MNT for {k}.")
        record[k] = srv.amount({k:int(raw[k].split(".")[0])}, k)
    value = raw["scheduled"]
    srv.check(re.fullmatch(r"[0-9]{1,3}(?:\.[0-9]{1,2})?", value) and Decimal(value) <= 744,
              "Scheduled hours must be between 0 and 744, up to two decimals.")
    record["scheduled"] = float(value)
    return record


def _people(db, rows):
    labels = {k: field for field, names in COLUMNS.items() for k in names}
    keys = [labels.get(_key(k).replace("_", " ")) for k in rows[0]]
    required = set(COLUMNS) - {"company"}
    srv.check(len(keys) == len(set(keys)) and set(keys) in (required, set(COLUMNS)),
              "Use the employee template headings. Company is optional.")
    srv.check("company" not in keys or not srv.is_manager(db),
              "Use the ten-column manager template. Set the company in the CEO workspace.",403)
    srv.check(1 <= len(rows)-1 <= 200, "Import 1 to 200 new employees at a time.")
    existing = hr.directory(db)
    codes = {_key(e["code"]) for e in existing if e.get("code")}
    names = {_identity(e) for e in existing}
    names.update(_identity(e) for e in db.execute("SELECT name,dept FROM accounts"))
    people, problems = [], []
    conflict = False
    for row in rows[1:]:
        try:
            srv.check(not any(row[len(keys):]), "Remove cells outside the template columns.")
            item = _parse(dict(zip(keys,row)))
            code, name = _key(item["code"]), _identity(item)
            srv.check(code not in codes, "This employee code is already in use.", 409)
            srv.check(name not in names, "This name already exists in the department.", 409)
            codes.add(code)
            names.add(name)
            people.append(item)
        except srv.Problem as exc:
            problems.append(f"Row {row.row_number} • {exc}")
            conflict = conflict or exc.status == 409
    srv.check(not problems, "\n".join(problems), 409 if conflict else 400)
    return people


def operate(db, user, body):
    srv.require_owner(user)
    srv.check(body["action"] in ("roster.preview","roster.import"), "Unknown employee import action.")
    people = _people(db, sheetread.read(body))
    review = srv.digest(srv.dump([user["id"], people])).hex()
    if body["action"] == "roster.preview":
        return dict(people=people, review=review)
    srv.check(body.get("review") == review, "The roster changed. Review it again.", 409)
    # Use the server's single IMMEDIATE transaction and HR's normal creation path.
    # No identifiers from the file are passed through as account IDs.
    ids = [hr._save(db, dict(person,rev=0))["id"] for person in people]
    return {"ids":ids, "count":len(ids)}
