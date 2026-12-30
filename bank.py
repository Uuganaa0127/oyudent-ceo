"""Owner-only outgoing bank activity. No accounting or payment side effects."""
import hashlib
import json
import re
import unicodedata
import uuid

import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS bank_expenses (
    id TEXT PRIMARY KEY, data TEXT NOT NULL
);
"""
CATEGORIES = ("payroll", "rent", "utilities", "tax", "supplies", "travel",
              "training", "marketing", "meals", "transport", "fees", "other")


def state(db, user):
    if not user or not user["admin"] or srv.is_manager(db):
        return {}
    return {"items": [json.loads(r[0]) for r in db.execute(
        "SELECT data FROM bank_expenses ORDER BY rowid DESC")]}


def preview(body):
    """Transient preview. The server checks access before reading the file."""
    import bankparse
    kind = srv.field(body, "kind")
    raw, text = "", ""
    if kind == "sheet":
        rows = bankparse.parse_sheet(body)
        raw = body["file"]["data"]
    elif kind in ("slip", "text"):
        if kind == "slip":
            import slipread
            mime, data = srv.receipt(body.get("receipt"))
            srv.check(data, "Choose a slip.")
            text = slipread.extract(data, mime) or ""
            raw = body["receipt"].split(",",1)[1]
        else:
            text = srv.field(body,"text",limit=80000)
            raw = text
        rows = bankparse.parse_text(text) if text.strip() else []
    else:
        raise srv.Problem("Choose a statement, slip or transaction text.")
    srv.check(isinstance(rows,list) and len(rows)<=1500, "Split the statement into smaller files.")
    return dict(ok=True, rows=rows, extracted=text[:12000],
                source=hashlib.sha256(raw.encode()).hexdigest())


def _normalize(value):
    return " ".join(unicodedata.normalize("NFKC",value).casefold().split())


def _keys(row):
    # A bank reference disambiguates two equal payments to the same merchant.
    ref = _normalize(row["reference"])
    key = ("ref",ref) if ref else ("merchant",_normalize(row["company"]),_normalize(row["payee"]),_normalize(row["detail"]))
    yield (row["date"],row["amount"],*key)
    if row["source"]:
        yield ("file",row["source"],row["line"])


def _read(body):
    data = srv.obj(body)
    srv.check(data.get("direction")=="out", "Confirm that this is an outgoing payment.")
    category = srv.field(data,"category")
    srv.check(category in CATEGORIES,"Choose an expense category.")
    payee = srv.field(data,"payee",False)
    detail = srv.field(data,"detail",False,500)
    srv.check(payee or detail, "Enter a payee or description.")
    return dict(date=srv.date_field(data), payee=payee, detail=detail, category=category,
                company=srv.field(data,"company",False), reference=srv.field(data,"reference",False,120),
                amount=srv.amount(data,"amount",1), title=payee or detail)


def operate(db, user, body):
    srv.check(user,"Please sign in.",401)
    srv.require_owner(user)
    srv.check(not srv.is_manager(db), "CEO workspace only.",403)
    action = srv.field(body,"action")
    srv.check(action in ("bank.confirm","bank.edit","bank.void"),"Unknown bank action.")
    srv.check(body.get("confirmed") is True,"Review the expenses first.")
    items = state(db,user)["items"]
    occupied = set()
    current = None
    if action!="bank.confirm":
        key = srv.uid(body)
        current = next((r for r in items if r["id"]==key),None)
        srv.check(current, "Expense not found.",404)
        srv.check(not current["void"] and current["rev"]==srv.amount(body,"rev",1),
                  "Expense changed. Refresh and review.",409)
    total = 0
    for r in items:
        if not r["void"] and r is not current:
            occupied.update(_keys(r))
            total += r["amount"]
    when = srv.now()
    if action=="bank.void":
        current.update(void=srv.field(body,"reason"), updated=when,rev=current["rev"]+1)
        db.execute("UPDATE bank_expenses SET data=? WHERE id=?",(srv.dump(current),current["id"]))
        return {"id":current["id"]}
    rows = body.get("rows") if not current else [body.get("row")]
    srv.check(isinstance(rows,list) and 1<=len(rows)<=1500,"Select 1–1,500 expenses.")
    pending, skipped = [], 0
    for source in rows:
        data = _read(source)
        if current:
            base = dict(current,rev=current["rev"]+1)
        else:
            token = srv.field(source,"source",False)
            srv.check(not token or re.fullmatch("[a-f0-9]{64}",token),"Invalid source.")
            kind = srv.field(source,"kind")
            srv.check(kind in ("slip","sheet","text","manual"),"Invalid source type.")
            base = dict(id=str(uuid.uuid4()),created=when,rev=1,void="",source=token,
                        kind=kind,line=srv.amount(source,"line",0,1000000) if token else 0)
        item = dict(base,updated=when,**data)
        keys = set(_keys(item))
        if occupied.intersection(keys):
            srv.check(not current,"An expense with these details already exists.",409)
            skipped += 1
            continue
        occupied.update(keys)
        total += item["amount"]
        srv.check(total<=srv.SAFE_INT,"Total exceeds the supported range.")
        pending.append(item)
    for item in pending:
        db.execute("""INSERT INTO bank_expenses(id,data) VALUES(?,?)
                      ON CONFLICT(id) DO UPDATE SET data=excluded.data""",
                   (item["id"],srv.dump(item)))
    return dict(id=pending[0]["id"] if pending else "",added=len(pending),skipped=skipped,
                period=max((r["date"][:7] for r in pending),default=""))
