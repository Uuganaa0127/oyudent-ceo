"""Build editable whole-MNT proposals from bank statements and receipt text.

All parsing is local. Missing or contradictory evidence never authorizes an
expense. The caller is responsible for review and cross-import duplicate checks.
"""
import base64
import csv
import datetime as dt
import io
import re
import unicodedata

import server as srv
import sheetread


def _clean(s):
    return " ".join(unicodedata.normalize("NFKC", s).replace("\u200b", "").split())


def _key(s):
    return re.sub(r"[\W_]+", " ", _clean(s).casefold()).strip()


# Specific uses take precedence over generic terms such as "fee" and "payment".
_RULES = {
    "tax": r"tax(?:es)?\b|vat\b|social insurance|татвар|ндш\b|нөат|ххоат|аанoат|ааноат|даатгал|insurance|нийгмийн даатгал",
    "payroll": r"payroll|salar(?:y|ies)|wages?\b|employee bonus|цалин|урамшуулал|ажлын хөлс",
    "rent": r"rent(?:al)?\b|lease\b|түрээс|turees",
    "utilities": r"electric|water bill|internet|wi fi|utility|utilities|heating|phone bill|telecom|цахилгаан|тогны|усны төлбөр|дулаан|халаалт|интерн[еэ]т|утасны төлбөр|сөх\b|мобиком|юнител|mobicom|unitel|univision",
    "marketing": r"marketin[gг]|advertis|ads?\b|facebook|instagram|meta ads|boost\b|сурталчилгаа|маркетинг|реклам|постер|бүүст",
    "travel": r"travel|airfare|airline|flight|hotel|accommodation|lodging|миат\b|miat\b|томилолт|нислэг|онгоц|зочид буудал|аялал|тийз",
    "meals": r"meals?\b|food|lunch|breakfast|dinner|restaurant|coffee|catering|cafe\b|хоол|хүнс|ресторан|кофе|цайны газар",
    "transport": r"taxi|ubcab|bus\b|fuel|diesel|petrol|parking|transport|shipping|courier|delivery|freight|такси|унаа|тээвэр|бензин|шатахуун|хүргэлт|ачаа|зогсоол",
    "supplies": r"suppl(?:y|ies)|equipment|materials?|consumable|stationery|dental|implant|zirconia|бараа|материал|хангамж|багаж|тоног төхөөрөмж|бичиг хэрэг|имплант|циркон|эмнэлгийн хэрэгсэл",
    "training": r"training|course|tuition|workshop|conference|seminar|instructor|сургалт|сургалтын|семинар|багш|хурал|чадавх",
    "fees": r"fees?\b|commission|bank charges?|service charge|шимтгэл|хураамж|банк үйлчилгэ|shimtgel",
}
_RULES = {key:re.compile(r"\b(?:"+value+r")") for key,value in _RULES.items()}


def classify(text):
    value = _key(text)
    return next((key for key,pattern in _RULES.items() if pattern.search(value)), "other")


_DATE = re.compile(r"(?<!\d)(?:(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})|"
                   r"(\d{1,2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{4})|"
                   r"(\d{4})\s*оны?\s*(\d{1,2})\s*(?:сар(?:ын)?|сарын)\s*(\d{1,2}))(?!\d)")


def _date(value):
    m = _DATE.search(value)
    if not m:
        return ""
    parts = m.group(1,2,3) if m[1] else m.group(6,5,4) if m[4] else m.group(7,8,9)
    try:
        return dt.date(*map(int,parts)).isoformat()
    except ValueError:
        return ""


_MNT = r"(?:₮|MNT|төгрөг|төг\.?)"
_FOREIGN = re.compile(r"[$€¥£₽₩]|\b(?:usd|eur|rmb|cny|krw|rub|jpy|gbp|доллар|юань)\b",re.I)
_DASH = str.maketrans({"−":"-","–":"-","—":"-"})


