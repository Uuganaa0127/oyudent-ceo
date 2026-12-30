"""Private daily Live snapshots. Only a local Live owner can request a restore."""
from contextlib import closing
import datetime as dt
import hashlib
import os
from pathlib import Path
import sqlite3
import stat
import tempfile
import threading
import uuid

import server as srv
import versions

DAILY_LIMIT = 14
UB = dt.timezone(dt.timedelta(hours=8))
STORAGE_ERROR = "Could not access private backups. Check available disk space and folder permissions."
VERIFY_ERROR = "This backup could not be verified. Choose another restore point."
# These tables never leave the current installation. Business data is copied
# separately, with public sharing tokens stripped. Audit history only advances.
PRIVATE = {"accounts", "app_releases", "audit", "changes", "employee_invite", "invites",
           "sessions", "worker_pin", "workspace_kind", "teams_out", "team_imported", "team_log"}
# Parents precede children. An unknown schema must never silently lose records.
TABLES = (
    "budgets", "expenses", "budget_imports", "employee", "employee_bank", "employee_leave",
    "workflow_items", "workflow_reviewers", "course_budgets", "recaps", "travel_agreements",
    "staffwork", "timesheet", "timesheet_revision", "time_request", "payroll_entries",
    "payroll_schedule", "feedback_campaigns", "feedback_responses", "survey_forms",
    "survey_entries", "personal_map", "personal_todos", "personal_todo_topics",
    "strategy_vision", "strategy_profiles", "strategy_goals", "strategy_priorities",
    "strategy_checkins", "monthly", "monthly_series", "social_posts", "bank_expenses",
    "agent_connections", "agent_runs", "executive_items",
)
CATALOG = """CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL,
    created TEXT NOT NULL, day TEXT NOT NULL, revision INTEGER NOT NULL,
    bytes INTEGER NOT NULL, modified INTEGER NOT NULL, digest TEXT NOT NULL
)"""


def _clock():
    return dt.datetime.now(dt.timezone.utc)


def _file_ok(path):
    info = path.lstat()
    return (stat.S_ISREG(info.st_mode) and info.st_nlink == 1
            and (os.name != "posix" or (info.st_uid == os.getuid() and not info.st_mode & 0o077)))


def _revision(db):
    return db.execute("SELECT COALESCE(MAX(id),0) FROM audit").fetchone()[0]


def _owner(db):
    srv.check(srv.is_personal(db), "Only a Live workspace can use backups.", 403)
    owner = db.execute("SELECT id FROM accounts WHERE admin=1 AND active=1").fetchone()
    srv.check(owner, "Live owner required.", 403)
    return owner[0]


