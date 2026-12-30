"""Employee, account-link, leave, revision and safe-upgrade integration tests."""
import contextlib
import sqlite3
import unittest
from pathlib import Path

import server
import test_server as base
import versions


class EmployeeTests(unittest.TestCase):
    def setUp(self):
        self.app = base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.ceo = self.app.owner()
        self.worker = self.app.staff(self.ceo)
        self.pid = self.app.state(self.worker)["user"]["id"]
        self.data = dict(name="Coordinator",code="OB-1",dept="Sales",rate=17009,scheduled=160,
                         overtimeRate=21002,rev=0,mode="hourly",contract="part",title="Assistant",
                         notes="Confidential annual review",start="2026-01-01")
        self.act = self.app.act

    def save(self,expected=200,**kw):
        response=self.act(self.ceo,"hr.save",expected,**{**self.data,**kw})
        return response.body.get("id")

    def test_private_roles_and_stale_writes(self):
        self.act(self.worker,"hr.save",403,**self.data)
        key=self.save(person=self.pid)
        self.assertEqual(key,self.pid)
        self.save(409,person=self.pid)
        self.save(409,code="ob-1")
        self.save(400,code="X",end="2020-01-01")
        for action in ("versions.list","versions.detail","versions.restore","hr.invite"):
            self.act(self.worker,action,403,person=key)
        private=self.app.state(self.worker)
        self.assertEqual(private["hr"]["records"],[])
        self.assertNotIn(self.data["notes"],server.dump(private))
        person=next(r for r in self.app.state(self.ceo)["hr"]["records"] if r["person"]==key)
        self.assertEqual(person["dept"],"Сургалт")
        self.assertNotIn("17009",server.dump(self.act(self.ceo,"executive.export").body))

    def test_company_edit_and_legacy_client_preservation(self):
        def company(key):
            return next(r["company"] for r in self.app.state(self.ceo)["hr"]["records"]
                        if r["person"] == key)
        key=self.save(company="  Шинэ компани ХХК  ")
        self.assertEqual(company(key),"Шинэ компани ХХК")
        self.assertNotIn("Шинэ компани",server.dump(self.app.state(self.worker)))
        self.save(person=key,rev=1,title="Sales lead")
        self.assertEqual(company(key),"Шинэ компани ХХК")
        self.save(400,person=key,rev=2,company="x"*121)
        self.save(400,person=key,rev=2,company=[])
        self.save(person=key,rev=2,company="Centech LLC")
        self.assertEqual(company(key),"Centech LLC")
        self.save(person=key,rev=3,company="")
        self.assertEqual(company(key),"")

    def test_private_tax_and_meal_defaults_are_optional_and_preserved(self):
        key = self.save()
        def profile():
            return next(p for p in self.app.state(self.ceo)["hr"]["records"] if p["person"] == key)
        fields = {"taxEnabled", "taxBase", "mealRate"}
        self.assertTrue(fields.isdisjoint(profile()))
        self.save(person=key, rev=1, title="Staff")
        self.assertTrue(fields.isdisjoint(profile()))
        prefs = dict(taxEnabled=True, taxBase=2231559, mealRate=10992)
        self.save(person=key, rev=2, **prefs)
        self.save(person=key, rev=3, title="New title")
        self.assertEqual({k:profile()[k] for k in fields}, prefs)
        for content in (self.app.state(self.worker), self.act(self.ceo, "executive.export").body):
            self.assertNotIn("2231559", server.dump(content))
            self.assertNotIn("mealRate", server.dump(content))
        self.save(person=key, rev=4, taxEnabled=False, mealRate=0, taxBase=0)
        self.save(person=key, rev=5)
        self.assertIs(profile()["taxEnabled"], False)
        self.assertEqual((profile()["mealRate"],profile()["taxBase"]), (0,0))
        self.save(person=key, rev=6, taxEnabled=True)
        self.assertEqual(profile()["taxBase"], 0)

    def test_fixed_month_end_payment_is_optional_private_and_preserved(self):
        key = self.save()

        def amount():
            directory = self.app.state(self.ceo)["hr"]
            self.assertTrue(directory["canSetSecondPayment"])
            return next(p["secondPayment"] for p in directory["records"] if p["person"] == key)

        self.assertEqual(amount(), 0)
        self.save(person=key, rev=1, secondPayment=755255)
        self.assertEqual(amount(), 755255)
        self.save(person=key, rev=2, title="New title")
        self.assertEqual(amount(), 755255)
        self.act(self.worker, "hr.save", 403, **self.data, secondPayment=755255)
        for content in (self.app.state(self.worker), self.act(self.ceo, "executive.export").body):
            self.assertNotIn("secondPayment", server.dump(content))
            self.assertNotIn("755255", server.dump(content))
        self.save(person=key, rev=3, secondPayment=0)
        self.assertEqual(amount(), 0)

    def test_invalid_pay_settings(self):
        for value in (1, "false", None, {}):
            self.save(400, taxEnabled=value)
        for k in ("mealRate", "taxBase", "secondPayment"):
            for value in (-1, 0.25, False, "10000", None, server.SAFE_INT + 1):
                self.save(400, **{k:value})
        key = self.save(taxEnabled=True, mealRate=10000)
        record = next(p for p in self.app.state(self.ceo)["hr"]["records"] if p["person"] == key)
        self.assertEqual(record["taxBase"], 0)

    def test_private_pay_settings_stay_private_even_with_manager_pay_access(self):
        key = self.save(taxEnabled=True, taxBase=2311222, mealRate=10999, secondPayment=755255)
        packet = self.act(self.ceo, "exchange.issue", manager="Lead", dept="Sales", pay=True).body["packet"]
        self.app.srv.db_file = server.initialize(Path(self.app.directory.name)/"manager", manager=True)
        self.app.srv.manager = True
        lead = self.app.owner()
        result = self.app.send(dict(action="exchange.accept", packet=packet),
                               path="/api/transfer", cookie=lead)
        self.assertEqual(result.status, 200)
        record = next(p for p in self.app.state(lead)["hr"]["records"] if p["person"] == key)
        self.assertEqual(record["rate"], self.data["rate"])
        self.assertTrue({"taxEnabled", "taxBase", "mealRate", "secondPayment"}.isdisjoint(record))
        self.assertNotIn("canSetSecondPayment", self.app.state(lead)["hr"])
        for k,v in (("taxEnabled", False), ("taxBase", 0), ("mealRate", 0), ("secondPayment", 0)):
            self.act(lead, "hr.save", 403, **dict(self.data, person=key, rev=1, notes="", **{k:v}))

    def test_company_import_and_optional_column(self):
        from test_roster import HEADER, FIRST, SECOND, upload
        table = HEADER.strip()+",Компани\n"+FIRST.strip()+",Oyudent LLC\n"+SECOND
        file=upload(table)
        result=self.act(self.ceo,"roster.preview",file=file).body
        self.assertEqual([r["company"] for r in result["people"]],["Oyudent LLC",""])
        self.act(self.ceo,"roster.import",409,file=upload(table.replace("Oyudent","Centech")),
                 review=result["review"])
        ids=self.act(self.ceo,"roster.import",file=file,review=result["review"]).body["ids"]
        employees={r["person"]:r for r in self.app.state(self.ceo)["hr"]["records"]}
        self.assertEqual([employees[key]["company"] for key in ids],["Oyudent LLC",""])
        self.act(self.ceo,"roster.preview",400,file=upload(HEADER.strip()+",company,company\n"+FIRST))

    def test_local_employee_to_payroll_across_restart(self):
        directory=Path(self.app.directory.name)/"local"
        self.app.srv.db_file=server.initialize(directory,personal=True)
        self.app.srv.personal=True
        self.app.srv.lan=False
        self.app.srv.lan_url=""
        self.assertEqual(self.app.state()["hr"]["records"],[])
        key=self.act("","hr.save",**dict(self.data,company="Oyudent LLC")).body["id"]
        self.act("","payroll.save",person=key,id=base.key(),version=0,period="2027-01",
                 mode="hourly",rate=self.data["rate"],hours=10,overtime=0,overtimeRate=0,
                 bonus=0,tax=0,insurance=0,other=0)
        self.app.srv.db_file=server.initialize(directory,personal=True)
        state=self.app.state()
        self.assertEqual(len(state["hr"]["records"]),1)
        person=state["hr"]["records"][0]
        row=state["payroll"]["entries"][0]
        self.assertEqual((person["person"],person["company"]),(key,"Oyudent LLC"))
        self.assertEqual((row["person"],row["net"]),(key,170090))

    def test_sign_in_retains_existing_hours_without_disclosing_pay(self):
        key=self.save()
        self.act(self.ceo,"timesheets.submit",person=key,period="2027-01",rev=0,
                 rows=[dict(hours=2,overtime=0,date="2027-01-04")])
        invitation=self.act(self.ceo,"hr.invite",person=key,rev=1,email="hire@example.test").body
        member=self.act("","join",email="hire@example.test",code=invitation["code"],
                        password="New worker 2027",name="Other Name").cookie
        person=self.app.state(member)
        self.assertEqual((person["user"]["id"],person["user"]["dept"],person["user"]["name"]),
                         (key,"Sales","Coordinator"))
        self.assertEqual(person["timesheets"]["sheets"][0]["hours"],2)
        self.assertNotIn(self.data["notes"],server.dump(person))
        self.assertEqual(sum(r["person"]==key for r in self.app.state(self.ceo)["hr"]["records"]),1)
        self.act(self.ceo,"remove",id=key)
        self.assertIsNone(self.app.state(member)["user"])
        self.act(self.ceo,"hr.invite",400,person=key,rev=1,email="hire@example.test")

    def test_leave_scope_review_and_overlaps(self):
        other=self.app.staff(self.ceo,"extra@example.test")
        req=dict(start="2027-03-05",end="2027-03-07",kind="personal",note="Travel")
        self.act(other,"hr.request",403,person=self.pid,**req)
        key=self.act(self.worker,"hr.request",**req).body["id"]
        self.assertEqual(self.app.state(other)["hr"]["leave"],[])
        self.act(self.worker,"hr.request",409,**req)
        self.act(self.worker,"hr.review",403,id=key,rev=1,status="approved")
        self.act(self.ceo,"hr.review",400,id=key,rev=1,status="rejected")
        self.act(self.ceo,"hr.review",id=key,rev=1,status="approved")
        self.act(self.ceo,"hr.review",409,id=key,rev=1,status="cancelled")
        self.assertEqual(self.app.state(self.worker)["hr"]["leave"][0]["status"],"approved")
        self.act(self.ceo,"hr.review",id=key,rev=2,status="cancelled")
        self.act(self.worker,"hr.request",**req)
        self.assertFalse(self.app.state(self.ceo)["payroll"]["entries"])

    def test_profile_restore_preserves_identity_and_all_versions(self):
        key=self.save()
        self.save(person=key,rev=1,rate=40000,name="Updated",dept="Training",active=False)
        def listing():
            return self.act(self.ceo,"versions.list",kind="employee",item=key).body["entries"]
        last,first=listing()
        detail=self.act(self.ceo,"versions.detail",seq=first["seq"]).body
        self.assertTrue(detail["canRestore"])
        self.assertEqual(detail["latest"]["data"]["rate"],40000)
        self.act(self.ceo,"versions.restore",409,seq=first["seq"],latest=first["seq"])
        self.act(self.ceo,"versions.restore",seq=first["seq"],latest=last["seq"])
        current,second,original=listing()
        self.assertEqual((second,original),(last,first))
        data=self.act(self.ceo,"versions.detail",seq=current["seq"]).body["selected"]["data"]
        self.assertEqual((data["name"],data["dept"],data["active"],data["rate"],data["rev"]),
                         ("Updated","Training",False,17009,3))

    def test_history_of_budget_cannot_restore_or_expose_credentials(self):
        key=base.key()
        self.act(self.worker,"submit",id=key,plan=base.sample())
        self.act(self.ceo,"decide",id=key,status="approved",approved=3000000)
        history=self.act(self.ceo,"versions.list",kind="budget",item=key).body["entries"]
        detail=self.act(self.ceo,"versions.detail",seq=history[0]["seq"]).body
        self.assertEqual(detail["previous"]["data"]["status"],"pending")
        self.assertEqual(detail["selected"]["data"]["approved"],3000000)
        self.assertEqual(history[1]["author"],"Staff")
        self.act(self.ceo,"versions.restore",409,seq=history[1]["seq"],latest=history[0]["seq"])
        self.assertFalse(detail["canRestore"])
        self.assertNotIn("verifier",server.dump(detail))

    def test_upgrade_backup_has_old_data_and_runs_once(self):
        data=Path(self.app.directory.name)
        self.assertFalse((data/"backups").exists())
        with server.database(self.app.srv.db_file,True) as db:
            db.execute("DROP TABLE app_releases")
            db.execute("DROP TABLE changes")
        for _ in range(2):
            server.initialize(data)
        copies=list((data/"backups").glob("*.sqlite3"))
        self.assertEqual(len(copies),1)
        with contextlib.closing(sqlite3.connect(str(copies[0]))) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM accounts").fetchone()[0],2)
            self.assertFalse(db.execute("SELECT 1 FROM sqlite_master WHERE name='changes'").fetchone())
        self.assertEqual(self.app.state(self.ceo)["version"],versions.VERSION)

    def test_no_public_guest_hr_access(self):
        self.app.srv.surveys_only=True
        for action in ("hr.save","timesheets.submit","budgetimport.submit","roster.preview","versions.list"):
            resp=self.app.send({"action":action},cookie=self.ceo,remote=True)
            self.assertEqual(resp.status,403)