def _money(raw):
    """Return amount and any explicit sign. Never round or guess foreign values."""
    text = _clean(raw).translate(_DASH)
    if not text or len(text)>70 or _FOREIGN.search(text):
        return None, ""
    mark = re.search(r"\s*(CR|DR|КТ|ДТ)$",text,re.I)
    direction = ""
    if mark:
        direction = "in" if mark[1].lower() in ("cr","кт") else "out"
        text = text[:mark.start()].strip()
    text = re.sub(r"^"+_MNT+r"\s*|\s*"+_MNT+r"$", "", text, flags=re.I).strip()
    if text.startswith("(") and text.endswith(")"):
        text = "-"+text[1:-1].strip()
    if text[:1] in ("+", "-"):
        sign = "out" if text[0]=="-" else "in"
        if direction and direction!=sign:
            return None, ""
        direction = sign
        text = re.sub(r"^"+_MNT, "", text[1:].strip(), flags=re.I).strip()
    # A one- or two-digit suffix denotes fractional currency, never thousands.
    cents = re.search(r"[.,](\d{1,2})$",text)
    if cents:
        if int(cents[1]) or cents[0][0] in text[:cents.start()]:
            return None, ""
        text = text[:cents.start()]
    if not re.fullmatch(r"[0-9]+|[0-9]{1,3}([., '])[0-9]{3}(?:\1[0-9]{3})*",text):
        return None, ""
    value = int(re.sub(r"\D","",text))
    return (value, direction) if value<=srv.SAFE_INT else (None,"")


