#!/usr/bin/env python3
"""Oyudent CEO. Python 3.9+ with no third-party runtime dependencies."""
import argparse
import base64
import collections
import contextlib
import datetime as dt
from decimal import Decimal, ROUND_HALF_UP, localcontext
import errno
import hashlib
import hmac
import http.client
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
import sqlite3
import ssl
import sys
import threading
import time
from urllib.parse import parse_qs, unquote, urlsplit
import uuid
import importlib
import tempfile

if __name__ == "__main__":
    sys.modules["server"] = sys.modules[__name__]
    sys.path.insert(0, str(Path(__file__).resolve().parent))

MODULES = ("strategy", "payroll", "feedback", "executive", "mindmap", "workflow", "forms", "hr", "timesheets", "time_requests", "budgetimport", "versions", "roster", "staffwork", "exchange", "monthly", "social", "agents", "coursebudget", "travel", "recap", "bank", "todos")
SHARED_MODULES = ("strategy","mindmap","workflow","hr","timesheets","time_requests","budgetimport","monthly","todos")
PUBLIC_ACTIONS = {"respond.info":"forms","respond.submit":"forms","survey.info":"feedback","survey.submit":"feedback"}
GUEST_PATHS = frozenset(("/survey.html","/survey.js","/feedback.css","/respond.html","/respond.js","/forms.css","/favicon.svg"))
PRIVATE_NETS = tuple(ipaddress.ip_network(n) for n in ("192.168.0.0/16","10.0.0.0/8","172.16.0.0/12"))

PUBLIC = Path(__file__).resolve().parent / "public"
KDF_ROUNDS = 600_000
SESSION_SECONDS = 12 * 3600
INVITE_SECONDS = 7 * 24 * 3600
MAX_BODY = 5 * 1024 * 1024
MAX_TRANSFER = 25 * 1024 * 1024
TRANSFER_ACTIONS = frozenset(("exchange.accept", "exchange.preview", "exchange.apply"))
MAX_RECEIPT = 3 * 1024 * 1024
SAFE_INT = 9007199254740991
SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, dept TEXT NOT NULL,
    admin INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
    salt BLOB NOT NULL, verifier BLOB NOT NULL, rounds INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS active_accounts ON accounts(email) WHERE active=1;
