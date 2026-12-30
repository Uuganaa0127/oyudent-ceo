"""Live Link. Run explicitly on the Live owner Mac, behind private Tailscale Serve."""
from contextlib import contextmanager
from dataclasses import dataclass
import hashlib
import hmac
from html import escape
import ipaddress
import json
import math
import os
from pathlib import Path
import re
import secrets
import sqlite3
import stat
import sys
import threading
import time
from urllib.parse import parse_qs, urlsplit

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import server as srv
import versions
from computers import Computers, PRIVATE

LISTEN = ("127.0.0.1", 8766)
COOKIE = "__Host-OyudentLink"
SLOTS = 2
IDLE = 30 * 60
LIFETIME = 8 * 3600
TRUST_LIFE = 7 * 86400
TRUST_FILE = "link-browsers.sqlite3"
PRIVATE_V6 = ipaddress.ip_network("fd7a:115c:a1e0::/48")
CODE_LIFE = 5 * 60
MAX_FAILURES = 5
_DNS = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
_EXPIRED = "Sign in again at the Live Link home page."
_LOCKED = "Too many wrong attempts. Create new codes on the Mac to unlock pairing."


def settings(url, login):
    match = re.fullmatch(rf"https://({_DNS}\.{_DNS}\.ts\.net)/?", url.strip())
    if not match or not re.fullmatch(r"[A-Za-z0-9_.@+~-]{1,254}", login):
        raise ValueError("Enter the exact HTTPS Serve URL and the owner's Tailscale user login.")
    return match.group(1), login


def _digest(value):
    return hashlib.sha256(value.encode("utf-8")).digest()


def _private_peer(peer):
    try:
        ip = ipaddress.ip_address(peer)
    except ValueError:
        return False
    return ip in PRIVATE or (ip in PRIVATE_V6 and not ip.scope_id)