_FIELDS = {
 "date":"date|transaction date|transaction date time|date time|date and time|posted date|posted on|posting date|value date|paid on|огноо|өдөр|огноо цаг|гүйлгээний огноо|гүйлгээний огноо цаг|гүйлгээ хийсэн огноо|гүйлгээ хийсэн огноо цаг|гүйлгээний өдөр|гүйлгээ хийсэн өдөр|гүйлгээний хугацаа",
 "payee":"payee|recipient|recipient name|beneficiary|beneficiary name|merchant|merchant name|counterparty|counterparty name|vendor|paid to|to|хүлээн авагч|хүлээн авагчийн нэр|хүлээн авагчийн дансны нэр|харилцагч|харилцагчийн нэр|харьцсан дансны нэр|харьцагчийн нэр|шилжүүлэг хүлээн авагч|байгууллагын нэр",
 "detail":"description|transaction description|details|detail|purpose|narration|memo|remarks|note|payment details|transaction details|payment purpose|утга|гүйлгээний утга|гүйлгээний тайлбар|гүйлгээний агуулга|төлбөрийн утга|шилжүүлгийн утга|тайлбар|зориулалт",
 "reference":"ref|ref no|ref number|reference|reference no|reference number|bank reference|transaction reference|transaction id|transaction no|transaction number|receipt no|receipt number|payment id|rrn|гүйлгээний дугаар|гүйлгээний дд|гүйлгээний код|гүйлгээний лац|лавлах дугаар|баримтын дугаар|баримт no|гүйлгээний id|гүйлгээний no|журналын дугаар|журналын no|гүйлгээ no|баримт дугаар",
 "out":"debit|debit amount|withdrawal|withdrawals|withdrawal amount|money out|outgoing|outgoing amount|expense|expenses|paid amount|amount paid|debited amount|amount debited|зарлага|зарлагын дүн|зарлага дүн|зарлагын гүйлгээ|гарсан дүн|төлсөн дүн|шилжүүлсэн дүн|дебит|дебет|дт",
 "in":"credit|credit amount|deposit|deposits|money in|incoming|income|received amount|amount received|орлого|орлогын дүн|орлого дүн|орлогын гүйлгээ|орсон дүн|хүлээн авсан дүн|дансанд орсон дүн|кредит|кт",
 "amount":"amount|transaction amount|payment|transfer amount|payment amount|sum|value|дүн|гүйлгээний дүн|гүйлгээний мөнгөн дүн|төлбөрийн дүн|шилжүүлгийн дүн|мөнгөн дүн|мөнгөн дүнгээр|дүн төгрөг",
 "direction":"direction|transaction type|payment type|type|dr cr|debit credit|credit debit|transaction direction|төрөл|гүйлгээний төрөл|гүйлгээний чиглэл|орлого зарлага|зарлага орлого|дт кт|дебит кредит|дебет кредит",
 "currency":"currency|ccy|валют|валютын код",
 "total":"total|total amount|нийт|нийт дүн|нийт төлбөр",
 "skip":"balance|opening balance|available balance|closing balance|account|account number|account no|recipient account|beneficiary account|iban|sender|from|sender name|fee|transaction fee|bank fee|шимтгэл|үйлчилгээний шимтгэл|гүйлгээний шимтгэл|үлдэгдэл|эхний үлдэгдэл|эцсийн үлдэгдэл|боломжит үлдэгдэл|дансны үлдэгдэл|данс|дансны дугаар|данс эзэмшигчийн нэр|хүлээн авагчийн данс|хүлээн авагчийн дансны дугаар|хүлээн авагчийн банк|илгээгч|шилжүүлэгч|илгээгчийн нэр|илгээгчийн данс|шилжүүлэгчийн данс|харьцсан данс|утас|утасны дугаар",
}
_LABELS = {name:key for key,names in _FIELDS.items() for name in names.split("|")}
_OUT = re.compile(r"^(?:d|dr|out|withdrawal|debit|outgoing|paid|sent|expense|transfer out|payment sent|money sent|outward transfer|outgoing transfer|card payment|purchase|зарлага|зарлагын|дебет|дебит|дт|шилжүүлсэн|төлсөн|илгээсэн|данснаас гарсан|картаар худалдан авалт|худалдан авалт)\b")
_IN = re.compile(r"^(?:c|cr|in|credit|incoming|deposit|received|income|refund|transfer in|money received|payment received|incoming transfer|орлого|орлогын|кредит|кт|хүлээн авсан|дансанд орсон|орсон|буцаалт)\b")
_SUMMARY = re.compile(r"(?:(?:total|subtotal|grand total)(?: (?:debits?|credits?|payments?|expenses?|amount))?|"
                      r"opening balance|closing balance|нийт(?: (?:зарлага|орлого|дүн|гүйлгээ))?|"
                      r"эхний үлдэгдэл|эцсийн үлдэгдэл|нийлбэр|дүнгийн нийлбэр)")


def _direction(value):
    key = _key(value)
    return "out" if _OUT.match(key) else "in" if _IN.match(key) else ""


def _header(name):
    field = _LABELS.get(re.sub(r" (?:mnt|төг|төгрөг)$","",_key(name)),"")
    if not field and "/" in name:
        halves = {_LABELS.get(_key(part)) for part in name.split("/")}
        if len(halves)==1:
            field = halves.pop()
    return field or ""


def _proposal(fields):
    """Use the debit/credit split before generic totals. Never add a separate fee."""
    clues = {_direction(v) for v in fields.get("direction",())} - {""}
    active = {}
    bad = bool(fields.get("invalid"))
    for name in ("out","in","amount","total"):
        values = set()
        for raw in fields.get(name,()):
            if raw in ("","-","—","–"):
                continue
            amount, sign = _money(raw)
            if amount is None:
                bad = True
            elif amount:
                values.add(amount)
                if sign:
                    clues.add(sign)
        if values:
            active[name] = values
            if name in ("out","in"):
                clues.add(name)
        if name=="amount" and (active or fields.get("amount")):
            break
    if clues=={"in"}:
        return None
    values = set().union(*active.values())
    if len(values)>1 or len(clues)>1:
        bad = True
    if any(_key(c) not in ("","mnt","төг","төгрөг") for c in fields.get("currency",())):
        bad = True
    amount = next(iter(values)) if values and not bad else 0
    direction = next(iter(clues)) if len(clues)==1 and amount else "unknown"
    def first(key):
        return next(iter(fields.get(key,())), "")
    payee = first("payee")[:160]
    if re.fullmatch(r"(?:MN)?[\d\s*Xx-]{6,}",payee,re.I):
        payee = ""
    detail = " · ".join(dict.fromkeys(fields.get("detail",())))[:500]
    reference = first("reference")[:120]
    category = classify(detail)
    return dict(date=_date(first("date")),payee=payee,detail=detail,amount=amount,
                category=category if category!="other" else classify(payee),
                reference=reference,direction=direction)


