"""Check annotation privacy and layout updates through the app's HTTP handler."""
import unittest
import mindmap
import server
import test_server as base


class MapTests(unittest.TestCase):
    def setUp(self):
        self.app = base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)

    def act(self, op, rev, expected=200, **args):
        return self.app.act(self.owner, "mindmap."+op, expected, rev=rev, **args).body

    def read(self):
        return self.app.state(self.owner)["mindmap"]

    def test_personal_access_and_stale_edits(self):
        key = self.act("add", 0, parent="finance", title="Prepare next quarter")["id"]
        self.assertNotIn("mindmap", self.app.state())
        self.assertEqual(self.app.state(self.staff)["mindmap"]["notes"], [])
        self.app.act(self.staff, "mindmap.remove", 404, rev=0, id=key)
        self.app.act("", "mindmap.toggle", 401, rev=1, id=key)
        self.act("edit", 0, 409, id=key, title="Stale")
        self.act("edit", 1, id=key, title="Сургалт", detail="Compare costs")
        self.act("toggle", 2, id=key)
        self.assertEqual(self.read()["notes"], [
            dict(id=key, title="Сургалт", parent="finance", detail="Compare costs", done=True)])

    def test_nested_notes_and_cleanup(self):
        parent = self.act("add", 0, parent="strategy", title="Plan")["id"]
        child = self.act("add", 1, parent=parent, title="Arrange meeting")["id"]
        self.act("remove", 2, 400, id=parent)
        self.act("link", 2, a=child, b="customers")
        self.act("move", 3, id=child, x=144, y=311)
        self.assertEqual(self.read()["layout"][child], [144,311])
        self.act("remove", 4, id=child)
        self.assertEqual(self.read()["layout"], {})
        self.assertEqual(self.read()["links"], [])
        self.act("remove", 5, id=parent)
        self.assertEqual(self.read()["notes"], [])

    def test_new_roots_and_existing_layout(self):
        self.act("move", 0, id="finance", x=340, y=250)
        self.act("link", 1, a="team", b="delivery")
        salary = self.act("add", 2, parent="salary", title="Payroll review")["id"]
        self.act("add", 3, parent=salary, title="Check hours")
        self.act("move", 4, id="agents", x=660, y=155)
        self.act("link", 5, a="salary", b="agents")
        doc = self.read()
        self.assertEqual(doc["notes"][1]["parent"], salary)
        self.assertEqual(doc["layout"], {"finance":[340,250],"agents":[660,155]})
        self.assertEqual(doc["links"], [["delivery","team"],["agents","salary"]])
        self.assertEqual(len(mindmap.roots(self.app.state(self.owner)["user"])), 11)

    def test_staff_cannot_annotate_owner_roots(self):
        for root in ("salary", "agents"):
            self.app.act(self.staff, "mindmap.add", 400, rev=0, parent=root, title="Private")
            self.app.act(self.staff, "mindmap.link", 400, rev=0, a="team", b=root)
            self.app.act(self.staff, "mindmap.move", 400, rev=0, id=root, x=341, y=156)
        self.app.act(self.staff, "mindmap.add", rev=0, parent="customers", title="Results")
        self.assertEqual(len(mindmap.roots(self.app.state(self.staff)["user"])), 9)
        self.assertEqual(self.app.state(self.staff)["mindmap"]["rev"], 1)

    def test_hidden_topics_do_not_leak_after_role_change(self):
        note = self.act("add", 0, parent="salary", title="Private")["id"]
        child = self.act("add", 1, parent=note, title="Private child")["id"]
        self.act("link", 2, a=child, b="delivery")
        self.act("move", 3, id="agents", x=220, y=110)
        user = dict(self.app.state(self.owner)["user"], admin=False)
        with server.database(self.app.srv.db_file, write=True) as db:
            self.assertEqual(mindmap.state(db,user), dict(notes=[],links=[],layout={},rev=4))
            with self.assertRaises(server.Problem):
                mindmap.operate(db,user,dict(action="mindmap.toggle",rev=4,id=child))
            mindmap.operate(db,user,dict(action="mindmap.reset",rev=4))
        doc = self.read()
        self.assertEqual(len(doc["notes"]), 2)
        self.assertEqual(len(doc["links"]), 1)
        self.assertEqual(doc["layout"]["agents"], [220,110])

    def test_invalid_and_reversible_links(self):
        self.act("link", 0, 400, a="team", b="team")
        self.act("link", 0, 400, a="team", b="missing")
        self.act("link", 0, a="team", b="delivery")
        self.assertEqual(self.read()["links"], [["delivery","team"]])
        self.act("link", 1, a="delivery", b="team")
        self.assertEqual(self.read()["links"], [])

    def test_layout_and_depth_limit(self):
        self.act("move", 0, 400, id="customers", x=999, y=120)
        self.act("move", 0, 400, id="finance", x=301, y=400)
        self.act("move", 0, id="planning", x=132, y=390)
        self.act("reset", 1)
        self.assertEqual(self.read()["layout"], {})
        self.act("add", 2, 400, parent="missing", title="Orphan")
        parent = "team"
        for i in range(6):
            parent = self.act("add", i+2, parent=parent, title=str(i))["id"]
        self.act("add", 8, 400, parent=parent, title="Too deep")
        self.assertEqual(len(self.read()["notes"]), 6)
