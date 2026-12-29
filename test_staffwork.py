"""Integration checks for planning without changing payroll or staff attendance."""
import unittest

import server
import staffwork
import test_server as base


class StaffWorkTests(unittest.TestCase):
    def setUp(self):
        self.app = base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.pid = self.app.state(self.staff)["user"]["id"]
        self.shift = dict(id=base.key(),rev=0,person=self.pid,date="2027-01-02",type="shift",
                          status="planned",start="09:00",end="17:30",breakMinutes=45,
                          title="CAD room",note="Mentoring")

    def save(self, expected=200, **kw):
        return self.app.act(self.owner,"staffwork.save",expected,**{**self.shift,**kw}).body

    def items(self):
        return self.app.state(self.owner)["staffwork"]["items"]

    def test_access_private_data_and_payroll_independence(self):
        self.app.act("", "staffwork.save",401,**self.shift)
        self.app.act(self.staff,"staffwork.save",403,**self.shift)
        self.save(hours=22, salary=100, updated="Yesterday")
        self.assertEqual(self.app.state(self.staff)["staffwork"],{})
        record, = self.items()
        self.assertEqual((record["hours"],record["rev"]), (7.75,1))
        self.assertNotIn("salary",record)
        self.assertNotEqual(record["updated"],"Yesterday")
        self.assertEqual(self.app.state(self.owner)["timesheets"]["sheets"],[])
        self.assertEqual(self.app.state(self.owner)["payroll"]["entries"],[])
        self.app.srv.surveys_only=True
        self.assertEqual(self.app.send(dict(action="staffwork.save",**self.shift),cookie=self.owner,remote=True).status,403)

    def test_revision_employee_type_and_inactive_guards(self):
        self.save()
        self.save(409)
        self.save(409,rev=1,person=self.app.state(self.owner)["user"]["id"])
        self.save(409,rev=1,type="training")
        self.save(rev=1,status="done")
        self.assertEqual(self.items()[0]["rev"],2)
        self.app.act(self.owner,"remove",id=self.pid)
        self.save(404,rev=2)
        self.assertEqual(self.items()[0]["status"],"done")

    def test_workload_and_date_checks(self):
        for change in (dict(date="2027-02-29"),dict(start="1:30"),dict(end="24:00"),dict(end="06:00"),
                       dict(breakMinutes=510),dict(breakMinutes=-5),dict(breakMinutes=1.5),dict(type="bad"),
                       dict(status="rushed"),dict(note="a"*1601),dict(title=" ")):
            with self.subTest(**change):
                self.save(400,**change)
        self.assertEqual(self.items(),[])

    def test_conflicting_shifts_and_cancellation(self):
        self.save()
        self.save(409,id=base.key(),start="17:00",end="18:00",breakMinutes=0)
        self.save(id=base.key(),start="17:30",end="18:00",breakMinutes=0)
        self.save(rev=1,status="cancelled")
        self.save(id=base.key())
        self.save(409,rev=2)
        self.assertEqual(len(self.items()),3)

    def test_employee_without_account_and_transferable_fields(self):
        key=self.app.act(self.owner,"hr.save",code="OD-TEST",name="No account",dept="Support",
                         contract="part",mode="hourly",rate=100,scheduled=0,overtimeRate=0,rev=0).body["id"]
        for kind in ("certificate","training","checkin","onboarding"):
            self.save(id=base.key(),type=kind,person=key)
        with server.database(self.app.srv.db_file) as db:
            for item in self.items():
                self.assertEqual(item["person"],key)
                self.assertEqual(set(staffwork.validate(db,item)),{"person","date","title","type","note","status"})
                self.assertNotIn("hours",item)

    def test_manager_scoped_edit_and_export(self):
        import json
        from pathlib import Path
        self.save()
        other=self.app.staff(self.owner,"warehouse@example.test",dept="Warehouse")
        self.save(id=base.key(),person=self.app.state(other)["user"]["id"],note="Warehouse only")
        starter=self.app.act(self.owner,"exchange.issue",manager="Team lead",dept="Сургалт",pay=False).body["packet"]
        self.assertNotIn("Warehouse only",starter["payload"])
        original=self.app.srv.db_file
        self.app.srv.db_file=server.initialize(Path(self.app.directory.name)/"team",manager=True)
        try:
            lead=self.app.owner()
            result=self.app.send(dict(action="exchange.accept",packet=starter),path="/api/transfer",cookie=lead)
            self.assertEqual(result.status,200,result.body)
            record,=self.app.state(lead)["staffwork"]["items"]
            self.assertEqual(record["person"],self.pid)
            edit=dict(record,title="Reassigned room",end="16:30")
            self.app.act(lead,"staffwork.save",**edit)
            packet=self.app.act(lead,"exchange.export").body["packet"]
            work=json.loads(packet["payload"])["records"]["staffwork"]
            self.assertEqual(set(work),{self.shift["id"]})
            updated=work[self.shift["id"]]
            self.assertEqual((updated["rev"],updated["hours"],updated["title"]),(2,6.75,"Reassigned room"))
        finally:
            self.app.srv.db_file=original
        self.assertFalse(any(x["title"]=="Reassigned room" for x in self.items()))
