"""Temporary employee-only timesheet access. This listener never serves the CEO application."""
import hashlib
import hmac
import ipaddress
import re
import json
import secrets
import threading
import time
from http.cookies import SimpleCookie

import hr
import server as srv
import timesheets
import time_requests

PORT = 8741
PIN_LENGTH = 4
SESSION_SECONDS = 8 * 3600
FILES = {"/": "worker.html", "/worker.js": "worker.js", "/worker.css": "worker.css",
         "/time-changes.js": "time-changes.js", "/time-changes.css": "time-changes.css",
         "/favicon.svg": "favicon.svg"}
MIME = {".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml"}


def worker(db, person):
    row = db.execute("SELECT admin FROM accounts WHERE id=?", (person,)).fetchone()
    if row:
        srv.check(not row[0], "Choose an employee.", 403)
    else:
        srv.check(db.execute("SELECT id FROM employee WHERE id=?", (person,)).fetchone(),
                  "Choose an employee in Salary.", 403)
    profile = hr.employee(db, person)
    srv.check(profile, "Employee access is disabled.", 403)
    return dict(id=person, name=profile["name"], dept=profile["dept"], admin=False, manager=False)


def list_for(db, user):
    locked = {r[0] for r in db.execute("SELECT period FROM payroll_entries WHERE person=? AND "
                                       "json_extract(data, '$.status')='final'", (user["id"],))}
    sheets = timesheets.state(db, user)["sheets"]
    public_keys = ("id", "period", "rev", "status", "days", "hours", "overtime", "otherBranchDays", "mealDays")
    return dict(name=user["name"], clientField=True, sheets=[dict({k: sheet[k] for k in public_keys if k in sheet},
                locked=sheet["period"] in locked) for sheet in sheets],
                requests=time_requests.state(db, user)["items"])


class Access:
    """Only local owners configure PINs. Sessions end when the worker listener stops."""
    def __init__(self, db_file, tls_context=None):
        self.db_file = db_file
        self.tls = tls_context
        self.lock = threading.RLock()
        self.listener = None
        self.sessions = {}
        self.limits = srv.RateLimit(address_limit=20, identity_limit=5)

    def _prune(self):
        for key, (_, expires, _) in list(self.sessions.items()):
            if expires <= time.monotonic():
                del self.sessions[key]

    def _revoke(self, person):
        for key, (subject, _, _) in list(self.sessions.items()):
            if person == subject:
                del self.sessions[key]

    def stop(self):
        with self.lock:
            listener, self.listener = self.listener, None
            self.sessions.clear()
            if listener:
                listener.shutdown()
                listener.server_close()

    def _start(self, ip):
        srv.check(not self.listener, "Sharing is already running. Refresh to see the address.", 409)
        srv.check(ip == "127.0.0.1" or ip in srv.local_ips(), "Choose this computer or a connected private Wi-Fi address.")
        listener = None
        try:
            listener = srv.ThreadingHTTPServer((ip, PORT), WorkerHandler)
            listener.access, listener.db_file = self, self.db_file
            listener.lan, listener.dns, listener.tls = ip != "127.0.0.1", "", bool(self.tls)
            if self.tls:
                listener.socket = self.tls.wrap_socket(listener.socket, server_side=True, do_handshake_on_connect=False)
            self.listener = listener
            threading.Thread(target=listener.serve_forever, kwargs={"poll_interval": .15}, daemon=True).start()
        except (OSError, RuntimeError) as exc:
            if listener:
                listener.server_close()
            self.listener = None
            raise srv.Problem("Worker address unavailable. Check Wi-Fi or stop sharing in another window.", 409) from exc

    def _set_pin(self, db, person, pin):
        worker(db, person)
        row = db.execute("SELECT code FROM employee WHERE id=?", (person,)).fetchone()
        srv.check(row, "Set an employee code in Salary first.", 409)
        srv.check(isinstance(pin,str) and re.fullmatch(r"[0-9]{4}",pin), "Enter exactly four digits.")
        salt = secrets.token_bytes(16)
        verifier = hashlib.pbkdf2_hmac("sha256", pin.encode("ascii"), salt, srv.KDF_ROUNDS)
        db.execute("""INSERT INTO worker_pin(person,salt,verifier,rounds) VALUES(?,?,?,?)
                      ON CONFLICT(person) DO UPDATE SET salt=excluded.salt,
                      verifier=excluded.verifier, rounds=excluded.rounds""",
                   (person,salt,verifier,srv.KDF_ROUNDS))
        self.limits.success(row["code"])

    def manage(self, body):
        action = body["action"]
        with self.lock:
            self._prune()
            if action == "workers.start":
                self._start(srv.field(body, "ip"))
            elif action == "workers.stop":
                self.stop()
            elif action in ("workers.setPin", "workers.revoke"):
                person = srv.uid(body, "person")
                with srv.database(self.db_file, write=True) as db:
                    if action == "workers.setPin":
                        self._set_pin(db, person, body.get("pin"))
                    else:
                        db.execute("DELETE FROM worker_pin WHERE person=?", (person,))
                self._revoke(person)
            else:
                srv.check(action == "workers.status", "Unknown worker access action.")
            with srv.database(self.db_file) as db:
                configured = {row[0]:row[1] for row in db.execute("SELECT person,salt FROM worker_pin")}
            connected = [person for person, _, stamp in self.sessions.values()
                         if configured.get(person) == stamp]
            result = dict(pinDigits=PIN_LENGTH, configured=list(configured), connected=connected,
                          tls=bool(self.tls))
            if self.listener:
                scheme = "https" if self.tls else "http"
                ip, port = self.listener.server_address
                result.update(url=f"{scheme}://{ip}:{port}/", local=ip=="127.0.0.1")
            else:
                result.update(url="", addresses=srv.local_ips())
            return result

    def enter(self, db, employee, pin, address):
        code = employee.strip().casefold() if isinstance(employee,str) and len(employee)<=40 else ""
        self.limits.take(address, code)
        message = "Check your employee code and four-digit PIN."
        srv.check(code and isinstance(pin,str) and re.fullmatch(r"[0-9]{4}",pin), message, 401)
        row = db.execute("""SELECT p.person,p.salt,p.verifier,p.rounds FROM worker_pin p
                            JOIN employee e ON e.id=p.person WHERE e.code=?""",(code,)).fetchone()
        # Spend the same verification work even if the employee has no PIN.
        salt = row["salt"] if row else secrets.token_bytes(16)
        hashed = hashlib.pbkdf2_hmac("sha256", pin.encode("ascii"), salt,
                                     row["rounds"] if row else srv.KDF_ROUNDS)
        srv.check(row and hmac.compare_digest(row["verifier"],hashed), message, 401)
        account = worker(db, row["person"])
        self.limits.success(code)
        self._prune()
        self._revoke(account["id"])
        token = secrets.token_urlsafe(32)
        self.sessions[srv.digest(token)] = (account["id"], time.monotonic()+SESSION_SECONDS, salt)
        return account, token

    def identity(self, db, token):
        self._prune()
        key = srv.digest(token)
        session = self.sessions.get(key)
        if session:
            # A reset in another local owner process must also invalidate this session.
            row = db.execute("SELECT salt FROM worker_pin WHERE person=?", (session[0],)).fetchone()
            if not row or row[0] != session[2]:
                self.sessions.pop(key, None)
                session = None
        srv.check(session, "Sign in with your employee code and PIN.", 401)
        return worker(db, session[0])