def _finish(proposals):
    output, seen = [], {}
    for item in proposals:
        if not item:
            continue
        key = (item["date"],item["reference"].casefold())
        if item["reference"] and key in seen:
            earlier = seen[key]
            if earlier != item:
                earlier.update(amount=0,direction="unknown")
            continue
        output.append(item)
        seen[key] = item
    return output


def _rows(rows):
    headers = []
    output = []
    for row in rows:
        cells = [_clean(v) for v in row]
        labels = [_header(v) for v in cells]
        if (not headers or labels==headers) and any(v in labels for v in ("amount","out","in")) and any(
                v in labels for v in ("date","payee","detail","reference","direction")):
            headers = labels
            continue
        if not headers:
            continue
        if any(_SUMMARY.fullmatch(_key(v)) for v in cells):
            continue
        fields = {}
        for key, value in zip(headers,cells):
            if key and key!="skip" and value:
                fields.setdefault(key,[]).append(value)
        if any(cells[len(headers):]):
            fields["invalid"]=True
        if not any(fields.get(k) for k in ("amount","out","in","total")):
            continue
        item = _proposal(fields)
        if item and (item["amount"] or any(item[k] for k in ("date","payee","detail","reference"))):
            output.append(item)
    if not headers:
        raise srv.Problem("Include a Date or Description column and an Amount, Debit or Credit column.")
    return _finish(output)


def parse_sheet(body):
    """Use the shared bounded workbook reader, including its formula and link checks."""
    try:
        rows = sheetread.read(body)
    except srv.Problem as exc:
        # The general CSV reader treats "-1,200.00" as a possible formula.
        # Canonicalize ONLY signed whole numeric amounts and revalidate every cell.
        file = body.get("file",{}) if isinstance(body,dict) else {}
        if sheetread.FORMULA not in str(exc) or not file["name"].lower().endswith((".csv",".tsv")):
            raise
        raw = base64.b64decode(file["data"],validate=True)
        text = io.StringIO()
        writer = csv.writer(text,delimiter="\t")
        for num,cells in sheetread._csv(raw,file["name"].lower().endswith(".tsv")):
            srv.check(num<=sheetread.MAX_ROWS and len(cells)<=sheetread.MAX_COLS,sheetread.LIMIT)
            for i,v in enumerate(cells):
                if v.strip()=="-":
                    cells[i]=""
                elif v.strip().startswith(("-","+")) and not sheetread.NUMBER.fullmatch(v.strip()):
                    amount,sign = _money(v)
                    if amount is not None and sign:
                        cells[i]=("-" if sign=="out" else "+")+str(amount)
            writer.writerow(cells)
        rows = sheetread.read({"file":{"name":"normalized.tsv","data":base64.b64encode(text.getvalue().encode()).decode()}})
    return _rows(rows)


# A label can stand on a line of its own, precede a value, or be one of
# several key-value pairs on the same OCR line. Longest matching label wins.
_NAMES = "|".join(re.escape(x) for x in sorted(_LABELS,key=len,reverse=True))
_INLINE = re.compile(r"(?<!\w)("+_NAMES+r")\s*[:=]",re.I)
_PREFIX = re.compile(r"^("+_NAMES+r")(?:\s+[-–—]\s+|\s+|$)",re.I)
_PROTECTED = re.compile(r"\b(?:balance|account|iban|card number|reference|phone|fee|үлдэгдэл|данс\w*|шимтгэл|дугаар|утас)\b",re.I)
_UNIT_VALUE = re.compile(r"^(?:[+\-−]?\s*"+_MNT+r"\s*[\d., ]+|[+\-−]?\s*[\d., ]+\s*"+_MNT+r")$",re.I)


