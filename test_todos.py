"""Exercise personal Command to-dos through the app's HTTP handler."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import unittest

import server
import test_server as fixtures


class TodoTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()

    def test_save_complete_reopen_and_remove(self):
        app = self.app
        self.assertEqual(app.state(self.owner)["todos"], [])
        first = app.act(self.owner, "todos.save", title="  Өнөөдөр  ").body
        item = dict(id=first["id"], rev=1, title="Өнөөдөр", due="", done=False, topic="")
        self.assertEqual(first, dict(ok=True, **item))
        app.act(self.owner, "todos.save", rev=0, title="Later", due="2028-02-29")
        app.act(self.owner, "todos.save", **{**item, "done": True, "title": "Updated"})
        rows = app.state(self.owner)["todos"]
        self.assertEqual(rows[0]["title"], "Later")
        self.assertEqual(rows[1], {**item, "title": "Updated", "done": True, "rev": 2})
        app.act(self.owner, "todos.save", id=item["id"], done=False, rev=2, due="2027-01-01")
        first, second = app.state(self.owner)["todos"]
        self.assertEqual(first, {**item, "title": "Updated", "rev": 3, "due": "2027-01-01"})
        app.act(self.owner, "todos.remove", id=first["id"], rev=3)
        app.act(self.owner, "todos.save", 404, **first)
        self.assertEqual(app.state(self.owner)["todos"], [second])

    def test_account_isolation_and_shared_history(self):
        app = self.app
        staff = app.staff(self.owner)
        other = app.staff(self.owner, "other@example.test")
        self.assertNotIn("todos", app.state())
        app.act("", "todos.save", 401, title="Anonymous")
        title = "Confidential personal reminder"
        owner_id = app.state(self.owner)["user"]["id"]
        key = app.act(staff, "todos.save", title=title, owner=owner_id).body["id"]
        for cookie in (self.owner, other):
            self.assertEqual(app.state(cookie)["todos"], [])
            app.act(cookie, "todos.save", 404, id=key, rev=1, title="Edited")
            app.act(cookie, "todos.remove", 404, id=key, rev=1)
        self.assertEqual(app.state(staff)["todos"][0]["title"], title)
        self.assertNotIn(title, server.dump(app.act(self.owner, "versions.list").body))
        self.assertNotIn(title, server.dump(app.act(self.owner, "executive.export").body))
        with server.database(app.srv.db_file) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM changes WHERE item=?", (key,)).fetchone()[0], 0)

    def test_stale_writes(self):
        app = self.app
        key = app.act(self.owner, "todos.save", title="One").body["id"]

        def edit(title):
            return app.send(dict(action="todos.save", id=key, rev=1, title=title), cookie=self.owner).status

        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(edit, ["Two", "Three"])), [200, 409])
        app.act(self.owner, "todos.remove", 409, id=key, rev=1)
        self.assertEqual(app.state(self.owner)["todos"][0]["rev"], 2)

    def test_invalid_inputs(self):
        app = self.app
        for change in (dict(title=" "), dict(title="x"*241), dict(due="2027-02-29"),
                       dict(due="20271231"), dict(due=True), dict(done=1), dict(rev=2), dict(id=None)):
            with self.subTest(change=change):
                app.act(self.owner, "todos.save", 400, **{"title": "Valid", **change})
        self.assertEqual(app.state(self.owner)["todos"], [])

    def test_topic_reassignment_unlink_and_task_removal(self):
        app, owner = self.app, self.owner
        key = app.act(owner, "todos.save", title="Call supplier", topic="finance").body["id"]
        for rev, patch, expected in [
                (1, {"done": True}, "finance"), (2, {"topic": "salary"}, "salary"),
                (3, {"topic": ""}, ""), (4, {"topic": "agents"}, "agents")]:
            saved = app.act(owner, "todos.save", id=key, rev=rev, **patch).body
            self.assertEqual(saved["topic"], expected)
            self.assertEqual(app.state(owner)["todos"][0]["topic"], expected)
        app.act(owner, "todos.remove", id=key, rev=5)
        with server.database(app.srv.db_file) as db:
            self.assertIsNone(db.execute("SELECT 1 FROM personal_todo_topics").fetchone())

    def test_topic_access_and_private_note_deletion(self):
        app = self.app
        staff = app.staff(self.owner)
        note = app.act(staff, "mindmap.add", parent="delivery", rev=0, title="Private note").body["id"]
        key = app.act(staff, "todos.save", title="Prepare team meeting", topic=note).body["id"]
        self.assertEqual(app.state(staff)["todos"][0]["topic"], note)
        app.act(self.owner, "todos.save", 400, title="Unauthorized", topic=note)
        for value in ("agents", "salary", "@yearplan", key, None, {}, "made up"):
            with self.subTest(topic=value):
                app.act(staff, "todos.save", 400, id=key, rev=1, topic=value)
        self.assertEqual(app.state(staff)["todos"][0]["topic"], note)
        app.act(staff, "mindmap.remove", rev=1, id=note)
        self.assertEqual(app.state(staff)["todos"][0]["topic"], "")
        saved = app.act(staff, "todos.save", id=key, rev=1, topic=note, done=True).body
        self.assertEqual(saved["topic"], "")
        self.assertTrue(saved["done"])
        app.act(staff, "todos.save", 400, id=key, rev=2, topic=note)

    def test_previous_workspace_upgrade_keeps_tasks(self):
        app = self.app
        key = app.act(self.owner, "todos.save", title="Existing task").body["id"]
        # Simulate the 2.6.7 schema in this test's temporary database.
        with server.database(app.srv.db_file, write=True) as db:
            db.execute("DROP TABLE personal_todo_topics")
        app.srv.db_file = server.initialize(app.directory.name)
        self.assertEqual(app.state(self.owner)["todos"][0]["topic"], "")
        app.act(self.owner, "todos.save", id=key, rev=1, topic="delivery")
        app.srv.db_file = server.initialize(app.directory.name)
        self.assertEqual(app.state(self.owner)["todos"][0]["topic"], "delivery")

    def test_live_workspace_restart(self):
        app = self.app
        folder = Path(app.directory.name) / "live"
        app.srv.personal = app.srv.live = True
        app.srv.lan = False
        app.srv.db_file = server.initialize(folder, personal=True)
        app.act("", "todos.save", title="Keep this")
        app.srv.db_file = server.initialize(folder, personal=True)
        self.assertEqual(app.state()["todos"][0]["title"], "Keep this")