class WorkerHandler(srv.Handler):
    def request_context(self):
        url = super().request_context()
        ip = ipaddress.ip_address(self.client_address[0])
        srv.check(ip.is_loopback or any(ip in subnet for subnet in srv.PRIVATE_NETS), "Private network only.", 403)
        srv.check(self.headers.get("Sec-Fetch-Site", "same-origin") in ("same-origin","none")
                  or self.command != "POST" and url.path in FILES, "Open the worker page directly.", 403)
        self.cookie_name = ("__Host-" if self.server.tls else "") + "oyudent_worker_" + str(self.server.server_port)
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except Exception:
            jar.clear()
        self.session = jar[self.cookie_name].value if self.cookie_name in jar else ""
        return url

    def get(self, url):
        if url.path in FILES:
            path = srv.PUBLIC / FILES[url.path]
            return self.reply(200, path.read_bytes(), MIME[path.suffix])
        srv.check(url.path == "/me", "Not found.", 404)
        access = self.server.access
        with access.lock, srv.database(self.server.db_file) as db:
            srv.check(access.listener is self.server, "Sharing stopped.", 403)
            result = list_for(db, access.identity(db, self.session))
        self.reply(200, result)

    def post(self, url):
        srv.check(url.path == "/worker", "Not found.", 404)
        srv.check(self.headers.get_content_type() == "application/json", "Expected JSON.", 415)
        srv.check("Transfer-Encoding" not in self.headers and len(self.headers.get_all("Content-Length", [])) == 1,
                  "Content length required.", 411)
        size = int(self.headers["Content-Length"])
        srv.check(0 < size <= 512000, "Check input size.", 413)
        body = srv.obj(json.loads(self.rfile.read(size).decode("utf-8")))
        action = srv.field(body, "action")
        access, cookie = self.server.access, None
        with access.lock, srv.database(self.server.db_file, write=action=="time_requests.submit") as db:
            srv.check(access.listener is self.server, "Sharing stopped.", 403)
            if action == "enter":
                user, cookie = access.enter(db, body.get("employee"), body.get("pin"), self.client_address[0])
                access.sessions.pop(srv.digest(self.session), None)
                result = list_for(db, user)
            elif action == "exit":
                access.sessions.pop(srv.digest(self.session), None)
                result, cookie = {}, ""
            else:
                user = access.identity(db, self.session)
                if action == "sheet":
                    record = timesheets._load(db, srv.uid(body))
                    srv.check(record["person"] == user["id"], "Timesheet not found.", 404)
                    result = {k: record[k] for k in ("period", "id", "rev", "status", "rows", "days", "hours",
                               "overtime", "mealDays", "otherBranchDays") if k in record}
                    result["clientField"] = True
                else:
                    srv.check(action in ("time_requests.preview", "time_requests.submit", "time_requests.detail"),
                              "This action is not available to workers.", 403)
                    result = time_requests.operate(db, user, body)
        self.reply(200, result, cookie=cookie)
