"""Oyudent Link. Live Mac owns the job queue, PCs can only fetch their own tasks."""
import hashlib
import hmac
import ipaddress
import json
from pathlib import Path
import re
import secrets
import threading
import time
import uuid

import agent_packets as packets
import agents
import server as srv

PRIVATE = ipaddress.ip_network("100.64.0.0/10")
DAY = 86400
SCHEMA = """
CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY, address TEXT DEFAULT '', auth BLOB, seen INTEGER DEFAULT 0, model TEXT DEFAULT ''
);
INSERT OR IGNORE INTO devices(id) VALUES ('mac'),('home'),('work');
CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY, peer TEXT, agent TEXT, created INTEGER, status TEXT,
    question TEXT, request TEXT, text TEXT DEFAULT '', model TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS review_queue ON reviews(peer, status, created);
"""


class Computers:
    def __init__(self, db_file):
        self.db_file = Path(db_file)
        self.settings = self.db_file.parent / "link.sqlite3"
        self._lock = threading.Lock()
        self._ready = False
        self._pair_lock = threading.RLock()
        self._pending = None
        self._recent = {}

    def cancel_invite(self, peer=None):
        with self._pair_lock:
            if self._pending and (peer is None or peer == self._pending["peer"]):
                self._pending = None

    def invite(self, peer):
        """One temporary AI invitation. The long-lived token goes only to the paired receiver."""
        with self._pair_lock:
            state = self.manage({"action": "computers.status"})
            srv.check(peer in ("home", "work"), "Choose a PC.")
            srv.check(not any(p["id"] == peer and p["paired"] for p in state["peers"]),
                      "Unpair the previous receiver first.", 409)
            now = time.monotonic()
            self._recent = {k: t for k, t in self._recent.items() if t > now}
            srv.check(len(self._recent) < 100, "Wait for previous invitations to expire.", 429)
            while True:
                code = f"{secrets.randbelow(1000000):06d}"
                digest = srv.digest(code)
                if digest not in self._recent:
                    break
            self._recent[digest] = now + 300
            self._pending = dict(peer=peer, expires=now+300, digest=digest, attempts=5)
            return code

    def _redeem(self, code):
        with self._pair_lock:
            pending = self._pending
            error = "Invalid or expired AI code. Create a new one on the Mac."
            srv.check(pending and pending["expires"] > time.monotonic(), error, 403)
            if not hmac.compare_digest(pending["digest"], srv.digest(code)):
                pending["attempts"] -= 1
                if not pending["attempts"]:
                    self._pending = None
                raise srv.Problem(error, 403)
            self._pending = None
            result = self.manage({"action": "computers.create", "peer": pending["peer"]})
            return {"ok": True, "code": result["code"]}

    def _initialize(self):
        with self._lock:
            if not self._ready:
                with srv.database(self.settings, write=True) as db:
                    db.executescript(SCHEMA)
                self._ready = True

    @staticmethod
    def _expire(db, now):
        db.execute("""UPDATE reviews SET status='expired',request=NULL
                      WHERE status IN ('queued','sent') AND created<=?""", (now-DAY,))

    @staticmethod
    def _status(db):
        peers = [dict(id=r["id"], address=r["address"], paired=bool(r["auth"]), seen=r["seen"],
                      model=r["model"]) for r in db.execute("SELECT * FROM devices ORDER BY id")]
        jobs = [dict(r) for r in db.execute("""SELECT id,peer,agent,status,created,text,model,question
                   FROM reviews ORDER BY rowid DESC LIMIT 50""")]
        return dict(ok=True, peers=peers, jobs=jobs)

    def _snapshot(self, body, target, now):
        agent = srv.field(body, "agent")
        lang = srv.field(body, "lang")
        question = srv.field(body, "question", False, 1200)
        srv.check(agent in agents.TITLES and lang in ("mn", "en"), "Choose a review and language.")
        srv.check(all(c.isprintable() or c in "\r\n\t" for c in question), "Check the question.")
        with srv.database(self.db_file) as local:
            srv.check(srv.is_personal(local), "Live workspace required.", 403)
            owner = local.execute("SELECT id,name,dept FROM accounts WHERE admin=1 AND active=1").fetchone()
            srv.check(owner, "Missing local owner.", 403)
            report = agents._report(local, dict(owner, admin=True, manager=False), dict(agent=agent, lang=lang))
        return packets.make_request(report, str(uuid.uuid4()), "mac", target, now, question=question)

    def manage(self, body, remote=False):
        if body.get("action") in ("computers.create", "computers.unpair") and not remote:
            with self._pair_lock:
                result = self._manage(body, remote)
                self.cancel_invite(body.get("peer"))
                return result
        return self._manage(body, remote)

    def _manage(self, body, remote):
        """Only a local Live owner may pair, revoke, or edit desktop destinations."""
        action = srv.field(body, "action")
        srv.check(not remote or action in ("computers.status", "computers.run"),
                  "Manage devices on the Mac.", 403)
        self._initialize()
        now = int(time.time())
        with srv.database(self.settings, write=True) as db:
            self._expire(db, now)
            if action == "computers.status":
                return self._status(db)
            peer = srv.field(body, "peer")
            row = db.execute("SELECT * FROM devices WHERE id=?", (peer,)).fetchone()
            srv.check(row and (action == "computers.address" or peer != "mac"), "Choose a target computer.")
            if action == "computers.address":
                address = srv.field(body, "address", False)
                if address:
                    try:
                        ip = ipaddress.IPv4Address(address)
                    except ValueError:
                        raise srv.Problem("Enter the device’s Tailscale IPv4 address.")
                    srv.check(ip in PRIVATE and address == str(ip), "Use the private Tailscale address.")
                db.execute("UPDATE devices SET address=? WHERE id=?", (address, peer))
            elif action == "computers.create":
                srv.check(not row["auth"], "Revoke the previous connection first.", 409)
                # Send the capability only on creation. Even the private settings store holds only its digest.
                code = f"OYU1.{peer}." + secrets.token_urlsafe(32)
                db.execute("UPDATE devices SET auth=? WHERE id=?", (srv.digest(code), peer))
                return dict(self._status(db), code=code)
            elif action == "computers.unpair":
                db.execute("UPDATE devices SET auth=NULL,seen=0,model='' WHERE id=?", (peer,))
                db.execute("""UPDATE reviews SET status='expired',request=NULL WHERE peer=?
                            AND status IN ('queued','sent')""", (peer,))
            elif action == "computers.run":
                srv.check(row["auth"], "Pair the receiving PC first.", 409)
                srv.check(set(body) <= {"action", "peer", "agent", "lang", "question"},
                          "The target PC chooses its own model.")
                pending = db.execute("SELECT COUNT(*) FROM reviews WHERE peer=? AND status IN ('queued','sent')",
                                     (peer,)).fetchone()[0]
                srv.check(pending < 24, "Wait for pending tasks before sending more.", 429)
                packet = self._snapshot(body, peer, now)
                db.execute("""INSERT INTO reviews(id,peer,agent,created,status,question,request)
                        VALUES(?,?,?,?,'queued',?,?)""",
                           (packet["id"], peer, packet["agent"], now, packet.get("question", ""), srv.dump(packet)))
            else:
                raise srv.Problem("Unknown device action.")
            return self._status(db)

    def exchange(self, body):
        """Called only by the identity-checked HTTPS gateway. No record or workspace endpoints here."""
        code = srv.field(body, "code", limit=70)
        if body.get("action") == "pair":
            srv.check(set(body) == {"action", "code"}, "Unexpected pairing fields.")
            return self._redeem(code)
        parts = re.fullmatch(r"OYU1\.(home|work)\.[A-Za-z0-9_-]{43}", code)
        srv.check(parts, "Invalid pairing code.", 403)
        peer = parts[1]
        now = int(time.time())
        self._initialize()
        with srv.database(self.settings, write=True) as db:
            row = db.execute("SELECT auth FROM devices WHERE id=?", (peer,)).fetchone()
            srv.check(row["auth"] and hmac.compare_digest(row["auth"], srv.digest(code)),
                      "Pairing is missing or revoked.", 403)
            self._expire(db, now)
            if body.get("action") == "poll":
                srv.check(set(body) <= {"code", "action", "model"}, "Unexpected poll field.")
                model = srv.field(body, "model", False, 180)
                srv.check(all(c.isprintable() for c in model), "Invalid model name.")
                db.execute("UPDATE devices SET seen=?,model=? WHERE id=?", (now, model, peer))
                job = db.execute("SELECT id,request FROM reviews WHERE peer=? AND status='queued' ORDER BY rowid LIMIT 1",
                                 (peer,)).fetchone()
                if not job:
                    return {"ok": True, "task": None}
                db.execute("UPDATE reviews SET status='sent',model=? WHERE id=?", (model, job["id"]))
                return {"ok": True, "task": json.loads(job["request"])}
            srv.check(body.get("action") == "reply" and set(body) == {"action","code","packet"},
                      "Unknown device operation.")
            packet = body["packet"]
            try:
                packets.validate_response(packet, peer, "mac", now)
            except (ValueError, TypeError):
                raise srv.Problem("Invalid review result.")
            updated = db.execute("""UPDATE reviews SET status=?, text=?, request=NULL WHERE id=? AND peer=?
                AND status='sent' AND created<=? AND agent=? AND model=?""",
                ("done" if packet["ok"] else "failed", packet["text"], packet["id"], peer,
                 packet["created"], packet["agent"], packet["model"]))
            srv.check(updated.rowcount == 1, "No matching pending check.", 409)
            db.execute("UPDATE devices SET seen=? WHERE id=?", (now, peer))
            return {"ok": True}
