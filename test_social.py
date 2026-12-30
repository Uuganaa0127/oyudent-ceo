"""Content planner integration through the local app's in-memory HTTP test client."""
from pathlib import Path
import unittest

import server
import test_server as fixtures


class ContentCalendarTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.post = dict(title="Course seats", brand="Oyudent LLC", channel="Facebook", format="Post",
                         caption="Registration opens today.", date="2028-02-29", time="09:45", rev=0)

    def write(self, expected=200, **kw):
        return self.app.act(self.owner, "social.save", expected, **{**self.post, **kw}).body

    def move(self, source, status, expected=200, confirmed=False):
        return self.app.act(self.owner, "social.transition", expected, id=source["id"], rev=source["rev"],
                            status=status, confirmed=confirmed).body

    def posts(self):
        return self.app.state(self.owner)["social"]["posts"]

    def test_order_employee_restart_and_rights(self):
        staff = self.app.staff(self.owner)
        worker = self.app.act(self.owner, "hr.save", code="C1", company="Centech LLC", name="Employee",
                              dept="Marketing", mode="monthly", rate=0, scheduled=160,
                              overtimeRate=0, rev=0, contract="full").body["id"]
        a = self.write(owner=worker)
        b = self.write(brand="Centech LLC", channel="Instagram", time="09:30", format="Reel")
        c = self.write(date="2029-01-01")
        self.app.srv.db_file = server.initialize(Path(self.app.directory.name))
        items = self.posts()
        self.assertEqual([r["id"] for r in items], [b["id"], a["id"], c["id"]])
        self.assertEqual(items[1]["owner"], worker)
        self.assertEqual(self.app.state(staff)["social"], {})
        self.app.act(staff, "social.save", 403, **self.post)
        self.app.act("", "social.save", 401, **self.post)

    def test_review_and_manual_publish(self):
        draft = self.write()
        self.move(draft, "scheduled", 409)
        review = self.move(draft, "review")
        self.move(draft, "review", 409)
        self.write(409, id=draft["id"], rev=review["rev"])
        self.app.act(self.owner, "social.remove", 409, id=review["id"], rev=review["rev"])
        approved = self.move(review, "approved")
        self.assertIn("approvedAt", self.posts()[0])
        scheduled = self.move(approved, "scheduled")
        self.move(scheduled, "posted", 400)
        published = self.move(scheduled, "posted", confirmed=True)
        self.assertTrue(self.posts()[0]["postedAt"])
        scheduled = self.move(published, "scheduled")
        self.assertNotIn("postedAt", self.posts()[0])
        draft = self.move(scheduled, "draft")
        self.assertNotIn("approvedAt", self.posts()[0])
        updated = self.write(id=draft["id"], rev=draft["rev"], title="Edited", date="2029-10-09")
        self.assertEqual(self.posts()[0]["title"], "Edited")
        self.app.act(self.owner, "social.remove", id=updated["id"], rev=updated["rev"])
        self.assertEqual(self.posts(), [])

    def test_malformed_and_blank(self):
        for change in (dict(brand=""), dict(title="  "), dict(status="approved"), dict(channel="bad"),
                       dict(format="bad"), dict(time="1:05"), dict(time="24:00"), dict(date="2027-02-29"),
                       dict(project=fixtures.key()), dict(owner=fixtures.key()), dict(caption="x"*8001)):
            self.write(400, **change)
        self.move(self.write(caption=" "), "review", 400)
        self.assertEqual(self.posts()[0]["status"], "draft")