@contextmanager
def _browser_store(path):
    """Keep opt-in device details separate from business records and agent pairing."""
    try:
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        info = path.lstat()
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or
                (os.name == "posix" and (info.st_uid != os.getuid() or info.st_mode & 0o077))):
            raise ValueError("A private file is required for remembered browsers.")
    else:
        os.close(fd)
    with srv.database(path, write=True) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS browsers (
            digest BLOB PRIMARY KEY, scope BLOB NOT NULL, id TEXT UNIQUE NOT NULL,
            label TEXT NOT NULL, peer TEXT NOT NULL, expires INTEGER NOT NULL)""")
        yield db


def forget_browsers(db_file):
    """Allow the Mac owner to revoke all saved browsers while Link is stopped."""
    path = Path(db_file).with_name(TRUST_FILE)
    if path.exists():
        with _browser_store(path) as db:
            db.execute("DELETE FROM browsers")


@dataclass
class _Session:
    id: str
    label: str
    peer: str
    deadline: float
    last: float
    expires: int = 0

    def remaining(self, now, wall):
        if self.expires:
            return min(self.deadline - now, self.expires - wall)
        return min(self.deadline, self.last + IDLE) - now


class BrowserAccess:
    """Codes and temporary sessions live only in memory. Saved sessions use token digests."""
    def __init__(self, db_file=None, host=None, login=None):
        self.lock = threading.Lock()
        self._secret = secrets.token_bytes(32)
        self.codes = set()
        self._recent = {}
        self.sessions = {}
        self.deadline = 0
        self.failed = 0
        self.suspended = False
        self.db_file = db_file
        self.file = None
        if db_file is not None:
            self.file = Path(db_file).with_name(TRUST_FILE)
            self.scope = _digest(host + "\0" + login)
            if self.file.exists():
                self._restore()

    def _restore(self):
        now, wall = time.monotonic(), time.time()
        with _browser_store(self.file) as db:
            db.execute("DELETE FROM browsers WHERE expires<=? OR expires>? OR scope<>?",
                       (wall, wall + TRUST_LIFE, self.scope))
            for item in db.execute("SELECT * FROM browsers"):
                if not _private_peer(item["peer"]) or len(self.sessions) >= SLOTS:
                    raise ValueError("Invalid browser data.")
                expiry = item["expires"]
                self.sessions[item["digest"]] = _Session(item["id"], item["label"], item["peer"],
                                                         now + (expiry - wall), now, expiry)

    def _remove(self, key):
        if self.sessions[key].expires:
            with _browser_store(self.file) as db:
                db.execute("DELETE FROM browsers WHERE digest=?", (key,))
        del self.sessions[key]

    def _code_key(self, code):
        return hmac.digest(self._secret, code.encode("utf-8"), "sha256")

    def _expire(self, now):
        wall = time.time()
        for key, entry in list(self.sessions.items()):
            if entry.remaining(now, wall) <= 0:
                self._remove(key)
        if now >= self.deadline:
            self.codes.clear()
        return wall

    def summary(self):
        """Expose occupancy and countdown to the Mac without exposing any credentials."""
        with self.lock:
            now = time.monotonic()
            wall = self._expire(now)
            used = len(self.sessions)
            devices = [dict(id=e.id, label=e.label, trusted=bool(e.expires),
                            expiresIn=math.ceil(e.remaining(now, wall))) for e in self.sessions.values()]
            return dict(sessions=used, free=SLOTS - used,
                        expiresIn=math.ceil(self.deadline - now) if self.codes else 0,
                        locked=self.failed >= MAX_FAILURES, devices=devices)

    def disconnect(self, id):
        with self.lock:
            self._expire(time.monotonic())
            for key, entry in self.sessions.items():
                if entry.id == id:
                    self._remove(key)
                    return True
            return False

    def _revoke(self):
        self.sessions.clear()
        self.codes.clear()
        self.deadline = 0
        if self.db_file:
            forget_browsers(self.db_file)

    def revoke(self):
        """Sign out every browser. Only a new, explicit issue() can allow pairing."""
        with self.lock:
            self._revoke()

    def suspend(self):
        """Retire this listener. Remembered devices return only on a new Link start."""
        with self.lock:
            self.suspended = True
            self.sessions.clear()
            self.codes.clear()
            self._recent.clear()
            self.deadline = 0

    def issue(self, revoke=False, limit=SLOTS):
        """Replace outstanding codes, optionally pairing just one computer at a time."""
        if type(limit) is not int or limit < 1:
            raise ValueError("Choose a positive number of codes.")
        with self.lock:
            if self.suspended:
                return []
            now = time.monotonic()
            self._expire(now)
            if revoke:
                self._revoke()
            self.codes.clear()
            # A consumed or rotated code cannot be drawn again during its original lifetime.
            self._recent = {key: end for key, end in self._recent.items() if end > now}
            codes = []
            self.deadline = now + CODE_LIFE
            count = min(limit, SLOTS - len(self.sessions))
            while len(codes) < count:
                code = f"{secrets.randbelow(1_000_000):06d}"
                key = self._code_key(code)
                if key not in self._recent:
                    self._recent[key] = self.deadline
                    self.codes.add(key)
                    codes.append(code)
            self.failed = 0
            return codes

    def sign_in(self, code, peer, remember=False, label=""):
        with self.lock:
            now = time.monotonic()
            wall = self._expire(now)
            srv.check(not self.suspended, "Link has stopped. Restart it on the Mac.", 401)
            srv.check(len(label) <= 40 and label.isprintable() and "<" not in label and ">" not in label,
                      "Use a computer name up to 40 characters without angle brackets.")
            srv.check(not remember or (self.file and _private_peer(peer)),
                      "A private Tailscale address is required. Uncheck Remember to stay temporary.", 403)
            if self.failed >= MAX_FAILURES:
                raise srv.Problem(_LOCKED, 429)
            if len(self.sessions) >= SLOTS:
                raise srv.Problem("Both browsers are in use. Disconnect one, then create a code on the Mac.", 403)
            if not self.codes:
                raise srv.Problem("No active code. Create a new one on the Mac.", 401)
            key = self._code_key(code)
            if not re.fullmatch(r"[0-9]{6}", code) or key not in self.codes:
                self.failed += 1
                if self.failed >= MAX_FAILURES:
                    self.codes.clear()
                    raise srv.Problem(_LOCKED, 401)
                left = MAX_FAILURES - self.failed
                attempts = "attempt" if left == 1 else "attempts"
                raise srv.Problem(f"Check the six digits on your Mac. {left} {attempts} left.", 401)
            token = secrets.token_urlsafe(32)
            digest = _digest(token)
            label = label.strip() or ("Private PC" if remember else "Temporary browser")
            session = _Session(secrets.token_hex(8), label, peer, now + LIFETIME, now)
            if remember:
                session.expires = int(wall) + TRUST_LIFE
                session.deadline = now + TRUST_LIFE
                try:
                    with _browser_store(self.file) as db:
                        db.execute("INSERT INTO browsers(digest,scope,id,label,peer,expires) VALUES(?,?,?,?,?,?)",
                                   (digest, self.scope, session.id, label, peer, session.expires))
                except (OSError, ValueError, sqlite3.Error) as exc:
                    raise srv.Problem("Cannot save this browser. Uncheck Remember to stay temporary.", 409) from exc
            self.codes.remove(key)
            self.sessions[digest] = session
            return token

    def allowed(self, token, peer, touch=False):
        with self.lock:
            now = time.monotonic()
            self._expire(now)
            key = _digest(token)
            entry = self.sessions.get(key)
            if not entry or entry.peer != peer:
                return False
            if touch:
                entry.last = now
            return True

    def logout(self, token):
        with self.lock:
            key = _digest(token)
            if key in self.sessions:
                self._remove(key)


_LOGIN = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pair this computer · Oyudent Live</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100svh;display:grid;
place-items:center;padding:20px 0;background:radial-gradient(ellipse at top,#123043,transparent 68%),
#080d1b;color:#edf7ff;font:16px/1.5 system-ui,sans-serif;color-scheme:dark}
main{width:min(92vw,440px);padding:clamp(20px,7vw,36px);background:#101b30;border-radius:24px;
border:1px solid #29435e;box-shadow:0 24px 74px #0005}
header,label,button,footer{display:flex;align-items:center;gap:10px}
header{font-size:17px;font-weight:700;letter-spacing:-.03em}
header span{margin-left:auto;font-size:12px;letter-spacing:.06em;text-transform:uppercase;
color:#76f4cf;background:#14333d;padding:4px 10px;border-radius:20px}
h1{font-size:clamp(25px,6vw,32px);letter-spacing:-.045em;line-height:1.2;margin:30px 0 10px}
p,footer,label span{color:#bccde1}p{margin:0 0 24px;font-size:15px}
label{font-size:14px;font-weight:600;justify-content:space-between;flex-wrap:wrap}
label span{font-weight:400;font-size:13px}
input,button{width:100%;border-radius:12px;padding:13px;min-width:0}
input{display:block;color:inherit;border:1px solid #385372;background:#080f20;margin:10px 0 16px}
#code{font:600 clamp(21px,6vw,28px)/1.35 ui-monospace,monospace;
text-align:center;letter-spacing:.38em;text-indent:.38em}
input::placeholder{color:#8297b5;opacity:1}
#label{font:inherit;padding-block:10px}.remember{justify-content:flex-start;cursor:pointer;
flex-wrap:nowrap;min-height:40px;margin:-6px 0 10px;font-weight:500}
.remember input{flex:none;width:18px;height:18px;margin:0;accent-color:#76f4cf;cursor:pointer}
button{background:#76f4cf;color:#071d24;border:0;justify-content:center;cursor:pointer;
font:inherit;font-weight:680}button:hover{background:#a3ffe4}
:focus-visible{outline:2px solid #87c8ff;outline-offset:3px}
[role=alert]{color:#ffbcbc;font-size:14px;margin:0 0 16px}
footer{align-items:flex-start;font-size:13px;border-top:1px solid #28405a;margin-top:24px;padding-top:18px}
footer svg{flex:none;color:#76f4cf;margin-top:2px}
</style></head><body><main>
<header><svg aria-hidden="true" width="32" height="32" viewBox="0 0 40 40">
<rect width="40" height="40" rx="12" fill="#76f4cf"/>
<path d="M11 26v-6m9 6V10m9 16V15" stroke="#071d24" stroke-width="5" stroke-linecap="round"/>
</svg>Oyudent<span>Live Link</span></header>
<h1>Pair this computer</h1>
<p id="guide">Enter the six digits shown on your Mac to open the same Live workspace here.</p>
<form action="/link-login" method="post" autocomplete="off">
<label for="code">One-time code <span>Valid for 5 minutes</span></label>
<input id="code" name="code" type="password" inputmode="numeric" pattern="[0-9]{6}"
autocomplete="one-time-code" enterkeyhint="go" placeholder="000000" spellcheck="false"
aria-describedby="guide notice" minlength="6" maxlength="6" required autofocus>
<label for="label">Computer name <span>Optional</span></label>
<input id="label" name="label" maxlength="40" autocomplete="off" placeholder="Home PC or Work PC">
<label class="remember"><input type="checkbox" name="remember" value="1" autocomplete="off">
Remember this private PC for 7 days</label>
<div id="notice">{notice}</div>
<button type="submit">Pair and open Command <svg aria-hidden="true" width="18" height="18"
viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"
stroke-linejoin="round"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button></form>
<footer><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor"
stroke-width="2" fill="none"><rect x="4" y="10" width="16" height="12" rx="3"/>
<path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/></svg>
Use a trusted computer. This browser gets full owner access, including payroll and staff records.</footer>
</main></body></html>"""


