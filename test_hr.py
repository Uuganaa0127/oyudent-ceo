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
