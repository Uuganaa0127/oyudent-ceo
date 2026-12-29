"""Department spreadsheet imports. Only reviewed lines enter the existing budget ledger."""
from decimal import Decimal, ROUND_HALF_UP, localcontext
import json
import re
import uuid

import server as srv
import sheetread

SCHEMA = """
CREATE TABLE IF NOT EXISTS budget_imports (
    budget_id TEXT PRIMARY KEY REFERENCES budgets(id),
    fingerprint BLOB NOT NULL UNIQUE,
    source TEXT NOT NULL,
    item_count INTEGER NOT NULL
);
"""

HEADERS = {
    "category": ("category", "ангилал"),
    "name": ("name", "item", "expense", "зардал", "нэр"),
    "qty": ("qty", "quantity", "тоо", "тоо хэмжээ"),
    "factor": ("factor", "multiplier", "үржүүлэгч"),
    "price": ("price", "unit price", "unit_price", "нэгж үнэ", "үнэ"),
    "currency": ("currency", "валют"),
    "fx": ("fx", "exchange rate", "ханш"),
}
CATEGORIES = {
    "багш": "teacher", "ажилтан": "staff", "хоол": "food", "нислэг": "flight",
    "зочид буудал": "hotel", "материал": "materials", "танхим": "venue",
    "тээвэр": "transport", "бусад": "other",
}


def state(db, user):
    # The parent budget supplies the current status, date, submitter and title.
    rows = db.execute("""
        SELECT i.budget_id AS id, i.source, i.item_count AS count, b.total
        FROM budget_imports i JOIN budgets b ON b.id=i.budget_id
        WHERE ? OR b.dept=? ORDER BY b.created DESC, i.rowid DESC
        """, (user["admin"], user["dept"]))
    return {"imports": [dict(r) for r in rows]}


def _number(text, key):
    digits = 4 if key == "fx" else 2
    srv.check(len(text) <= 32 and re.fullmatch(r"(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)", text),
              f"Use digits and a decimal point for {key}.")
    n = Decimal(text)
    srv.check(n <= 10**13 and (n > 0 or key == "price"), f"Check {key}.")
    srv.check(n.normalize().as_tuple().exponent >= -digits, f"Use at most {digits} decimals for {key}.")
    value = int(n) if n == int(n) else float(n)
    # A value must survive storage, export and the browser editor's fixed-point conversion.
    scale = 10**digits
    srv.check(Decimal(str(value)) == n and round(value * scale) == n * scale and n * scale <= srv.SAFE_INT,
              f"Use a smaller {key}.")
    return value


def _parse(rows):
    srv.check(rows and rows[0], "Include a header and at least one expense.")
    names = {name: key for key, choices in HEADERS.items() for name in choices}
    header = [names.get(name.strip().casefold()) for name in rows[0]]
    srv.check(None not in header and len(set(header)) == len(header)
              and {"category", "name", "qty", "price"} <= set(header),
              f"Row {getattr(rows[0], 'row_number', 1)} • Use category, name, qty, price."
              " Optional columns are factor, currency, fx.")
    parsed, problems = [], []
    for index, raw in enumerate(rows[1:], 2):
        index = getattr(raw, "row_number", index)
        if not any(x.strip() for x in raw):
            continue
        try:
            srv.check(not any(x.strip() for x in raw[len(header):]), "Remove values outside the named columns.")
            row = dict(zip(header, (x.strip() for x in raw)))
            category = row.get("category", "").casefold()
            category = CATEGORIES.get(category, category)
            srv.check(category in CATEGORIES.values(), "Choose a category from the template guide.")
            currency = (row.get("currency") or "MNT").upper()
            srv.check(currency in ("MNT", "USD", "EUR", "CNY", "JPY", "KRW"), "Unsupported currency.")
            row["fx"] = row.get("fx") or ("1" if currency == "MNT" else "")
            row["factor"] = row.get("factor") or "1"
            line = dict(category=category, name=srv.field(row, "name"), currency=currency)
            for key in ("qty", "factor", "price", "fx"):
                line[key] = _number(row.get(key, ""), key)
            srv.check(currency != "MNT" or line["fx"] == 1, "MNT requires an exchange rate of 1.")
            with localcontext() as ctx:
                ctx.prec = 80
                cost = Decimal(1)
                for key in ("qty", "factor", "price", "fx"):
                    cost *= Decimal(str(line[key]))
                cost = int(cost.to_integral_value(rounding=ROUND_HALF_UP))
            srv.check(cost <= srv.SAFE_INT, "The amount is too large.")
            parsed.append((index, line, cost))
        except srv.Problem as error:
            problems.append(f"Row {index} • {error}")
        srv.check(len(parsed) + len(problems) <= 60, "A request supports up to 60 expenses.")
    srv.check(not problems, "\n".join(problems))
    srv.check(parsed, "Include at least one expense below the header.")
    return parsed


def operate(db, user, body):
    action = body["action"]
    srv.check(action in ("budgetimport.preview", "budgetimport.submit"), "Unknown budget import action.")
    meta = srv.obj(body.get("plan"))
    srv.check(user["admin"] or srv.field(meta, "dept") == user["dept"], "Use your own department.", 403)
    rows = _parse(sheetread.read(body))
    plan, total = srv.validate_plan({**meta, "lines": [item[1] for item in rows]})
    srv.check(sum(cost for _, _, cost in rows) == total, "Check the line totals.")
    source = body["file"]["name"].strip().rsplit(".", 1)[1].upper()

    # Bind confirmation to the reviewed fields. Renaming or reordering the original
    # sheet must not create a second request, even if two people submit together.
    fingerprint = srv.digest(srv.dump({**plan, "lines": sorted(map(srv.dump, plan["lines"]))}))
    review = srv.digest(srv.dump([user["id"], plan, source])).hex()
    found = db.execute("SELECT budget_id FROM budget_imports WHERE fingerprint=?", (fingerprint,)).fetchone()
    if action == "budgetimport.preview":
        return dict(review=review, lines=[dict(number=i, **line, total=cost) for i, line, cost in rows],
                    total=total, revenue=plan["paid"] * plan["fee"], duplicate=found[0] if found else "")
    srv.check(body.get("review") == review, "Details changed. Preview again.", 409)
    if found:
        return {"id": found[0], "duplicate": True}
    bid = str(uuid.uuid4())
    srv.operate(db, user, dict(action="submit", id=bid, plan=plan))
    db.execute("INSERT INTO budget_imports VALUES(?,?,?,?)", (bid, fingerprint, source, len(rows)))
    return {"id": bid, "duplicate": False}
