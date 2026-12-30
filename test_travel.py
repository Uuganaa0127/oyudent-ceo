"""Overseas course drafts against isolated local and protected workspaces."""
import base64
import io
import unittest
from xml.etree import ElementTree as ET
import zipfile

import server
import test_server as fixtures


class TravelTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.act = self.app.act
        self.owner = self.app.owner()
        self.course = self.act(self.owner, "workflow.start", kind="course", dept="Training",
                               title="CAD <training>", due="2028-02-29").body["id"]
        self.payload = dict(course=self.course, rev=0, role="teacher", lang="en", name="External A",
                            company="Oyudent LLC", host="CAD & Studio", location="Seoul, Korea",
                            start="2028-02-27", end="2028-03-02", reportDue="2028-03-07", fee=850000,
                            airfare="company", lodging="host", allowance="shared", recipient="Course lead",
                            notes="Discuss tickets\nReview materials.")

    def save(self, expected=200, **overrides):
        return self.act(self.owner, "travel.save", expected, **{**self.payload, **overrides}).body

    def items(self):
        return self.app.state(self.owner)["travel"]["items"]

    def test_role_defaults_hr_and_external_names(self):
        one = self.save()
        self.save(role="staff", lang="mn", name="Туяа")
        person = self.act(self.owner, "hr.save", name="Ану", dept="Training", rev=0, contract="full",
                          mode="monthly", scheduled=160, rate=0, overtimeRate=0, code="T11").body["id"]
        self.save(role="staff", person=person, name="Ignore supplied name", fee=0)
        hr, external, teacher = self.items()
        self.assertEqual([hr["name"], external["name"], teacher["name"]], ["Ану", "Туяа", "External A"])
        self.assertIn("хуваалцах", external["report"])
        self.assertIn("teaching materials", teacher["responsibilities"])
        self.assertNotEqual(hr["responsibilities"], teacher["responsibilities"])
        self.save(id=one["id"], rev=1, responsibilities="Custom scope", report="Custom summary")
        self.assertEqual(self.items()[-1]["report"], "Custom summary")
        self.assertFalse(self.app.state(self.owner)["requests"])
        self.assertFalse(self.app.state(self.owner)["coursebudget"]["items"])

    def test_validation_and_course_boundaries(self):
        for data in (dict(role="admin"), dict(lang="de"), dict(start="2028-03-03"), dict(end="2027-02-29"),
                     dict(reportDue="2028-02-28"), dict(fee=-1), dict(fee=True), dict(fee=1.5),
                     dict(recipient="   "), dict(lodging="unknown"), dict(name=""), dict(notes="x"*3001)):
            with self.subTest(data=data):
                self.save(400, **data)
        self.save(404, person=fixtures.key())
        self.save(404, course=fixtures.key())
        for kind in ("event", "project"):
            other = self.act(self.owner, "workflow.start", kind=kind, due="2028-02-29", title="Other").body
            self.save(404, course=other["id"])
        self.assertFalse(self.items())

    def test_status_history_conflicts_and_signed_lock(self):
        key = self.save()["id"]
        def status(rev, value, expected=200, **kw):
            return self.act(self.owner, "travel.status", expected, id=key, rev=rev, status=value, **kw)
        status(1, "signed", 409)
        status(1, "review")
        self.save(409, id=key, rev=1)
        self.act(self.owner, "travel.docx", 409, id=key, rev=1)
        self.save(409, id=key, rev=2, role="staff")
        self.save(id=key, rev=2)
        self.assertEqual(self.items()[0]["status"], "draft")
        status(3, "review")
        status(4, "signed", 400, signedDate="9999-01-01")
        status(4, "signed", signedDate="2025-01-01")
        self.save(409, id=key, rev=5)
        status(5, "draft", 409)
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        saved, = self.items()
        self.assertEqual((saved["status"], saved["signedDate"], saved["rev"]), ("signed", "2025-01-01", 5))
        entries = self.act(self.owner, "versions.list", kind="travel", item=key).body["entries"]
        self.assertEqual(len(entries), 5)

    def test_private_exports_and_print_use_saved_revision(self):
        key = self.save(role="staff", lang="mn", name="Туяа", report="Тайлан <жишээ>")["id"]
        ref = dict(id=key, rev=1)
        sections = self.act(self.owner, "travel.print", **ref).body["sections"]
        word = self.act(self.owner, "travel.docx", **ref, name="ignore").body["document"]
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(word))) as z:
            self.assertIsNone(z.testzip())
            for filename in z.namelist():
                ET.fromstring(z.read(filename))
            text = "".join(ET.fromstring(z.read("word/document.xml")).itertext())
            for phrase in ("Туяа", "Тайлан <жишээ>", "850,000 MNT", "CAD & Studio", "CAD <training>", "2028-03-07"):
                self.assertIn(phrase, text)
            for label, value in sections:
                self.assertIn(label, text)
                self.assertIn(value.replace("\n", ""), text)
        staff = self.app.staff(self.owner, dept="Training")
        self.assertEqual(self.app.state(staff)["travel"], {})
        for action in ("save", "print", "docx", "status"):
            self.act(staff, "travel."+action, 403, **ref)
            self.act("", "travel."+action, 401, **ref)
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent / "manager", manager=True)
        self.app.srv.manager = True
        manager = self.app.owner()
        self.assertEqual(self.app.state(manager)["travel"], {})
        self.act(manager, "travel.save", 403, **self.payload)


if __name__ == "__main__":
    unittest.main()