def _parts(line):
    markers = list(_INLINE.finditer(line))
    if markers:
        if markers[0].start():
            yield "",line[:markers[0].start()].strip(" |,;")
        for i,m in enumerate(markers):
            end = markers[i+1].start() if i+1<len(markers) else len(line)
            yield _LABELS[m[1].casefold()],line[m.end():end].strip(" |,;")
        return
    match = _PREFIX.match(line)
    if match:
        key = _LABELS[match[1].casefold()]
        value = line[match.end():].strip()
        # Do not read strings like "income tax" or "transfer to..." as a
        # transaction amount or a recipient.
        if key in ("out","in","amount","total") and value and not re.search(r"\d",value):
            yield "",line
        else:
            yield key,value
    else:
        yield "",line


def parse_text(text):
    """Read labelled receipt text, or pasted statement rows with a named header."""
    srv.check(isinstance(text,str) and len(text)<=sheetread.MAX_BYTES and "\x00" not in text,
              "Choose a smaller, readable text document.")
    if not text.strip():
        return []
    lines=text.replace("\r\n","\n").replace("\r","\n").replace("\f","\n\f\n").split("\n")
    srv.check(len(lines)<=12000 and all(len(v)<=8192 for v in lines),"Upload fewer receipt pages at a time.")
    for index,line in enumerate(lines[:20]):
        for delimiter in ("\t",";",","):
            if delimiter not in line:
                continue
            labels=[_header(v) for v in line.split(delimiter)]
            if any(k in labels for k in ("out","amount","in")) and any(k in labels for k in ("date","detail","payee")):
                raw="\n".join(lines[index:]).encode()
                name="statement.tsv" if delimiter=="\t" else "statement.csv"
                return parse_sheet({"file":{"name":name,"data":base64.b64encode(raw).decode()}})
    output=[]
    fields={}
    pending=""
    boundary=False

    def push():
        if any(fields.get(key) for key in ("amount","out","in","total","payee","detail","reference")):
            output.append(_proposal(fields))
        fields.clear()

    for raw in lines:
        if raw=="\f":
            push()
            pending=""
            boundary=False
            continue
        line=_clean(raw)
        if not line:
            boundary=True
            continue
        # A numbered document title is a boundary, never a monetary field.
        if re.fullmatch(r"(?:payment (?:slip|receipt|confirmation|advice)|төлбөрийн баримт|гүйлгээний баримт)"
                        r"(?:\s*(?:no\.?|number|#|№)?\s*[:.\-]?\s*[A-Z0-9_\-]+)?",line,re.I):
            push()
            pending=""
            boundary=False
            continue
        for label,value in _parts(line):
            if not label and pending:
                label=pending
            pending=""
            if label and not value:
                pending=label
                if label in ("out","in"):
                    fields.setdefault("direction",[]).append("debit" if label=="out" else "credit")
                continue
            if label=="skip" or not value:
                continue
            if not label:
                if _PROTECTED.search(value):
                    continue
                if _date(value):
                    label="date"
                elif _UNIT_VALUE.fullmatch(value):
                    label="amount"
                elif _direction(value):
                    label="direction"
                else:
                    continue
            has_amount=any(fields.get(k) for k in ("out","in","amount","total"))
            if has_amount and label in fields and (
                    label=="date" or label=="reference" and value!=fields[label][0] or
                    boundary and label in ("payee","amount","in","out")):
                push()
            boundary=False
            fields.setdefault(label,[]).append(value)
    push()
    return _finish(output)

