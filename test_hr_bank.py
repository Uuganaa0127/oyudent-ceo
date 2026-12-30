"""Private salary account tests with disposable CEO and manager databases."""
from pathlib import Path
import unittest

import server
import test_server


class EmployeeBankTests(unittest.TestCase):
    def setUp(self):
        self.app = test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner, dept="Lab")
        self.person = self.app.state(self.staff)["user"]["id"]
        self.profile = dict(person=self.person, name="Staff", code="LAB-1", dept="Lab",
                            mode="monthly", contract="full", rate=3_000_000, scheduled=0,
                            overtimeRate=0, taxEnabled=True, taxBase=2_500_000, mealRate=10_000)
        self.bank = dict(bankName="Туршилтын банк", bankAccount="000123456789")

    def save(self, rev, expected=200, **changes):
        return self.app.act(self.owner, "hr.save", expected, rev=rev, **{**self.profile, **changes}).body

    def details(self, rev, expected=200):
        return self.app.act(self.owner, "hr.bankDetails", expected, person=self.person, rev=rev).body

    def assert_private(self, value):
        text = server.dump(value)
        for token in ("bankName", "bankAccount", "bankProfiles", *self.bank.values()):
            self.assertNotIn(token, text)

    def test_text_and_mask_survive_restart_and_profile_restore(self):
        self.assert_private(self.save(0, **self.bank))
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        state = self.app.state(self.owner)
        self.assertNotIn(self.bank["bankAccount"], server.dump(state))
        self.assertEqual(state["hr"]["bankProfiles"][self.person],
                         dict(bankName=self.bank["bankName"], maskedAccount="•••• 6789"))
        self.assert_private(state["hr"]["records"])
        self.assertEqual(self.details(1)["bankAccount"], self.bank["bankAccount"])
        self.save(1, title="Technician")  # Older clients omit the banking fields.
        self.details(1, 409)
        self.assertEqual(self.details(2)["bankAccount"], self.bank["bankAccount"])
        self.save(2, bankName="New test bank", bankAccount="mn00 0000-1000 2345 6789")
        history = self.app.act(self.owner, "versions.list", kind="employee", item=self.person).body
        self.assert_private(history)
        latest, _, first = history["entries"]
        snapshot = self.app.act(self.owner, "versions.detail", seq=latest["seq"]).body
        self.assert_private(snapshot)
        self.assertNotIn("MN000000100023456789", server.dump(snapshot))
        self.app.act(self.owner, "versions.restore", seq=first["seq"], latest=latest["seq"])
        self.assertEqual(self.details(4)["bankAccount"], "MN000000100023456789")
        self.save(4, bankName="", bankAccount="")
        self.details(5, 404)
        self.assertNotIn(self.person, self.app.state(self.owner)["hr"]["bankProfiles"])

    def test_invalid_and_stale_updates_roll_back(self):
        self.save(0, **self.bank)
        for changes in (dict(bankName="Only a bank"), dict(bankAccount="123456789"),
                        dict(bankName=None, bankAccount="123456789"),
                        dict(bankName="A"*121, bankAccount="123456789"),
                        dict(bankName="Bank\nOther", bankAccount="12345678")):
            self.save(1, 400, **changes)
        for value in (None, True, 123456789, [], "", "12", "00123<script>", "0"*35,
                      "000\u202e12345678", "1234.5678", "=000123456789"):
            self.save(1, 400, bankName="Test", bankAccount=value)
        self.save(0, 409, bankName="", bankAccount="")
        self.assertEqual(self.details(1)["bankAccount"], self.bank["bankAccount"])

    def test_private_from_team_agents_payroll_and_audit(self):
        self.save(0, **self.bank)
        self.app.act(self.staff, "hr.bankDetails", 403, person=self.person, rev=1)
        self.app.act("", "hr.bankDetails", 401, person=self.person, rev=1)
        self.app.act(self.staff, "hr.save", 403, **self.profile, rev=1, **self.bank)
        self.assert_private(self.app.state(self.staff))
        self.assert_private(self.app.act(self.owner, "executive.export").body)
        self.app.act(self.owner, "agents.all", lang="en")
        self.assert_private(self.app.state(self.owner)["agents"])
        schedule = dict(period="2026-02", workdays=20, hoursPerDay=8)
        self.app.act(self.owner, "payroll.schedule", rev=0, **schedule)
        employee = dict(person=self.person, rows=[dict(date=f"2026-02-{d:02}", hours=8) for d in range(1,21)])
        preview = self.app.act(self.owner, "payroll.attendancePreview", items=[employee], **schedule).body
        self.assertIn("entry", preview["items"][0])
        self.assert_private(preview)
        self.details(1)
        with server.database(self.app.srv.db_file) as db:
            log = [tuple(r) for r in db.execute("SELECT action,object_id,metadata FROM audit")]
        self.assertIn(("hr.bankDetails", self.person, "{}"), log)
        self.assert_private(log)

    def test_manager_cannot_read_or_update_accounts_even_with_pay_access(self):
        self.save(0, **self.bank)
        starter = self.app.act(self.owner, "exchange.issue", manager="Lead", dept="Lab", pay=True).body["packet"]
        self.assert_private(starter)
        original = self.app.srv.db_file
        self.app.srv.db_file = server.initialize(Path(self.app.directory.name)/"manager", manager=True)
        lead = self.app.owner()
        accepted = self.app.send(dict(action="exchange.accept", packet=starter),
                                 path="/api/transfer", cookie=lead)
        self.assertEqual(accepted.status, 200)
        self.assert_private(self.app.state(lead))
        self.app.act(lead, "hr.bankDetails", 403, person=self.person, rev=1)
        edit = {k:v for k,v in self.profile.items() if k not in ("taxEnabled", "taxBase", "mealRate")}
        self.app.act(lead, "hr.save", 403, rev=1, **edit, **self.bank)
        self.app.act(lead, "hr.save", rev=1, title="Technician", **edit)
        packet = self.app.act(lead, "exchange.export").body["packet"]
        self.assert_private(packet)
        self.app.srv.db_file = original
        review = self.app.send(dict(action="exchange.preview", packet=packet),
                               path="/api/transfer", cookie=self.owner)
        self.assertEqual(review.status, 200)
        applied = self.app.send(dict(action="exchange.apply", packet=packet,
                                     selected=["employee:"+self.person], review=review.body["review"]),
                                path="/api/transfer", cookie=self.owner)
        self.assertEqual(applied.status, 200)
        self.assertEqual(self.details(2)["bankAccount"], self.bank["bankAccount"])


if __name__ == "__main__":
    unittest.main()