CREATE UNIQUE INDEX IF NOT EXISTS single_owner ON accounts(admin) WHERE admin=1;
CREATE TABLE IF NOT EXISTS sessions (
    digest BLOB PRIMARY KEY, user_id TEXT NOT NULL REFERENCES accounts(id),
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invites (
    id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, dept TEXT NOT NULL,
    digest BLOB NOT NULL UNIQUE, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY, dept TEXT NOT NULL, total INTEGER NOT NULL,
    data TEXT NOT NULL, created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS budget_department ON budgets(dept, created);
CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY, budget_id TEXT NOT NULL REFERENCES budgets(id),
    mime TEXT, content BLOB
);
CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES accounts(id),
    action TEXT NOT NULL, object_id TEXT NOT NULL, metadata TEXT NOT NULL
);
"""


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def dump(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False)


def digest(s):
    return hashlib.sha256(s.encode("utf-8")).digest()


@contextlib.contextmanager
def database(file, write=False):
    db = sqlite3.connect(str(file), timeout=12)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    try:
        with db:
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
    finally:
        db.close()


def _workspace_kind(db):
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='workspace_kind'").fetchone():
        row = db.execute("SELECT kind FROM workspace_kind WHERE id=1").fetchone()
        if not row or row[0] not in ("ceo","manager","personal"):
            raise ValueError("Missing or invalid workspace marker.")
        return row[0]
    # Older releases were exclusively CEO workspaces.
    return "ceo" if db.execute("SELECT 1 FROM sqlite_master WHERE type='table'").fetchone() else None


def is_manager(db):
    return _workspace_kind(db) == "manager"


def is_personal(db):
    return _workspace_kind(db) == "personal"


def _check_workspace(db, manager, personal=False):
    if manager and personal:
        raise ValueError("The local and manager workspaces must stay separate.")
    mode = "personal" if personal else ("manager" if manager else "ceo")
    kind = _workspace_kind(db)
    if kind and kind != mode:
        raise ValueError("This data folder belongs to a different workspace. Use the matching launcher.")
    return mode


def initialize(path, manager=False, personal=False):
    data = Path(path).expanduser().resolve()
    if data == PUBLIC or PUBLIC in data.parents:
        raise ValueError("Data directory cannot be inside public.")
    data.mkdir(exist_ok=True, parents=True, mode=0o700)
    file = data / "oyudent.sqlite3"
    with contextlib.closing(sqlite3.connect(str(file))) as db:
        import versions
        _check_workspace(db,manager,personal)
        versions.backup_before_upgrade(db,data)
        with db:
            db.execute("BEGIN IMMEDIATE")
            mode = _check_workspace(db,manager,personal)
            db.execute("""CREATE TABLE IF NOT EXISTS workspace_kind (
                id INTEGER PRIMARY KEY CHECK(id=1), kind TEXT NOT NULL CHECK(kind IN ('ceo','manager','personal')))""")
            db.execute("INSERT OR IGNORE INTO workspace_kind VALUES(1,?)",(mode,))
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(SCHEMA)
        for module in MODULES:
            db.executescript(importlib.import_module(module).SCHEMA)
        with db:
            if personal:
                # This synthetic local identity only exists in a new, explicitly marked
                # database. Never auto-sign in to a protected CEO or manager database.
                db.execute("BEGIN IMMEDIATE")
                if not has_owner(db):
                    db.execute("""INSERT INTO accounts(id,name,email,dept,admin,salt,verifier,rounds)
                               VALUES(?,?,?,?,1,?,?,?)""",
                               (str(uuid.uuid4()),"Local CEO","owner@localhost.invalid","Management",
                                secrets.token_bytes(16),secrets.token_bytes(32),KDF_ROUNDS))
            versions.baseline(db)
    return file


class Problem(Exception):
    def __init__(self, message, status=400):
        self.status = status
        super().__init__(message)


def check(condition, message="Invalid request.", status=400):
    if not condition:
        raise Problem(message, status)


def obj(value):
    check(isinstance(value, dict), "Expected an object.")
    return value


def field(d, key, required=True, limit=240):
    value = d.get(key, "")
    check(isinstance(value, str), f"Invalid {key}.")
    value = value.strip()
    check(not required or value, f"Enter {key}.")
    check(len(value) <= limit and "\x00" not in value, f"Check {key} (maximum {limit} characters).")
    value.encode("utf-8")
    return value


def uid(d, key="id"):
    value = field(d, key)
    try:
        check(str(uuid.UUID(value)) == value.lower(), f"Invalid {key}.")
    except ValueError:
        raise Problem(f"Invalid {key}.")
    return value.lower()


def date_field(d):
    value = field(d, "date")
    try:
        check(dt.date.fromisoformat(value).isoformat() == value, "Use YYYY-MM-DD.")
    except ValueError:
        raise Problem("Use a valid date in YYYY-MM-DD format.")
    return value


def email_field(d):
    value = field(d, "email", limit=254).lower()
    check(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value), "Use a valid email address.")
    return value


def amount(d, key, low=0, high=SAFE_INT):
    value = d.get(key)
    check(type(value) in (int, float) and low <= value <= high and int(value) == value,
          f"Invalid {key}. Enter a whole number from {low:,} to {high:,}.")
    return int(value)


def number(d, key, digits, zero=False):
    value = d.get(key)
    check(type(value) in (int, float) and 0 <= value <= SAFE_INT and (value > 0 or zero),
          f"Invalid {key}.")
    check(Decimal(str(value)).normalize().as_tuple().exponent >= -digits,
          f"Use at most {digits} decimal places for {key}.")
    return value


def validate_plan(p):
    obj(p)
    result = {k: field(p, k) for k in ("dept", "title", "kind", "goal")}
    result.update(date=date_field(p), purpose=field(p, "purpose", limit=4000),
                  benefit=field(p, "benefit", False, 4000), location=field(p, "location", False),
                  overseas=p.get("overseas"), days=amount(p, "days", 1))
    check(type(result["overseas"]) is bool, "Invalid overseas setting.")
    check(result["kind"] in ("course", "event", "general"), "Invalid request type.")
    check(result["goal"] in ("cash", "connections", "both", "operations"), "Invalid goal.")
    for k in ("paid", "free", "fee", "targets"):
        result[k] = amount(p, k)
    check(result["paid"] * result["fee"] <= SAFE_INT, "Expected revenue is too large.")
    if result["kind"] != "general":
        check(result["paid"] + result["free"] > 0, "Enter the expected attendance.")
    if result["goal"] in ("connections", "both"):
        check(result["targets"] > 0 and result["benefit"], "Enter a contact target and expected benefit.")
    rows = p.get("lines")
    check(isinstance(rows, list) and 1 <= len(rows) <= 60, "Include 1 to 60 expenses.")
    total, result["lines"] = 0, []
    for row in rows:
        obj(row)
        line = {k: field(row, k) for k in ("category", "name", "currency")}
        check(line["category"] in ("teacher", "staff", "food", "flight", "hotel", "materials",
                                    "venue", "transport", "other"), "Invalid category.")
        check(line["currency"] in ("MNT", "USD", "EUR", "CNY", "JPY", "KRW"), "Invalid currency.")
        line.update(qty=number(row, "qty", 2), factor=number(row, "factor", 2),
                    price=number(row, "price", 2, True), fx=number(row, "fx", 4))
        check(line["currency"] != "MNT" or line["fx"] == 1, "Use an exchange rate of 1 for MNT.")
        with localcontext() as ctx:
            ctx.prec = 80
            cost = Decimal(1)
            for k in ("qty", "factor", "price", "fx"):
                cost *= Decimal(str(line[k]))
            total += int(cost.to_integral_value(rounding=ROUND_HALF_UP))
        result["lines"].append(line)
    check(0 < total <= SAFE_INT, "Enter a positive budget in MNT within the supported range.")
    return result, total


def receipt(value):
    if value is None or value == "":
        return None, None
    check(isinstance(value, str), "Use a JPG, PNG or PDF receipt.")
    head, _, body = value.partition(",")
    signature = {"image/png": b"\x89PNG\r\n\x1a\n", "image/jpeg": b"\xff\xd8\xff", "application/pdf": b"%PDF-"}
    mime = next((k for k in signature if head == "data:" + k + ";base64"), None)
    check(mime, "Use a JPG, PNG or PDF receipt.")
    try:
        content = base64.b64decode(body, validate=True)
    except ValueError:
        raise Problem("Invalid receipt encoding.")
    check(len(content) <= MAX_RECEIPT, "Receipt must be no larger than 3 MB.")
    check(content.startswith(signature[mime]), "Receipt does not match its file type.")
    return mime, content


def audit(db, user, action, object_id, data=None):
    db.execute("INSERT INTO audit(at,user_id,action,object_id,metadata) VALUES(?,?,?,?,?)",
               (now(), user["id"], action, object_id, dump(data or {})))


class RateLimit:
    """Sliding ten-minute windows for password checks, including failed invite attempts."""
    def __init__(self, address_limit=40, identity_limit=10):
        self.lock = threading.Lock()
        self.address_limit = address_limit
        self.identity_limit = identity_limit
        self.events = collections.defaultdict(collections.deque)

    def take(self, address, email):
        with self.lock:
            stamp = time.monotonic()
            for key in list(self.events.keys()):
                q = self.events[key]
                while q and q[0] <= stamp - 600:
                    q.popleft()
                if not q:
                    del self.events[key]
            keys = [("ip:" + address, self.address_limit), ("email:" + email, self.identity_limit)]
            for key, limit in keys:
                check(len(self.events.get(key, ())) < limit, "Too many attempts. Try again later.", 429)
            for key, _ in keys:
                self.events[key].append(stamp)

    def success(self, email):
        with self.lock:
            self.events.pop("email:" + email, None)


def account(db, session):
    if not session:
        return None
    row = db.execute("""SELECT a.id, a.name, a.email, a.dept, a.admin
                         FROM accounts a JOIN sessions s ON s.user_id=a.id
                         WHERE a.active=1 AND s.digest=? AND s.expires>?""",
                     (digest(session), int(time.time()))).fetchone()
    if row:
        return {**dict(row), "admin": bool(row["admin"]), "manager": is_manager(db)}
    return None


def has_owner(db):
    return bool(db.execute("SELECT 1 FROM accounts WHERE admin=1").fetchone())


def sign_in(db, body, local):
    action = body["action"]
    manager = is_manager(db)
    if manager:
        check(local and action in ("setup","login"), "Sign in on the manager computer.",403)
    email = email_field(body)
    password = body.get("password")
    check(isinstance(password, str) and 10 <= len(password) <= 256, "Use a password of 10 to 256 characters.")
    epoch = int(time.time())
    if action == "login":
        row = db.execute("SELECT * FROM accounts WHERE email=? AND active=1", (email,)).fetchone()
        hashed = hashlib.pbkdf2_hmac("sha256", password.encode(), row["salt"] if row else secrets.token_bytes(16),
                                    row["rounds"] if row else KDF_ROUNDS)
        check(row and hmac.compare_digest(row["verifier"], hashed), "Incorrect email or password.", 401)
        user_id = row["id"]
    else:
        name = field(body, "name")
        linked = None
        if action == "setup":
            check(local, "Set up the owner on the server computer.", 403)
            check(not has_owner(db), "Owner already registered.", 409)
            dept = "Manager" if manager else "Management"
        else:
            invitation = db.execute("SELECT * FROM invites WHERE digest=? AND email=? AND expires>?",
                                    (digest(field(body, "code")), email, epoch)).fetchone()
            check(invitation, "Invalid, expired or previously used invitation.", 403)
            import hr
            linked = hr.claimed(db,invitation)
            dept = invitation["dept"]
            db.execute("DELETE FROM invites WHERE id=?", (invitation["id"],))
        user_id = linked["id"] if linked else str(uuid.uuid4())
        if linked:
            name = linked["name"]
        salt = secrets.token_bytes(16)
        verifier = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, KDF_ROUNDS)
        db.execute("INSERT INTO accounts(id,name,email,dept,admin,salt,verifier,rounds) VALUES(?,?,?,?,?,?,?,?)",
                   (user_id, name, email, dept, int(action == "setup"), salt, verifier, KDF_ROUNDS))
    audit(db, {"id": user_id}, action, user_id)
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires<=?", (epoch,))
    db.execute("INSERT INTO sessions VALUES(?,?,?)", (digest(token), user_id, epoch + SESSION_SECONDS))
    return token


def viewer_state(db, user, local, lan):
    result = {"mode": "local", "setup": local and not has_owner(db), "user": user,
              "members": [], "requests": [], "lan": ""}
    import versions
    result["personal"] = is_personal(db)
    result["manager"] = manager = is_manager(db)
    if manager:
        check(local, "Manager access is local only.",403)
    result["version"] = versions.VERSION
    if not user:
        return result
    if user["admin"]:
        result["lan"] = lan
        rows = db.execute("SELECT id,name,email,dept FROM accounts WHERE active=1 AND admin=0 ORDER BY dept,name")
        result["members"] = [{**dict(r), "pending": False} for r in rows]
        rows = db.execute("SELECT id,email,dept FROM invites WHERE expires>? ORDER BY dept,email", (int(time.time()),))
        result["members"].extend({**dict(r), "pending": True, "name": ""} for r in rows)
        rows = db.execute("SELECT data FROM budgets ORDER BY created DESC")
    else:
        rows = db.execute("SELECT data FROM budgets WHERE dept=? ORDER BY created DESC", (user["dept"],))
    result["requests"] = [json.loads(r["data"]) for r in rows]
    result["people"] = [{**dict(r), "admin": bool(r["admin"])} for r in db.execute(
        "SELECT id,name,dept,admin FROM accounts WHERE active=1 ORDER BY admin DESC,name")]
    for module in MODULES:
        if manager and module not in ("hr","timesheets","budgetimport","staffwork","exchange"):
            result[module] = {}
        else:
            result[module] = importlib.import_module(module).state(db, user) if user["admin"] or module in SHARED_MODULES else {}
    result["todoTopics"] = not manager
    if manager:
        result["people"] = []
        result["members"] = []
        # A starter includes recorded expenses but no copies of existing attachments.
        receipts = {row[0] for row in db.execute("SELECT id FROM expenses WHERE content IS NOT NULL")}
        for request in result["requests"]:
            for expense in request["expenses"]:
                expense["receipt"] = expense["id"] in receipts
        result["hr"]["records"] = [r for r in result["hr"]["records"] if r["person"]!=user["id"]]
        import exchange
        exchange.decorate(db,result)
    return result


def require_owner(user):
    check(user["admin"], "Only the owner can do this.", 403)


def operate(db, user, body):
    action = field(body, "action")
    if is_manager(db):
        check(user,"Please sign in.",401)
        require_owner(user)
        import exchange
        exchange.guard(db,user,body)
    if action in PUBLIC_ACTIONS:
        return importlib.import_module(PUBLIC_ACTIONS[action]).operate(db, None, body)
    check(user, "Please sign in.", 401)
    import versions
    versions.track(db,user,action)
    module = action.split(".", 1)[0]
    if module in MODULES:
        if module not in SHARED_MODULES:
            require_owner(user)
        result = importlib.import_module(module).operate(db, user, body)
        identifier = str(result.get("id") or body.get("id") or "")
        if action not in ("time_requests.detail","time_requests.preview","exchange.preview","versions.list","versions.detail","monthly.period","timesheets.history","timesheets.preview","payroll.attendancePreview","budgetimport.preview","roster.preview"):
            audit(db, user, action, identifier if re.fullmatch("[0-9a-f-]{36}", identifier) else "")
        return result
    if action == "invite":
        require_owner(user)
        email, dept = email_field(body), field(body, "dept")
        epoch = int(time.time())
        db.execute("DELETE FROM invites WHERE expires<=?", (epoch,))
        check(not db.execute("SELECT id FROM accounts WHERE email=? AND active=1", (email,)).fetchone(),
              "That email is already active.", 409)
        check(not db.execute("SELECT id FROM invites WHERE email=?", (email,)).fetchone(),
              "Remove the pending invitation before creating a new one.", 409)
        code, identifier = secrets.token_urlsafe(18), str(uuid.uuid4())
        db.execute("INSERT INTO invites VALUES(?,?,?,?,?)", (identifier, email, dept, digest(code), epoch + INVITE_SECONDS))
        audit(db, user, action, identifier, {"email": email, "dept": dept})
        return {"code": code}
    identifier = uid(body)
    if action == "remove":
        require_owner(user)
        if not db.execute("DELETE FROM invites WHERE id=?", (identifier,)).rowcount:
            check(db.execute("UPDATE accounts SET active=0 WHERE id=? AND active=1 AND admin=0", (identifier,)).rowcount,
                  "No matching department member.", 404)
            db.execute("DELETE FROM sessions WHERE user_id=?", (identifier,))
        audit(db, user, action, identifier)
        return {}
    if action == "submit":
        plan, total = validate_plan(body.get("plan"))
        check(user["admin"] or user["dept"] == plan["dept"], "Choose your own department.", 403)
        request = dict(id=identifier, plan=plan, created=now(), by=user["name"], status="pending",
                       approved=0, decision="", reviewed="", expenses=[], result=None)
        db.execute("INSERT INTO budgets VALUES (?,?,?,?,?)", (identifier, plan["dept"], total, dump(request), request["created"]))
        audit(db, user, action, identifier, {"total": total})
        return {}
    row = db.execute("SELECT * FROM budgets WHERE id=?", (identifier,)).fetchone()
    check(row and (user["admin"] or row["dept"] == user["dept"]), "Request not found.", 404)
    budget = json.loads(row["data"])
    old = budget["status"]
    if action == "decide":
        require_owner(user)
        check(old == "pending", "This request has already been reviewed.", 409)
        status = field(body, "status")
        check(status in ("approved", "rejected"), "Choose approved or rejected.")
        approved = amount(body, "approved", 1, row["total"]) if status == "approved" else 0
        details = dict(status=status, approved=approved, decision=field(body, "decision", status == "rejected", 4000),
                       reviewed=now())
        budget.update(details)
    elif action == "reopen":
        require_owner(user)
        check(old == "closed", "Only a closed request can be reopened.", 409)
        details = {"priorResult": budget["result"]}
        budget.update(result=None, status="approved")
    else:
        check(old == "approved", "An open, approved request is required.", 409)
        if action == "spend":
            e = obj(body.get("expense"))
            expense_id = uid(e)
            line = amount(e, "line", -1, len(budget["plan"]["lines"]) - 1)
            mime, content = receipt(e.get("receipt"))
            added = dict(id=expense_id, line=line, amount=amount(e, "amount", 1), date=date_field(e),
                         detail=field(e, "detail", limit=4000), payee=field(e, "payee"),
                         receipt=bool(mime), by=user["name"], void="")
            check(sum(x["amount"] for x in budget["expenses"] if not x["void"]) + added["amount"] <= SAFE_INT,
                  "Combined spending is too large.")
            db.execute("INSERT INTO expenses VALUES(?,?,?,?)", (expense_id, identifier, mime, content))
            budget["expenses"].append(added)
            details = {"expenseId": expense_id, "amount": added["amount"]}
        elif action == "void":
            require_owner(user)
            expense_id = uid(body, "expenseId")
            item = next((e for e in budget["expenses"] if e["id"] == expense_id), None)
            check(item, "Expense not found.", 404)
            check(not item["void"], "Expense already voided.", 409)
            item["void"] = field(body, "reason", limit=4000)
            details = {"expenseId": expense_id, "reason": item["void"]}
        elif action == "close":
            result = obj(body.get("result"))
            details = {k: amount(result, k) for k in ("paid", "free", "revenue", "contacts")}
            details["notes"] = field(result, "notes", limit=4000)
            budget.update(status="closed", result=details)
        else:
            raise Problem("Unknown action.")
    db.execute("UPDATE budgets SET data=? WHERE id=?", (dump(budget), identifier))
    audit(db, user, action, identifier, details)
    return {}


def authority(host, port, tls):
    return host if port == (443 if tls else 80) else f"{host}:{port}"


class Handler(BaseHTTPRequestHandler):
    server_version = "Oyudent"
    sys_version = ""
    timeout = 20

    def log_message(self, fmt, *args):
        # No URL queries, passwords, invite codes, receipt IDs or names in HTTP logs.
        pass

    def reply(self, status, body, mime="application/json; charset=utf-8", cookie=None, filename=None):
        if not isinstance(body, bytes):
            body = dump(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        if hasattr(self, "live_revision"):
            self.send_header("X-Oyudent-Revision", self.live_revision)
        if getattr(self.server, "default_personal", False) and self.path == "/" and status == 200:
            import versions
            self.send_header("X-Oyudent-Version", versions.VERSION)
            self.send_header("X-Oyudent-Workspace", "local-live" if getattr(self.server,"live",False) else "local-default")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; "
                         "frame-ancestors 'self'; frame-src 'self'; base-uri 'none'; form-action 'self'")
        if filename:
            disp = "attachment" if mime == "application/pdf" or filename.endswith(".xlsx") else "inline"
            self.send_header("Content-Disposition", f'{disp}; filename="{filename}"')
        if cookie is not None:
            secure = "; Secure" if self.server.tls else ""
            age = SESSION_SECONDS if cookie else 0
            self.send_header("Set-Cookie", f"{self.cookie_name}={cookie}; Path=/; Max-Age={age}; HttpOnly; SameSite=Strict{secure}")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def request_context(self):
        host = self.headers.get("Host", "").lower()
        port, tls = self.server.server_port, self.server.tls
        local_names = {authority(h, port, tls) for h in ("localhost", "127.0.0.1")}
        ip = ipaddress.ip_address(self.client_address[0])
        self.local = ip.is_loopback and host in local_names
        lan_names = {authority(self.connection.getsockname()[0], port, tls)}
        if self.server.dns:
            lan_names.add(authority(self.server.dns, port, tls))
        check(len(self.headers.get_all("Host", [])) == 1 and
              (self.local or (self.server.lan and host in lan_names)), "Invalid Host.", 403)
        if getattr(self.server, "personal", False):
            check(self.local and not self.server.lan, "Local computer only.", 403)
            if self.path.startswith("/api/"):
                check(self.headers.get("Sec-Fetch-Site", "same-origin") in ("same-origin","none"),
                      "Use the local workspace.", 403)
        if getattr(self.server,"manager",False):
            check(self.local, "Manager access is local only.",403)
        self.guest = bool(getattr(self.server,"surveys_only",False) and not self.local)
        if self.guest:
            check(ip.is_loopback or any(ip in net for net in PRIVATE_NETS),"Private Wi-Fi only.",403)
        expected = ("https://" if tls else "http://") + host
        origins = self.headers.get_all("Origin", [])
        if origins or self.command == "POST":
            check(origins == [expected], "Use a same-origin request.", 403)
        if self.command == "POST":
            check(self.headers.get("Sec-Fetch-Site", "same-origin") == "same-origin",
                  "Use a same-origin request.", 403)
        self.cookie_name = ("__Host-" if tls else "") + "oyudent_budget_" + str(port)
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except CookieError:
            pass
        self.session = jar[self.cookie_name].value if self.cookie_name in jar else ""
        url = urlsplit(self.path)
        check(not url.netloc and not url.scheme and url.path.startswith("/"))
        if self.guest:
            self.session = ""
            if url.path=="/" and self.command in ("GET","HEAD"):
                url = url._replace(path="/guest.html")
            else:
                check((self.command=="POST" and url.path=="/api/action") or
                      (self.command in ("GET","HEAD") and url.path in GUEST_PATHS),
                      "Use the survey link. Management access is local only.",403)
        return url

    def viewer(self, db):
        if not getattr(self.server, "personal", False):
            return account(db, self.session)
        check(self.local and not self.server.lan and is_personal(db),
              "This workspace can only open on the host computer.", 403)
        row = db.execute("SELECT id,name,email,dept FROM accounts WHERE active=1 AND admin=1").fetchone()
        check(row, "The local owner is missing.", 409)
        return dict(row, admin=True, manager=False)

    def expected_revision(self, db):
        revision = db.execute("SELECT COALESCE(MAX(id),0) FROM audit").fetchone()[0]
        headers = self.headers.get_all("X-Oyudent-Revision", [])
        if headers:
            check(len(headers) == 1 and re.fullmatch("[0-9]{1,19}", headers[0]),
                  "Invalid workspace revision.")
            check(headers[0] == str(revision),
                  "Another computer saved changes. Copy your edits, refresh and compare before saving.", 409)
        return revision

    def get(self, url):
        if url.path == "/api/state":
            demo = getattr(self.server, "demo_token", "") if self.local else ""
            with database(self.server.db_file) as db:
                user = self.viewer(db)
                if demo and not user:
                    self.session = demo
                    user = account(db,demo)
                result = viewer_state(db, user, self.local, self.server.lan_url)
                if getattr(self.server, "live", False) and user and user["admin"]:
                    result["workspaceRev"] = db.execute("SELECT COALESCE(MAX(id),0) FROM audit").fetchone()[0]
            result["demo"] = bool(demo)
            result["live"] = bool(getattr(self.server, "live", False))
            if user and user["admin"]:
                result["link"] = bool(getattr(self, "link_owner", False))
                result["computersAvailable"] = bool(result["live"] and (self.local or result["link"]) and
                    getattr(self.server, "computers", None) and not self.server.lan and result["personal"])
                result["linkAvailable"] = bool(result["computersAvailable"] and self.local and not result["link"]
                                               and getattr(self.server, "link_service", None))
                result["backupsAvailable"] = bool(self.local and not result["link"] and result["personal"]
                    and result["live"] and not self.server.lan and getattr(self.server, "backups", None))
                result["workerAccess"] = bool(self.local and getattr(self.server, "worker_access", None))
                result["surveyUrls"] = getattr(self.server,"survey_urls",[]) or ([self.server.lan_url] if self.server.lan_url else [])
                result["surveyOnly"] = bool(getattr(self.server,"surveys_only",False))
            self.reply(200, result, cookie=demo if demo and self.session == demo else None)
        elif url.path == "/api/revision":
            check(getattr(self.server, "live", False) and not self.server.lan and
                  (self.local or getattr(self, "link_owner", False)), "Live workspace only.", 403)
            with database(self.server.db_file) as db:
                owner = self.viewer(db)
                check(owner and owner["admin"] and is_personal(db), "Live owner only.", 403)
                rev = db.execute("SELECT COALESCE(MAX(id),0) FROM audit").fetchone()[0]
            self.reply(200, {"workspaceRev": rev})
        elif url.path == "/api/time-requests":
            import time_requests
            with database(self.server.db_file) as db:
                user = self.viewer(db)
                check(user and user["admin"] and not is_manager(db), "Owner access only.", 403)
                result = time_requests.state(db, user)
                if getattr(self.server, "live", False):
                    result["workspaceRev"] = db.execute("SELECT COALESCE(MAX(id),0) FROM audit").fetchone()[0]
            self.reply(200, result)
        elif url.path == "/api/payroll.xlsx":
            import salary_excel
            query = parse_qs(url.query, max_num_fields=4)
            with database(self.server.db_file) as db:
                user = self.viewer(db)
                check(user, "Please sign in.", 401)
                require_owner(user)
                check(not is_manager(db), "CEO workspace only.", 403)
                period = query.get("period", [""])[0]
                report = salary_excel.export(db, period, query.get("employee", [""])[0],
                                             query.get("status", ["all"])[0])
            self.reply(200, report, salary_excel.MIME, filename="Tsalin "+period.replace("-", ".")+".xlsx")
        elif url.path == "/api/receipt":
            q = parse_qs(url.query, max_num_fields=4)
            exp_id = uid({"id": q.get("id", [""])[0]})
            with database(self.server.db_file) as db:
                user = self.viewer(db)
                check(user, "Please sign in.", 401)
                row = db.execute("""SELECT e.mime, e.content FROM expenses e
                    JOIN budgets b ON b.id=e.budget_id WHERE e.id=? AND e.content IS NOT NULL
                    AND (?=1 OR b.dept=?)""", (exp_id, int(user["admin"]), user["dept"])).fetchone()
                check(row, "Receipt not found.", 404)
            ext = {"image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf"}[row["mime"]]
            self.reply(200, row["content"], row["mime"], filename=f"receipt-{exp_id}.{ext}")
        else:
            types = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
                     ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
                     ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
                     ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2"}
            rel = unquote(url.path[1:]) or "index.html"
            check(re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_./-]*", rel) and ".." not in rel, "Not found.", 404)
            if getattr(self.server,"manager",False) and rel.endswith(".html"):
                check(rel=="index.html","Use the manager workspace.",403)
            f = (PUBLIC / rel).resolve()
            check(PUBLIC in f.parents and f.suffix in types and (f.suffix != ".html" or rel in ("index.html", "survey.html", "budget.html", "respond.html", "guest.html"))
                  and f.is_file(), "Not found.", 404)
            self.reply(200, f.read_bytes(), types[f.suffix])

    def post(self, url):
        transfer = url.path == "/api/transfer"
        check(transfer or url.path == "/api/action", "Not found.", 404)
        if transfer:
            with database(self.server.db_file) as db:
                user = self.viewer(db)
                check(user, "Please sign in.",401)
                require_owner(user)
        check(self.headers.get_content_type() == "application/json", "Expected JSON.", 415)
        check("Transfer-Encoding" not in self.headers and len(self.headers.get_all("Content-Length", [])) == 1,
              "Content length required.", 411)
        size = int(self.headers["Content-Length"])
        check(0 < size <= (MAX_TRANSFER if transfer else MAX_BODY), "Upload is too large or empty.", 413)
        raw = self.rfile.read(size)
        check(len(raw) == size, "Incomplete request.")
        body = obj(json.loads(raw.decode("utf-8")))
        action = body["action"] = field(body, "action")
        if getattr(self.server, "personal", False):
            check(action not in ("setup","login","logout","join","invite","hr.invite","remove"),
                  "Account management is disabled in this local workspace.",403)
        if transfer:
            check(action in TRANSFER_ACTIONS,"Unrecognized transfer action.",400)
        else:
            check(action not in TRANSFER_ACTIONS,"Use the transfer endpoint.",400)
        if getattr(self,"guest",False):
            check(action in PUBLIC_ACTIONS,"Only survey responses are available.",403)
        if action.startswith("backup."):
            backups = getattr(self.server, "backups", None)
            check(backups and self.local and not getattr(self, "link_owner", False) and
                  getattr(self.server, "live", False) and getattr(self.server, "personal", False)
                  and not self.server.lan, "Backups are available on the Live host only.", 403)
            with database(self.server.db_file) as db:
                current = self.viewer(db)
                check(current and is_personal(db), "Live owner only.", 403)
                require_owner(current)
            link = getattr(self.server, "link_service", None)
            workers = getattr(self.server, "worker_access", None)
            with contextlib.ExitStack() as guard:
                if action == "backup.restore":
                    # Prevent this host from enabling either sharing route mid-restore.
                    if link:
                        guard.enter_context(link.lock)
                    if workers:
                        guard.enter_context(workers.lock)
                    check(not (workers and workers.listener) and not (link and link.gateway),
                          "Stop private sharing and worker access before restoring.", 409)
                result = backups.manage(body)
                result["workerSharing"] = bool(workers and workers.listener)
                result["privateSharing"] = bool(link and link.gateway)
            self.reply(200, result)
            return
        if action.startswith("link."):
            link = getattr(self.server, "link_service", None)
            check(link and self.local and not getattr(self, "link_owner", False) and
                  getattr(self.server, "live", False) and getattr(self.server, "personal", False)
                  and not self.server.lan, "Manage private sharing on the Live Mac.", 403)
            with database(self.server.db_file) as db:
                current = self.viewer(db)
                check(current and is_personal(db), "Live owner only.", 403)
                require_owner(current)
            self.reply(200, link.manage(body))
            return
        if action.startswith("computers."):
            computers = getattr(self.server, "computers", None)
            remote = bool(getattr(self, "link_owner", False))
            check((self.local or remote) and getattr(self.server, "live", False) and computers
                  and getattr(self.server, "personal", False) and not self.server.lan,
                  "Open Computers on the Live host.", 403)
            with database(self.server.db_file) as db:
                current = self.viewer(db)
                check(current and is_personal(db), "This action needs the local Live owner.", 403)
                require_owner(current)
            self.reply(200, computers.manage(body, remote=remote))
            return
        if action.startswith("workers."):
            access = getattr(self.server, "worker_access", None)
            check(self.local and access, "Manage worker access on the host computer.", 403)
            with database(self.server.db_file) as db:
                current = self.viewer(db)
                check(current, "Please sign in.", 401)
                require_owner(current)
                check(not is_manager(db), "CEO workspace only.", 403)
            self.reply(200, access.manage(body))
            return
        if action == "bank.preview":
            # OCR may take seconds. Never hold a write transaction during extraction.
            import bank
            with database(self.server.db_file) as db:
                user = self.viewer(db)
                check(user, "Please sign in.", 401)
                require_owner(user)
                check(not is_manager(db), "CEO workspace only.", 403)
            result = bank.preview(body)
            with database(self.server.db_file) as db:
                current = self.viewer(db)
                check(current and current["id"] == user["id"], "Please sign in again.",401)
                require_owner(current)
            self.reply(200,result)
            return
        if action == "agents.generate":
            import agents
            # Keep the local model call outside the transaction so work can continue.
            with database(self.server.db_file) as db:
                check(not is_manager(db), "CEO workspace only.", 403)
                user = self.viewer(db)
                check(user, "Please sign in.", 401)
                require_owner(user)
                payload = agents.prepare(db, user, body)
            try:
                answer = agents.generate(payload)
            except ValueError as exc:
                raise Problem(str(exc), 422)
            with database(self.server.db_file, write=True) as db:
                current = self.viewer(db)
                check(current and current["id"] == user["id"], "Please sign in again.", 401)
                require_owner(current)
                check(not is_manager(db), "CEO workspace only.", 403)
                live = getattr(self.server, "live", False)
                if live:
                    before = self.expected_revision(db)
                result = agents.finish(db, current, body, answer)
                if live:
                    audit(db, current, action, str(result.get("id", "")))
                    after = db.execute("SELECT MAX(id) FROM audit").fetchone()[0]
                    self.live_revision = f"{before}/{after}"
            self.reply(200, result)
            return
        if action in ("ollama.models","ollama.ask","agents.models"):
            with database(self.server.db_file) as db:
                check(not is_manager(db),"Local AI is only available in the CEO workspace.",403)
                user = self.viewer(db)
                check(user,"Please sign in.",401)
                require_owner(user)
            import local_ollama
            try:
                if action=="agents.models":
                    import agents
                    answer = {"ok":True, **agents.available_models()}
                elif action=="ollama.models":
                    answer = {"models":local_ollama.models()}
                else:
                    answer = {"answer":local_ollama.ask(body.get("report"),field(body,"model"),
                                                       field(body,"question",limit=1200))}
            except ValueError as exc:
                raise Problem(str(exc),422)
            self.reply(200,answer)
            return
        auth = action in ("setup", "login", "join")
        if auth:
            self.server.limits.take(self.client_address[0], email_field(body))
        response, cookie = {"ok": True}, None
        with database(self.server.db_file, write=True) as db:
            if auth:
                cookie = sign_in(db, body, self.local)
                if self.session:
                    db.execute("DELETE FROM sessions WHERE digest=?", (digest(self.session),))
            elif action == "logout":
                db.execute("DELETE FROM sessions WHERE digest=?", (digest(self.session),))
                cookie = ""
            else:
                live = getattr(self.server, "live", False)
                if live:
                    before = self.expected_revision(db)
                user = self.viewer(db)
                response.update(operate(db, user, body))
                if live:
                    if action in ("respond.submit", "survey.submit"):
                        audit(db, user, action, "", {"source": "response"})
                    after = db.execute("SELECT COALESCE(MAX(id),0) FROM audit").fetchone()[0]
                    self.live_revision = f"{before}/{after}"
                if is_manager(db):
                    import exchange
                    exchange.check_capacity(db,action)
        if auth:
            self.server.limits.success(email_field(body))
        self.reply(200, response, cookie=cookie)

    def dispatch(self):
        try:
            url = self.request_context()
            if self.command in ("GET", "HEAD"):
                self.get(url)
            else:
                self.post(url)
        except Problem as error:
            self.reply(error.status, {"error": str(error)})
        except sqlite3.IntegrityError:
            self.reply(409, {"error": "Already recorded. Refresh to see the latest information."})
        except (ValueError, OverflowError, RecursionError):
            self.reply(400, {"error": "Invalid input. Check your entries."})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        except Exception as error:
            print(f"Request failed ({type(error).__name__}).", file=sys.stderr)
            self.reply(500, {"error": "Server error. Refresh to verify your changes."})

    do_POST = do_GET = do_HEAD = dispatch


def local_ips():
    result = set()
    def add(value):
        ip = ipaddress.ip_address(value)
        if ip.version == 4 and any(ip in net for net in PRIVATE_NETS):
            result.add(str(ip))

    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            add(info[4][0])
    except OSError:
        pass
    # Some Macs only resolve their computer name to loopback without mDNS.
    if not result and sys.platform == "darwin":
        import subprocess
        try:
            adapters = socket.if_nameindex()
        except OSError:
            adapters = []
        for _, adapter in adapters:
            if re.fullmatch(r"en[0-9]+", adapter):
                try:
                    ip = subprocess.check_output(["/usr/sbin/ipconfig", "getifaddr", adapter],
                                                 timeout=1, stderr=subprocess.DEVNULL, text=True)
                    add(ip.strip())
                except (OSError, ValueError, subprocess.SubprocessError):
                    pass
    return sorted(result)


def local_release(port, live=False):
    """Recognize our loopback launcher without requesting payroll or any other records."""
    try:
        with contextlib.closing(http.client.HTTPConnection("127.0.0.1", port, timeout=2)) as conn:
            conn.request("HEAD", "/")
            with conn.getresponse() as response:
                marker = "local-live" if live else "local-default"
                if response.status == 200 and response.getheader("X-Oyudent-Workspace") == marker:
                    return response.getheader("X-Oyudent-Version") or "legacy"
    except (OSError, http.client.HTTPException):
        pass
    return None


def reopen_local(port, live=False):
    """A second double-click should reopen the running default workspace."""
    import versions
    running = local_release(port, live)
    if not running or (live and running != versions.VERSION):
        return False
    import webbrowser
    return webbrowser.open(f"http://127.0.0.1:{port}/")


def main():
    parser = argparse.ArgumentParser(description="Run Oyudent CEO on this computer.")
    parser.add_argument("--demo", action="store_true", help="Use an isolated temporary database with fictional records.")
    network = parser.add_mutually_exclusive_group()
    network.add_argument("--personal",action="store_true",help="Persistent local CEO workspace without a password, on this computer only.")
    network.add_argument("--live",action="store_true",help="Local workspace starting empty on first use, saved separately from the demo and prior workspace.")
    network.add_argument("--survey-lan",action="store_true",help="Keep CEO on localhost and serve only public surveys over private Wi-Fi.")
    network.add_argument("--lan", action="store_true", help="Allow connections from the local network.")
    network.add_argument("--manager",action="store_true",help="Run the separate offline manager workspace on this computer.")
    parser.add_argument("--port", type=int)
    parser.add_argument("--data-dir", help="Private SQLite data directory.")
    parser.add_argument("--open", action="store_true", help="Open the local page in the default browser.")
    parser.add_argument("--desktop", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--host-name", help="Additional DNS name to accept in LAN mode (omit port).")
    parser.add_argument("--cert", help="TLS certificate chain in PEM format.")
    parser.add_argument("--key", help="TLS private key in PEM format.")
    args = parser.parse_args()
    if args.desktop and (not args.live or args.cert or args.port or args.open):
        parser.error("Desktop mode requires the standard Live workspace.")
    explicit_port = args.port is not None
    if args.live:
        if args.data_dir or args.demo:
            parser.error("The live workspace has a dedicated data folder and cannot load demo records.")
        args.personal = True
        if args.port is None:
            args.port = 8736
    if args.personal and args.demo:
        parser.error("The demo is temporary. Do not combine it with --personal.")
    if args.manager and args.demo:
        parser.error("The demo and manager workspaces are separate.")
    if args.port is None:
        args.port = 8735 if args.personal else (8734 if args.manager else 8732)
    default_personal = args.personal and args.data_dir is None and not args.cert
    if args.live:
        args.data_dir = "~/.oyudent-ceo-live"
    elif args.data_dir is None:
        args.data_dir = "~/.oyudent-ceo-local" if args.personal else ("~/.oyudent-manager" if args.manager else "~/.oyudent-budget")
    args.lan = args.lan or args.survey_lan
    if bool(args.cert) != bool(args.key):
        parser.error("Use both --cert and --key together.")
    if not 1 <= args.port <= 65535:
        parser.error("Port must be between 1 and 65535.")
    if args.host_name and (not args.lan or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9.-]*", args.host_name)):
        parser.error("Use --host-name with --lan or --survey-lan and a DNS hostname.")
    os.umask(0o077)
    if not (PUBLIC / "index.html").is_file():
        parser.error("Missing public/index.html. Extract the complete software folder before launching.")
    if args.demo and args.lan:
        parser.error("The temporary demo is local only.")
    scratch = tempfile.TemporaryDirectory(prefix="oyudent-ceo-demo-") if args.demo else None
    db_file = (initialize(args.data_dir, personal=True) if args.personal else
               initialize(scratch.name if scratch else args.data_dir, manager=args.manager))
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    # Keep older Live windows open during an upgrade. Only step past an
    # identified older local Live release, never an unrelated service.
    if args.live and (args.open or args.desktop) and default_personal and not explicit_port:
        import versions
        current_release = tuple(map(int, versions.VERSION.split(".")))
        for port in range(8736, 8740):
            running = local_release(port, live=True)
            if args.desktop and running == versions.VERSION:
                print(f"OYUDENT_REUSED http://127.0.0.1:{port}/", flush=True)
                return
            if running != "legacy" and not (
                    re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,6}){2}", running or "")
                    and tuple(map(int, running.split("."))) < current_release):
                break
            args.port = port + 1
        if args.port != 8736:
            print("An older Live version is open. Use the updated window for this workspace.")
    try:
        listener = ThreadingHTTPServer((host, args.port), Handler)
    except OSError as exc:
        if default_personal and args.open and exc.errno == errno.EADDRINUSE and reopen_local(args.port, args.live):
            return
        raise
    with listener as server:
        server.default_personal = default_personal
        server.live = args.live
        server.db_file, server.tls = db_file, bool(args.cert)
        server.lan, server.dns = args.lan, (args.host_name or "").lower()
        server.limits = RateLimit()
        if args.demo:
            import sample_data
            with database(db_file, write=True) as db:
                server.demo_token = sample_data.populate(db)
            print("FICTIONAL DEMO | Temporary data only. Stop and relaunch to reset.")
        if server.tls:
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            ctx.minimum_version = ssl.TLSVersion.TLSv1_2
            ctx.load_cert_chain(args.cert, args.key)
            server.socket = ctx.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
        scheme = "https://" if server.tls else "http://"
        local = scheme + authority("127.0.0.1", args.port, server.tls) + "/"
        hosts = ([server.dns] if server.dns else []) + (local_ips() if args.lan else [])
        urls = [scheme + authority(h, args.port, server.tls) + "/" for h in hosts]
        if not (args.manager or args.demo or args.survey_lan):
            import worker_access
            server.worker_access = worker_access.Access(db_file, ctx if server.tls else None)
        server.personal = args.personal
        server.manager = args.manager
        server.surveys_only = args.survey_lan
        server.survey_urls = urls
        server.lan_url = urls[0] if urls and not args.survey_lan else ""
        import versions
        print("Oyudent Manager" if args.manager else "Oyudent CEO",versions.VERSION)
        print("Open on this computer for setup:", local)
        if args.personal:
            print("Saved on this computer. Anyone with access to this Mac or PC can open it without a password.")
        elif args.manager:
            print("Manager workspace on this computer only. Load the team file from your CEO.")
        elif args.survey_lan:
            print("Survey-only Wi-Fi mode. Manage the app via localhost. Keep this window open.")
            if not server.tls:
                print("HTTP is unencrypted. Use a trusted Wi-Fi network and non-sensitive survey questions.")
            for url in urls:
                print("Survey address:",url)
            if not urls:
                print("No private IP detected. Connect to Wi-Fi and restart.")
            print("Share the link or QR from Survey studio. Do not forward this port to the Internet.")
        elif args.lan:
            if not server.tls:
                print("WARNING: HTTP is unencrypted. Use only a trusted private LAN. Never expose this port to the Internet.")
            for url in urls:
                print("Department URL:", url)
            if not urls:
                print("Department URL:", scheme + authority("<this computer's LAN IP>", args.port, server.tls) + "/")
        else:
            print("Local access only. Restart with --lan to allow department devices.")
        print("Private database:", db_file)
        print("Leave this window open. Press Ctrl+C to stop.", flush=True)
        if args.live:
            from computers import Computers
            server.computers = Computers(db_file)
            from link_service import LinkService
            server.link_service = LinkService(server.computers)
            from backup_service import BackupService
            server.backups = BackupService(db_file)
            server.backups.start()
        if args.desktop:
            threading.Thread(target=server.link_service.resume, daemon=True).start()
            print("OYUDENT_READY " + local, flush=True)
        if args.open:
            import webbrowser
            threading.Thread(target=webbrowser.open, args=(local,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")
        finally:
            if getattr(server, "backups", None):
                server.backups.stop()
            if getattr(server, "link_service", None):
                server.link_service.stop()
            if getattr(server, "worker_access", None):
                server.worker_access.stop()


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, sqlite3.Error) as exc:
        sys.exit(f"Cannot start Oyudent CEO. {exc}")
