"""Live backup and recovery tests. Every file belongs to a disposable workspace."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import datetime as dt
import os
import sqlite3
import threading
import unittest
from unittest import mock
from types import SimpleNamespace

import backup_service as backup
import server
import test_link_host
import test_personal
import test_server
import worker_access


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.local = test_personal.LocalTests()
        self.local.setUp()
        self.addCleanup(self.local.doCleanups)
        self.app = self.local.app
        self.file = self.app.srv.db_file
        self.app.srv.live = True
        self.service = self.app.srv.backups = backup.BackupService(self.file)
        self.addCleanup(self.service.stop)

    def control(self, name="status", expected=200, **fields):
        return self.app.act("", "backup." + name, expected, **fields).body

    def create(self):
        return self.control("create")["backups"][0]["id"]

    def restore(self, key, expected=200, **fields):
        options = dict(id=key, revision=self.app.state()["workspaceRev"], confirm="RESTORE")
        return self.control("restore", expected, **dict(options, **fields))

    def test_only_live_local_owner_can_view_or_take_snapshots(self):
        self.assertTrue(self.app.state()["backupsAvailable"])
        self.assertFalse(self.service.directory.exists())
        for context in (dict(remote=True), dict(origin="https://example.test")):
            self.assertEqual(self.app.send({"action": "backup.status"}, **context).status, 403)
        self.app.srv.live = False
        self.assertFalse(self.app.state()["backupsAvailable"])
        self.control("create", 403)
        self.app.srv.live = True
        self.app.srv.lan = True
        self.control("create", 403)
        self.app.srv.lan = False
        self.control("unknown", 400)
        self.control("create", 400, path="another")
        self.assertFalse(self.service.directory.exists())
        self.assertEqual(self.control()["backups"], [])

    def test_link_owner_cannot_restore_or_view_backup_files(self):
        web = test_link_host.LinkTests()
        web.setUp()
        self.addCleanup(web.doCleanups)
        web.srv.backups = mock.Mock()
        cookie = web.sign_in(web.codes[0]).cookie
        self.assertFalse(web.send(cookie=cookie).body["backupsAvailable"])
        for name in ("status", "create", "restore"):
            response = web.send("/api/action", data={"action": "backup." + name}, cookie=cookie)
            self.assertEqual(response.status, 403)
        web.srv.backups.manage.assert_not_called()

    def test_consistent_snapshot_restore_safety_undo_and_revision(self):
        a = self.local.act("todos.save", title="Prior work", topic="planning")
        self.local.act("submit", id=test_server.key(), plan=test_server.sample())
        baseline = self.app.state()
        key = self.create()
        self.local.act("todos.save", id=a["id"], title="Updated work", rev=1)
        self.local.act("todos.save", title="Added after backup")
        changed = self.app.state()
        result = self.restore(key)
        self.assertEqual(result["restored"], key)
        self.assertGreater(result["workspaceRev"], changed["workspaceRev"])
        safety, original = result["backups"]
        self.assertEqual((safety["kind"], original["kind"]), ("safety", "manual"))
        self.assertEqual(safety["revision"], changed["workspaceRev"])
        self.assertEqual(original["revision"], baseline["workspaceRev"])
        self.assertTrue(all(r["verified"] and r["bytes"] > 0 for r in result["backups"]))
        restored = self.app.state()
        self.assertEqual(restored["todos"], baseline["todos"])
        self.assertEqual(restored["requests"], baseline["requests"])
        self.restore(safety["id"])
        undone = self.app.state()
        self.assertEqual(undone["todos"], changed["todos"])
        self.assertEqual(undone["requests"], changed["requests"])
        self.assertGreater(undone["workspaceRev"], restored["workspaceRev"])
        with server.database(self.file) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM audit WHERE action='backup.restore'").fetchone()[0], 2)
            self.assertEqual(db.execute("PRAGMA quick_check").fetchone()[0], "ok")

    def test_reject_bad_id_stale_revision_missing_confirmation_and_sharing(self):
        key = self.create()
        for invalid in ("../oyudent.sqlite3", "oops", "", 10, None):
            self.restore(invalid, 400)
        self.restore(test_server.key(), 409)
        self.restore(key, 400, confirm="yes")
        self.control("restore", 400, id=key)
        self.local.act("todos.save", title="Saved on another PC")
        self.restore(key, 409, revision=0)
        self.app.srv.link_service = SimpleNamespace(lock=threading.RLock(), gateway=True)
        self.restore(key, 409)
        self.app.srv.link_service.gateway = None
        self.app.srv.worker_access = SimpleNamespace(lock=threading.RLock(), listener=True)
        self.restore(key, 409)
        self.assertEqual(len(self.control()["backups"]), 1)
        self.assertEqual(self.app.state()["todos"][0]["title"], "Saved on another PC")

    def test_concurrent_restores_cannot_apply_the_same_decision_twice(self):
        key = self.create()
        self.local.act("todos.save", title="Work to restore")
        revision = self.app.state()["workspaceRev"]
        def restore(_):
            try:
                backup.BackupService(self.file).manage(dict(action="backup.restore", id=key,
                                                            revision=revision, confirm="RESTORE"))
                return 200
            except server.Problem as exc:
                return exc.status
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(restore, range(2))), [200, 409])
        self.assertEqual(self.app.state()["workspaceRev"], revision + 1)
        self.assertEqual([r["kind"] for r in self.control()["backups"]], ["safety", "manual"])

    def test_restore_logs_only_real_version_changes_and_preserves_receipts(self):
        budget = test_server.key()
        self.local.act("submit", id=budget, plan=test_server.sample())
        with server.database(self.file, write=True) as db:
            db.execute("INSERT INTO expenses VALUES (?,?,?,?)", (test_server.key(), budget, "image/png", b"receipt"))
        key = self.create()
        self.local.act("submit", id=test_server.key(), plan=test_server.sample())
        with server.database(self.file, write=True) as db:
            db.execute("DELETE FROM expenses")
        safety = self.restore(key)["backups"][0]
        with server.database(self.file) as db:
            changes = db.execute("SELECT kind,item,data FROM changes WHERE action='backup.restore'").fetchall()
            self.assertEqual(len(changes), 1)
            self.assertEqual(changes[0]["kind"], "budget")
            self.assertNotEqual(changes[0]["item"], budget)
            self.assertIsNone(changes[0]["data"])
            self.assertEqual(db.execute("SELECT content FROM expenses").fetchone()[0], b"receipt")
        self.restore(safety["id"])
        with server.database(self.file) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM changes WHERE action='backup.restore'").fetchone()[0], 2)
            self.assertIsNone(db.execute("SELECT content FROM expenses").fetchone())

    def test_credentials_excluded_and_current_pin_preserved(self):
        staff = self.local.act("hr.save", rev=0, code="EMP-1", name="Staff", dept="Team",
                               contract="full", mode="monthly", scheduled=160, rate=1000000, overtimeRate=0)["id"]
        worker = worker_access.Access(self.file)
        worker.manage(dict(action="workers.setPin", person=staff, pin="9263"))
        with server.database(self.file, write=True) as db:
            old_pin = db.execute("SELECT verifier FROM worker_pin").fetchone()[0]
            owner = db.execute("SELECT id,verifier FROM accounts WHERE admin=1").fetchone()
            db.execute("INSERT INTO employee_bank VALUES (?,?,?)", (staff, "Test Bank", "00123456"))
            db.execute("INSERT INTO teams_out(id,team,secret,baseline) VALUES (?,?,?,?)",
                       ("team1", "{}", "team-private-secret", "{}"))
            db.execute("INSERT INTO sessions VALUES (?,?,?)", (b"private-session", owner[0], 10000))
            db.execute("INSERT INTO feedback_campaigns VALUES ('f','Class',NULL,'link-before','2026-01-01')")
            db.execute("INSERT INTO survey_forms VALUES ('s','t','u',1,'open','private-survey',NULL,'f','{}')")
        key = self.create()
        path = self.service._path(key)
        saved = path.read_bytes()
        for secret in (old_pin, owner["verifier"], b"team-private-secret", b"private-session",
                       b"link-before", b"private-survey"):
            self.assertNotIn(secret, saved)
        with closing(sqlite3.connect(str(path))) as archive:
            self.assertFalse(backup._tables(archive) & (backup.PRIVATE - {"accounts"}))
            self.assertEqual(backup._columns(archive, "accounts"), ("id",))
            self.assertEqual(archive.execute("SELECT bank_account FROM employee_bank").fetchone()[0], "00123456")
        worker.manage(dict(action="workers.setPin", person=staff, pin="1234"))
        with server.database(self.file, write=True) as db:
            new_pin = db.execute("SELECT verifier FROM worker_pin").fetchone()[0]
            db.execute("UPDATE feedback_campaigns SET token='new-link'")
            db.execute("UPDATE survey_forms SET status='closed', token=NULL")
            db.execute("DELETE FROM employee_bank")
            db.execute("UPDATE teams_out SET revoked=1")
        self.restore(key)
        with server.database(self.file) as db:
            self.assertNotEqual(old_pin, new_pin)
            self.assertEqual(db.execute("SELECT verifier FROM worker_pin").fetchone()[0], new_pin)
            self.assertEqual(db.execute("SELECT token FROM feedback_campaigns").fetchone()[0], "new-link")
            self.assertEqual(tuple(db.execute("SELECT status,token FROM survey_forms").fetchone()), ("closed", None))
            self.assertEqual(db.execute("SELECT bank_account FROM employee_bank").fetchone()[0], "00123456")
            self.assertEqual(db.execute("SELECT revoked FROM teams_out").fetchone()[0], 1)
        worker.manage(dict(action="workers.revoke", person=staff))
        self.restore(key)
        with server.database(self.file) as db:
            self.assertFalse(db.execute("SELECT person FROM worker_pin").fetchone())

    def test_corruption_and_missing_file_do_not_mutate_live(self):
        self.local.act("todos.save", title="Work")
        key = self.create()
        path = self.service._path(key)
        old = path.stat()
        with path.open("r+b") as out:
            out.write(b"wrong header")
        os.utime(path, ns=(old.st_atime_ns, old.st_mtime_ns))
        # Deliberately restore the file timestamps to ensure strong checks at restore.
        self.restore(key, 409)
        path.unlink()
        self.restore(key, 409)
        state = self.control()
        self.assertFalse(state["backups"][0]["verified"])
        self.assertTrue(state["warning"])
        self.assertEqual(self.app.state()["todos"][0]["title"], "Work")

    def test_failed_safety_copy_or_apply_rolls_back(self):
        key = self.create()
        self.local.act("todos.save", title="Keep me")
        rev = self.app.state()["workspaceRev"]
        with mock.patch.object(backup, "_snapshot", side_effect=OSError(str(self.file))):
            response = self.restore(key, 409)
            self.assertNotIn(str(self.file), str(response))
        self.assertEqual(len(self.control()["backups"]), 1)
        self.assertFalse(list(self.service.directory.glob("*.part")))
        previous = backup._copy
        def broken(source, dest, table, sanitize=False):
            if not sanitize and table == "personal_todos":
                raise sqlite3.OperationalError("Simulated restore failure")
            return previous(source, dest, table, sanitize)
        with mock.patch.object(backup, "_copy", side_effect=broken):
            self.restore(key, 409)
        self.assertEqual(len(self.control()["backups"]), 2)
        self.assertEqual(self.app.state()["workspaceRev"], rev)
        self.assertEqual(self.app.state()["todos"][0]["title"], "Keep me")

    def test_ub_day_and_concurrent_windows_deduplicate(self):
        date = dt.datetime(2026, 12, 30, 15, 59, tzinfo=dt.timezone.utc)
        with mock.patch.object(backup, "_clock", return_value=date) as clock:
            with ThreadPoolExecutor(max_workers=4) as pool:
                ids = list(pool.map(lambda _: backup.BackupService(self.file).daily(), range(6)))
            self.assertEqual(len(set(ids)), 1)
            self.assertIsNotNone(ids[0])
            self.assertEqual(self.service.daily(), ids[0])
            clock.return_value += dt.timedelta(minutes=1)
            self.assertNotEqual(self.service.daily(), ids[0])
            state = self.control()
            self.assertEqual(len(state["backups"]), 2)
            self.assertEqual(state["latestDaily"], state["backups"][0]["created"])
            self.assertTrue(state["latestDaily"].startswith("2026-12-30T16:00:00"))
            self.assertTrue(state["latestDaily"].endswith("Z"))

    def test_retention_keeps_manual_safety_and_unrelated_files(self):
        key = self.create()
        self.restore(key)
        other = self.service.directory / "unrelated.sqlite3"
        other.write_bytes(b"existing")
        date = dt.datetime(2026, 12, 1, 1, tzinfo=dt.timezone.utc)
        with mock.patch.object(backup, "_clock", return_value=date) as clock:
            for _ in range(backup.DAILY_LIMIT + 3):
                self.assertTrue(self.service.daily())
                clock.return_value += dt.timedelta(days=1)
        state = self.control()
        self.assertEqual(len(state["backups"]), backup.DAILY_LIMIT + 2)
        self.assertEqual(other.read_bytes(), b"existing")
        self.assertEqual(sum(s["kind"] == "daily" for s in state["backups"]), 14)
        self.assertIn(key, [s["id"] for s in state["backups"]])
        self.assertIn("safety", [s["kind"] for s in state["backups"]])

    def test_scheduled_start_recovery_and_mock_path(self):
        with mock.patch.object(backup, "_snapshot", side_effect=OSError("full")):
            self.assertIsNone(self.service.daily())
        self.assertTrue(self.control()["warning"])
        completed = threading.Event()
        original = self.service.daily
        def run():
            original()
            completed.set()
        with mock.patch.object(self.service, "daily", side_effect=run):
            self.service.start()
            self.service.start()
            self.assertTrue(completed.wait(8))
            self.service.stop()
        self.assertFalse(self.service._thread.is_alive())
        state = self.control()
        self.assertFalse(state["warning"])
        self.assertEqual(len(state["backups"]), 1)
        fake = backup.BackupService(mock.MagicMock())
        fake.start()
        fake.stop()
        self.assertIsNone(fake._thread)

    @unittest.skipUnless(os.name == "posix", "POSIX private folders")
    def test_private_permissions_and_symlink_rejection(self):
        key = self.create()
        self.assertEqual(self.service.directory.stat().st_mode & 0o777, 0o700)
        for path in (self.service._path(key), self.service.index):
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.service._path(key).unlink()
        self.service._path(key).symlink_to(self.file)
        self.assertFalse(self.control()["backups"][0]["verified"])
        self.restore(key, 409)
        self.service.directory.chmod(0o755)
        self.control("create", 409)

    def test_newer_or_incompatible_schema_never_silently_loses_records(self):
        key = self.create()
        with server.database(self.file, write=True) as db:
            db.execute("CREATE TABLE future_records(id TEXT PRIMARY KEY)")
            db.execute("INSERT INTO future_records VALUES ('do not delete')")
        self.restore(key, 409)
        self.control("create", 409)
        with server.database(self.file) as db:
            self.assertEqual(db.execute("SELECT * FROM future_records").fetchone()[0], "do not delete")


if __name__ == "__main__":
    unittest.main()