def _tables(db):
    return {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")}


def _columns(db, table):
    return tuple(r[1] for r in db.execute(f'PRAGMA table_info("{table}")'))


def _digest(path):
    check = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            check.update(chunk)
    return check.hexdigest()


def _verify(db, source, owner, revision):
    srv.check(db.execute("PRAGMA quick_check").fetchone()[0] == "ok" and
              not db.execute("PRAGMA foreign_key_check").fetchone(), VERIFY_ERROR, 409)
    srv.check(_tables(db) == set(TABLES) | {"accounts", "live_snapshot"}, VERIFY_ERROR, 409)
    identity = db.execute("SELECT format, owner, revision FROM live_snapshot").fetchone()
    srv.check(identity and tuple(identity) == (1, owner, revision), VERIFY_ERROR, 409)
    for table in TABLES:
        srv.check(_columns(source, table) == _columns(db, table),
                  "This backup uses a different record format.", 409)
    for table in ("feedback_campaigns", "survey_forms"):
        srv.check(not db.execute(f"SELECT 1 FROM {table} WHERE token IS NOT NULL LIMIT 1").fetchone(),
                  VERIFY_ERROR, 409)


def _copy(data, target, table, sanitize=False):
    columns = _columns(data, table)
    # All identifiers come from the app schema, never a user path or request.
    selection = ", ".join("NULL" if sanitize and key == "token" else '"' + key.replace('"', '""') + '"'
                          for key in columns)
    cursor = data.execute(f'SELECT {selection} FROM "{table}" ORDER BY rowid')
    target.executemany(f'INSERT INTO "{table}" VALUES ({",".join("?" for _ in columns)})', cursor)


def _snapshot(live, path, owner, revision):
    srv.check(_tables(live) == set(TABLES) | PRIVATE,
              "Live data uses a different record format. Update the application before backing up.", 409)
    # Build a filtered database from a consistent WAL snapshot. No account
    # verifiers or receiver credentials are ever staged in the backup folder.
    # SQLite's unnamed temporary database keeps memory use bounded for receipts.
    with closing(sqlite3.connect("")) as filtered, closing(sqlite3.connect(str(path))) as out:
        filtered.execute("PRAGMA foreign_keys=ON")
        with filtered:
            filtered.execute("CREATE TABLE live_snapshot(format INTEGER,owner TEXT,revision INTEGER)")
            filtered.execute("INSERT INTO live_snapshot VALUES(1,?,?)", (owner, revision))
            filtered.execute("CREATE TABLE accounts(id TEXT PRIMARY KEY)")
            filtered.executemany("INSERT INTO accounts SELECT ?", live.execute("SELECT id FROM accounts"))
            for table in TABLES:
                sql = live.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()[0]
                filtered.execute(sql)
                _copy(live, filtered, table, sanitize=True)
        filtered.backup(out)
        _verify(out, live, owner, revision)


def _remember_records(db):
    # Rebuilding a table must not create fake "deleted" and "recreated"
    # versions for every unchanged employee, project and payroll run.
    db.execute("""CREATE TEMP TABLE before_restore (
                    kind TEXT, item TEXT, data TEXT, PRIMARY KEY(kind, item))""")
    for kind, table in versions.TABLES.items():
        db.execute(f'INSERT INTO before_restore SELECT ?,id,data FROM "{table}"', (kind,))


def _record_changes(db, owner):
    now = srv.now()
    for kind, table in versions.TABLES.items():
        db.execute(f"""INSERT INTO changes(kind,item,at,actor,action,data)
                        SELECT :kind, current.id, :at, :actor, 'backup.restore', current.data
                        FROM "{table}" current
                        LEFT JOIN before_restore prior ON prior.kind=:kind AND prior.item=current.id
                        WHERE prior.data IS NOT current.data
                        UNION ALL
                        SELECT :kind, prior.item, :at, :actor, 'backup.restore', NULL
                        FROM before_restore prior
                        LEFT JOIN "{table}" current ON prior.item=current.id
                        WHERE prior.kind=:kind AND current.id IS NULL""",
                   {"kind": kind, "at": now, "actor": owner})


def _apply(db, backup, owner, key, safety):
    # Keep current access only when the same active employee or published
    # survey is still present. Never reinstate an old PIN or a retired link.
    pins = db.execute("""SELECT p.*,e.code FROM worker_pin p JOIN employee e ON e.id=p.person
                        WHERE json_extract(e.data,'$.active')=1""").fetchall()
    links = db.execute("SELECT id,token,spec FROM survey_forms WHERE token IS NOT NULL AND status='open'").fetchall()
    campaigns = db.execute("SELECT id,token,title FROM feedback_campaigns WHERE token IS NOT NULL").fetchall()
    user = {"id": owner}
    _remember_records(db)
    db.execute("PRAGMA defer_foreign_keys=ON")
    for table in reversed(TABLES):
        db.execute(f'DELETE FROM "{table}"')
    for table in TABLES:
        _copy(backup, db, table)
    db.executemany("""INSERT INTO worker_pin(person,salt,verifier,rounds)
        SELECT id,?,?,? FROM employee WHERE id=? AND code=? AND json_extract(data,'$.active')=1""",
        [(p["salt"], p["verifier"], p["rounds"], p["person"], p["code"]) for p in pins])
    db.executemany("""UPDATE survey_forms SET token=? WHERE id=? AND status='open' AND spec=?""",
                   [(r["token"], r["id"], r["spec"]) for r in links])
    db.execute("UPDATE survey_forms SET status='closed' WHERE status='open' AND token IS NULL")
    db.executemany("UPDATE feedback_campaigns SET token=? WHERE id=? AND title=?",
                   [(r["token"], r["id"], r["title"]) for r in campaigns])
    srv.check(not db.execute("PRAGMA foreign_key_check").fetchone(), VERIFY_ERROR, 409)
    _record_changes(db, owner)
    srv.audit(db, user, "backup.restore", key, {"safety": safety})


class BackupService:
    def __init__(self, db_file):
        self.file = Path(db_file) if isinstance(db_file, (str, Path)) else None
        self.directory = self.file.parent / "backups" / "live" if self.file else None
        self.index = self.directory / "catalog.sqlite3" if self.directory else None
        self._lock = threading.RLock()
        self._stop = threading.Event()
        self._thread = None
        self._warning = ""

    def _prepare(self):
        srv.check(self.file and self.file.is_file() and not self.file.is_symlink(), STORAGE_ERROR, 409)
        with srv.database(self.file) as live:
            _owner(live)
        for path in (self.directory.parent, self.directory):
            path.mkdir(mode=0o700, exist_ok=True)
            info = path.lstat()
            srv.check(stat.S_ISDIR(info.st_mode) and (os.name != "posix" or
                      (info.st_uid == os.getuid() and not info.st_mode & 0o077)), STORAGE_ERROR, 409)
        try:
            fd = os.open(self.index, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            srv.check(_file_ok(self.index), STORAGE_ERROR, 409)
        else:
            os.close(fd)
        with srv.database(self.index, write=True) as catalog:
            catalog.execute(CATALOG)

    def _path(self, key):
        return self.directory / (srv.uid({"id": key}) + ".sqlite3")

    def _valid(self, row, full=False):
        try:
            path = self._path(row["id"])
            if not _file_ok(path):
                return False
            info = path.stat()
            if info.st_size != row["bytes"]:
                return False
            # Restore always rechecks the bytes, independent of modification time.
            return (not full and info.st_mtime_ns == row["modified"]) or _digest(path) == row["digest"]
        except (OSError, srv.Problem):
            return False

    def _create(self, db, kind):
        owner, rev = _owner(db), _revision(db)
        # The catalog transaction serializes different running Mac windows.
        with srv.database(self.index, write=True) as catalog:
            now = _clock()
            stamp = now.isoformat(timespec="milliseconds").replace("+00:00", "Z")
            day = now.astimezone(UB).date().isoformat()
            if kind == "daily":
                rows = catalog.execute("""SELECT * FROM snapshots WHERE owner=? AND day=? AND kind='daily'
                                          ORDER BY created DESC""", (owner, day))
                for row in rows:
                    if self._valid(row):
                        return row["id"]
            key = str(uuid.uuid4())
            final = self._path(key)
            fd, tmp = tempfile.mkstemp(dir=self.directory, prefix=".pending-", suffix=".part")
            os.close(fd)
            try:
                _snapshot(db, Path(tmp), owner, rev)
                info = os.stat(tmp)
                checksum = _digest(Path(tmp))
                os.replace(tmp, final)
                # Persist the directory entry before allowing the live restore to write.
                if os.name == "posix":
                    fd = os.open(self.directory, os.O_RDONLY | os.O_DIRECTORY)
                    try:
                        os.fsync(fd)
                    finally:
                        os.close(fd)
                catalog.execute("INSERT INTO snapshots VALUES (?,?,?,?,?,?,?,?,?)",
                                (key, owner, kind, stamp, day, rev, info.st_size, info.st_mtime_ns, checksum))
            finally:
                Path(tmp).unlink(missing_ok=True)
        if kind == "daily":
            self._prune(owner)
        return key

    def _prune(self, owner):
        with srv.database(self.index, write=True) as catalog:
            rows = catalog.execute("""SELECT * FROM snapshots WHERE owner=? AND kind='daily'
                                      ORDER BY created DESC, rowid DESC""", (owner,)).fetchall()
            seen = 0
            for row in rows:
                if self._valid(row):
                    seen += 1
                    if seen > DAILY_LIMIT and self._valid(row, full=True):
                        self._path(row["id"]).unlink()
                        catalog.execute("DELETE FROM snapshots WHERE id=?", (row["id"],))

    def _status(self):
        with srv.database(self.file) as db:
            owner, rev = _owner(db), _revision(db)
        with srv.database(self.index) as catalog:
            rows = catalog.execute("SELECT * FROM snapshots WHERE owner=? ORDER BY created DESC, rowid DESC",
                                   (owner,)).fetchall()
        entries = [dict(id=row["id"], kind=row["kind"], created=row["created"], revision=row["revision"],
                        bytes=row["bytes"], verified=self._valid(row)) for row in rows]
        daily = next((e["created"] for e in entries if e["kind"] == "daily" and e["verified"]), "")
        warning = self._warning
        if not warning and any(not e["verified"] for e in entries):
            warning = "Some backup files are missing or damaged. Create a new backup."
        return dict(ok=True, backups=entries, latestDaily=daily, workspaceRev=rev, warning=warning)

    def _restore(self, body):
        key = srv.uid(body)
        revision = srv.amount(body, "revision")
        srv.check(body.get("confirm") == "RESTORE", "Confirm this restore on the Mac.")
        # BEGIN IMMEDIATE blocks other writers, including older Live launchers.
        # The safety point is durable before any changes to the live tables.
        with srv.database(self.file, write=True) as db:
            owner = _owner(db)
            srv.check(_revision(db) == revision, "Records changed. Review the latest workspace first.", 409)
            with srv.database(self.index) as catalog:
                row = catalog.execute("SELECT * FROM snapshots WHERE owner=? AND id=?", (owner, key)).fetchone()
            srv.check(row and self._valid(row, full=True), VERIFY_ERROR, 409)
            uri = self._path(key).resolve().as_uri() + "?mode=ro&immutable=1"
            with closing(sqlite3.connect(uri, uri=True)) as backup:
                backup.execute("PRAGMA trusted_schema=OFF")
                _verify(backup, db, owner, row["revision"])
                safety = self._create(db, "safety")
                _apply(db, backup, owner, key, safety)
        return key

    def manage(self, body):
        with self._lock:
            action = body.get("action")
            srv.check(action in ("backup.status", "backup.create", "backup.restore"), "Unknown backup action.")
            fields = {"action", "id", "revision", "confirm"} if action == "backup.restore" else {"action"}
            srv.check(set(body) == fields, "Unexpected backup option.")
            try:
                self._prepare()
                if action == "backup.create":
                    with srv.database(self.file) as db:
                        self._create(db, "manual")
                restored = self._restore(body) if action == "backup.restore" else None
                result = self._status()
                if restored:
                    result["restored"] = restored
                return result
            except (OSError, ValueError, sqlite3.Error) as exc:
                raise srv.Problem(STORAGE_ERROR, 409) from exc

    def daily(self):
        with self._lock:
            try:
                self._prepare()
                with srv.database(self.file) as db:
                    key = self._create(db, "daily")
                self._warning = ""
                return key
            except (OSError, ValueError, sqlite3.Error, srv.Problem):
                self._warning = "Daily backup unavailable. Check free space and private folder access."
                return None

    def _run(self):
        while not self._stop.is_set():
            self.daily()
            self._stop.wait(300)

    def start(self):
        if self.file and self.file.is_absolute() and self.file.is_file() and self._thread is None:
            self._thread = threading.Thread(target=self._run, daemon=True, name="Oyudent backups")
            self._thread.start()

    def stop(self):
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=2)