class LinkHandler(srv.Handler):
    """Serve uses HTTPS to the browser and forwards to this loopback-only handler."""
    link_owner = False
    local = False
    guest = False
    session = ""
    cookie_name = COOKIE

    def request_context(self):
        self.link_owner = False
        headers = self.headers
        host = self.server.link_host
        srv.check(self.client_address[0] == LISTEN[0] and
                  headers.get_all("Host") == [host] and
                  headers.get_all("Tailscale-User-Login") == [self.server.link_login] and
                  headers.get_all("X-Forwarded-Proto") == ["https"] and
                  headers.get_all("X-Forwarded-Host", [host]) == [host] and
                  "Tailscale-Funnel-Request" not in headers,
                  "Use the private Live Link HTTPS address.", 403)
        url = urlsplit(self.path)
        srv.check(not url.scheme and not url.netloc and url.path.startswith("/") and not url.fragment)
        srv.check(not self.server.access.suspended, "Link has stopped. Restart it on the Mac.",
                  403 if url.path == "/link-agent" else 401)
        if url.path == "/link-agent":
            srv.check(self.command == "POST" and self.path == "/link-agent" and
                      all(k not in headers for k in ("Origin", "Cookie", "Sec-Fetch-Site")),
                      "Agent requests only.", 403)
            return url

        origins = headers.get_all("Origin", [])
        if origins or self.command == "POST":
            srv.check(origins == ["https://" + host], "Use the HTTPS workspace.", 403)
        if self.command == "POST" or url.path.startswith("/api/"):
            srv.check(headers.get_all("Sec-Fetch-Site", ["same-origin"]) == ["same-origin"],
                      "Use a same-origin request.", 403)
        forwarded = headers.get_all("X-Forwarded-For", [])
        srv.check(len(forwarded) <= 1, "Invalid client address.", 403)
        self.peer = str(ipaddress.ip_address(forwarded[0])) if forwarded else ""
        cookies = headers.get_all("Cookie", [])
        srv.check(len(cookies) <= 1, "Invalid cookies.", 403)
        tokens = [p.strip().split("=", 1)[1] for p in (cookies or [""])[0].split(";")
                  if p.strip().startswith(COOKIE+"=")]
        srv.check(len(tokens) <= 1, "Invalid session.", 403)
        self.token = tokens[0] if tokens else ""
        # Automatic status polling must not keep an unattended browser signed in.
        touch = self.command == "POST" or url.path in ("/", "/index.html")
        self.link_owner = self.server.access.allowed(self.token, self.peer, touch)
        if not self.link_owner and not (
                self.command in ("GET", "HEAD") and url.path in ("/", "/index.html") or
                self.command == "POST" and self.path in ("/link-login", "/link-logout")):
            raise srv.Problem(_EXPIRED, 401)
        return url

    def viewer(self, db):
        srv.check(self.link_owner and self.server.access.allowed(self.token, self.peer), _EXPIRED, 401)
        srv.check(srv.is_personal(db), "Use the Mac Live workspace.", 403)
        row = db.execute("SELECT id,name,email,dept FROM accounts WHERE active=1 AND admin=1").fetchone()
        srv.check(row, "The Live owner is missing.", 409)
        return dict(row, admin=True, manager=False)

    def reply(self, status, body, mime="application/json; charset=utf-8", cookie=None, filename=None):
        if status == 401 and isinstance(body, dict):
            body = dict(body, linkExpired=True)
        # Never propagate a normal CEO login or a worker cookie through this listener.
        super().reply(status, body, mime, filename=filename)

    def end_headers(self):
        if hasattr(self, "new_token"):
            age = (TRUST_LIFE if self.remember else LIFETIME) if self.new_token else 0
            self.send_header("Set-Cookie", f"{COOKIE}={self.new_token}; Path=/; Max-Age={age}; "
                                           "Secure; HttpOnly; SameSite=Strict")
            if self.new_token:
                self.send_header("Location", "/")
        super().end_headers()

    def login_form(self, status=200, message=""):
        notice = f'<p role="alert">{escape(message)}</p>' if message else ""
        self.reply(status, _LOGIN.replace("{notice}", notice).encode(), "text/html; charset=utf-8")

    def get(self, url):
        if not self.link_owner:
            return self.login_form()
        return super().get(url)

    def _read(self, mime, limit):
        srv.check(self.headers.get_content_type() == mime and
                  len(self.headers.get_all("Content-Type", [])) == 1, "Invalid request type.", 415)
        lengths = self.headers.get_all("Content-Length", [])
        srv.check("Transfer-Encoding" not in self.headers and len(lengths) == 1 and
                  re.fullmatch(r"[0-9]{1,10}", lengths[0]), "Content length required.", 411)
        size = int(lengths[0])
        srv.check(0 < size <= limit, "Invalid request size.", 413)
        data = self.rfile.read(size)
        srv.check(len(data) == size, "Incomplete request.")
        return data.decode("utf-8")

    def post(self, url):
        if url.path == "/link-agent":
            body = srv.obj(json.loads(self._read("application/json", 100_000)))
            return self.reply(200, self.server.computers.exchange(body))
        if self.path == "/link-logout":
            if self.link_owner:
                self.server.access.logout(self.token)
            self.new_token = ""
            return self.reply(200, {"ok": True})
        if self.path == "/link-login":
            srv.check(not self.link_owner, "Sign out first.", 409)
            fields = parse_qs(self._read("application/x-www-form-urlencoded", 640),
                              strict_parsing=True, max_num_fields=3, keep_blank_values=True)
            srv.check("code" in fields and set(fields) <= {"code", "label", "remember"} and
                      all(len(values) == 1 for values in fields.values()) and
                      fields.get("remember", ["1"]) == ["1"], "Enter one code and a valid computer name.")
            self.remember = "remember" in fields
            try:
                self.new_token = self.server.access.sign_in(fields["code"][0], self.peer,
                                                          self.remember, fields.get("label", [""])[0])
            except srv.Problem as exc:
                return self.login_form(exc.status, str(exc))
            return self.reply(303, b"")
        return super().post(url)


def live_database():
    return _verified_database(Path.home() / ".oyudent-ceo-live" / "oyudent.sqlite3")


def _verified_database(path):
    """Only attach to an existing, already upgraded Live database."""
    path = Path(path).absolute()
    if not path.is_file() or path.is_symlink():
        raise ValueError("Start Live on this Mac before starting Live Link.")
    db = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)
    try:
        if not srv.is_personal(db) or not db.execute(
                "SELECT 1 FROM app_releases WHERE version=?", (versions.VERSION,)).fetchone():
            raise ValueError("Start the matching Live release first.")
    finally:
        db.close()
    return path.resolve()


def make_server(db_file, host, login, port=8766):
    """Configure a loopback gateway. The caller controls serving and code issuance."""
    if settings("https://" + host, login)[0] != host:
        raise ValueError("Use the exact private hostname without a path.")
    db_file = _verified_database(db_file)
    listener = srv.ThreadingHTTPServer((LISTEN[0], port), LinkHandler)
    listener.link_host, listener.link_login = host, login
    listener.db_file, listener.computers = db_file, Computers(db_file)
    try:
        listener.access = BrowserAccess(db_file, host, login)
    except (sqlite3.Error, ValueError, OSError) as exc:
        listener.server_close()
        raise ValueError("Unable to open saved browser access.") from exc
    listener.live = listener.personal = listener.tls = True
    listener.lan = False
    listener.lan_url = ""
    return listener


def main():
    os.umask(0o077)
    host, login = settings(input("Tailscale Serve HTTPS URL: ").strip(),
                           input("Exact Tailscale user login: ").strip())
    with make_server(live_database(), host, login) as host_server:
        print(f"Open https://{host}/ on your two personal computers.")
        print("Signed-in browsers have full Live owner access. Keep codes private.")
        print("Temporary sessions expire after 30 idle minutes or 8 hours. Remembered PCs expire in 7 days.")
        thread = threading.Thread(target=host_server.serve_forever, daemon=True)
        thread.start()
        try:
            command = ""
            while True:
                if command == "lock":
                    host_server.access.revoke()
                    print("All browsers signed out. Codes cancelled.")
                elif not command:
                    codes = host_server.access.issue()
                    for i, code in enumerate(codes, 1):
                        print(f"One-time code {i} (5 minutes): {code}")
                    if not codes:
                        print("Both browser sessions are in use.")
                command = input("Enter for new codes · lock to sign out all · Ctrl+C to stop: ").strip().lower()
        finally:
            host_server.access.suspend()
            host_server.shutdown()


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print("\nLive Link stopped.")
    except (OSError, ValueError, sqlite3.Error) as error:
        raise SystemExit(f"Cannot start Live Link. {error}")
