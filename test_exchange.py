"""Offline round trips across two isolated workspaces using actual HTTP requests."""
import base64
from copy import deepcopy
import json
from pathlib import Path
import unittest

import test_server as fixture
import server
import exchange


class ExchangeTests(unittest.TestCase):
    def setUp(self):
        a=self.app=fixture.AppTests()
        self.addCleanup(a.doCleanups)
        a.setUp()
        self.origin=a.srv.db_file
        self.ceo=a.owner()
        self.staff=a.staff(self.ceo,dept="Sales")
        self.sid=a.state(self.staff)["user"]["id"]
        self.hr=dict(code="OD01",name="Staff",dept="Sales",contract="full",mode="monthly",rate=2307150,
                     overtimeRate=20000,scheduled=160,notes="CEO confidential",title="Assistant")
        self.ceo_act("hr.save",person=self.sid,rev=0,**self.hr)
        self.bid=fixture.key()
        self.ceo_act("submit",id=self.bid,plan=dict(fixture.sample(),dept="Sales"))
        self.ceo_act("decide",id=self.bid,status="approved",approved=3000000)
        self.manager_db=server.initialize(Path(a.directory.name)/"manager",manager=True)
        a.srv.db_file=self.manager_db
        self.lead=a.owner()
        a.srv.db_file=self.origin

    def ceo_act(self,action,expected=200,**kw):
        self.app.srv.db_file=self.origin
        return self.app.act(self.ceo,action,expected,**kw).body

    def m(self,action,expected=200,**kw):
        self.app.srv.db_file=self.manager_db
        return self.app.act(self.lead,action,expected,**kw).body

    def tx(self,op,pkt,status=200,**kwargs):
        receive=op=="accept"
        self.app.srv.db_file=self.manager_db if receive else self.origin
        resp=self.app.send(dict(action="exchange."+op,packet=pkt,**kwargs),path="/api/transfer",
                           cookie=self.lead if receive else self.ceo)
        self.assertEqual(resp.status,status,str(resp.body)[:450])
        return resp.body

    def start(self,pay=False,dept="Sales"):
        packet=self.ceo_act("exchange.issue",manager="Test Lead",dept=dept,pay=pay)["packet"]
        self.team=packet["team"]
        self.tx("accept",packet)
        return packet

    def export(self):
        return self.m("exchange.export")["packet"]

    def change(self,rev=1,**kw):
        self.m("hr.save",person=self.sid,rev=rev,**dict(self.hr,notes="",**kw))

    def dbstate(self,manager=False):
        self.app.srv.db_file=self.manager_db if manager else self.origin
        return self.app.state(self.lead if manager else self.ceo)

    def test_complete_bundle_preview_then_apply_and_repeat(self):
        packet=self.start()
        self.assertNotIn("CEO confidential",packet["payload"])
        self.assertNotIn("2307150",packet["payload"])
        self.assertNotIn("staff@example",packet["payload"])
        self.change(title="Senior",rate=0,overtimeRate=0)
        person=self.m("hr.save",rev=0,**dict(self.hr,code="OD02",name="New hire",notes="",rate=0,overtimeRate=0))["id"]
        self.m("timesheets.submit",person=person,period="2027-02",rev=0,
               rows=[dict(date="2027-02-01",hours=8,budgetId=self.bid)])
        self.m("hr.request",person=self.sid,kind="annual",start="2027-01-15",end="2027-01-20")
        self.m("staffwork.save",person=person,id=fixture.key(),rev=0,title="Equipment",type="training",
               date="2027-02-01",status="planned")
        self.m("submit",id=fixture.key(),plan=dict(fixture.sample(),dept="Sales",title="Additional course"))
        raw=b"%PDF-1.4\n%%EOF"
        expense=dict(id=fixture.key(),line=1,amount=175000,date="2027-02-01",detail="Materials",payee="Demo",
                     receipt="data:application/pdf;base64,"+base64.b64encode(raw).decode())
        self.m("spend",id=self.bid,expense=expense)
        delivery=self.export()
        self.assertNotIn("secret",delivery)
        before=self.dbstate()
        view=self.tx("preview",delivery)
        self.assertEqual(self.dbstate(),before)
        self.assertFalse([x for x in view["changes"] if x["mode"]=="conflict"])
        selected=[x["id"] for x in view["changes"] if x["mode"] in ("new","changed")]
        self.assertEqual(len(selected),7)
        self.tx("apply",delivery,409,review=view["review"],
                selected=[x for x in selected if x!="employee:"+person])
        self.assertEqual(self.dbstate(),before)
        result=self.tx("apply",delivery,review=view["review"],selected=selected)
        self.assertEqual(result["total"],7)
        self.assertEqual(result["counts"]["employee"],2)
        now=self.dbstate()
        self.assertEqual(now["timesheets"]["sheets"][0]["status"],"submitted")
        self.assertEqual(now["hr"]["leave"][0]["status"],"pending")
        self.assertIn("pending",[r["status"] for r in now["requests"]])
        self.assertEqual(self.app.send(path="/api/receipt?id="+expense["id"],cookie=self.ceo).body,raw)
        employee=next(e for e in now["hr"]["records"] if e["person"]==self.sid)
        self.assertEqual((employee["rate"],employee["title"],employee["notes"]),(2307150,"Senior","CEO confidential"))
        self.assertEqual(now["staffwork"]["items"][0]["person"],person)
        self.tx("apply",delivery,409,review=view["review"],selected=selected)
        retry=self.tx("preview",delivery)
        self.assertEqual(sum(x["mode"]=="applied" for x in retry["changes"]),7)
        self.assertEqual(len(self.dbstate()["exchange"]["history"]),1)

    def test_newer_exports_and_selective_application(self):
        self.start(True)
        self.change(rate=3456700)
        self.m("hr.request",person=self.sid,kind="unpaid",start="2027-03-01",end="2027-03-02")
        file1=self.export()
        first=self.tx("preview",file1)
        self.tx("apply",file1,review=first["review"],selected=["employee:"+self.sid])
        self.assertFalse(self.dbstate()["hr"]["leave"])
        self.change(rev=2,rate=3456800)
        file2=self.export()
        second=self.tx("preview",file2)
        chosen=[x["id"] for x in second["changes"] if x["mode"] in ("new","changed")]
        self.assertEqual(len(chosen),2)
        self.tx("apply",file2,review=second["review"],selected=chosen)
        self.tx("preview",file1,409)
        self.assertEqual(len(self.dbstate()["hr"]["leave"]),1)

    def test_stale_comparison_and_conflicts(self):
        self.start(True)
        self.change(title="First proposal")
        packet=self.export()
        preview=self.tx("preview",packet)
        self.ceo_act("hr.save",person=self.sid,rev=1,**dict(self.hr,title="CEO edit"))
        self.tx("apply",packet,409,review=preview["review"],selected=["employee:"+self.sid])
        conflict=self.tx("preview",packet)
        self.assertEqual(conflict["changes"][0]["mode"],"conflict")
        self.tx("apply",packet,409,review=conflict["review"],selected=["employee:"+self.sid])

    def test_invalid_revoked_foreign_and_expired(self):
        self.start()
        packet=self.export()
        corrupt=deepcopy(packet)
        corrupt["payload"]+=" "
        self.tx("preview",corrupt,403)
        corrupt["team"]["id"]=fixture.key()
        self.tx("preview",corrupt,403)
        with unittest.mock.patch.object(server,"now",return_value="2999-01-01T00:00:00.000Z"):
            self.tx("preview",packet,409)
        self.ceo_act("exchange.revoke",id=self.team["id"])
        self.tx("preview",packet,403)

    def test_confidential_fields_and_permission_checks(self):
        self.app.staff(self.ceo,"other@example.test",dept="RestrictedTeam")
        pkt=self.start()
        self.assertNotIn("RestrictedTeam",pkt["payload"])
        self.assertNotIn("password",pkt["payload"].lower())
        self.m("hr.save",403,person=self.sid,rev=1,**self.hr)
        self.m("submit",403,id=fixture.key(),plan=fixture.sample())
        self.m("decide",403,id=self.bid,status="rejected",decision="No")
        self.app.srv.db_file=self.origin
        self.assertEqual(self.app.state(self.staff)["exchange"],{})
        self.app.act(self.staff,"exchange.issue",403,manager="Test",dept="",pay=True)
        self.assertEqual(self.app.send({"action":"exchange.preview","packet":pkt},
                         path="/api/transfer",cookie=self.staff).status,403)

    def test_missing_kept_and_invalid_manager_values_never_approved(self):
        self.start(True)
        self.m("submit",id=fixture.key(),plan=dict(fixture.sample(),dept="Sales",title="Other"))
        packet=self.export()
        data=json.loads(packet["payload"])
        del data["records"]["employee"][self.sid]
        for b in data["records"]["budget"].values():
            if b["id"]!=self.bid:
                b["status"]="approved"
                b["approved"]=100
        with server.database(self.manager_db) as db:
            row=exchange._first(db)
            fake=exchange._packet(data["team"],row["secret"],data["records"],"return",1)
        preview=self.tx("preview",fake)
        self.assertEqual(preview["missing"][0]["kind"],"employee")
        self.assertIn("conflict",[r["mode"] for r in preview["changes"]])
        self.assertEqual(len(self.dbstate()["requests"]),1)

    def test_manager_reset_requires_latest_copy(self):
        self.start(True)
        self.change(title="New role")
        self.m("exchange.reset",409,id=self.team["id"],confirm="Test Lead")
        self.export()
        self.change(rev=2,title="New assignment")
        self.m("exchange.reset",409,id=self.team["id"],confirm="Test Lead")
        self.export()
        self.m("exchange.reset",id=self.team["id"],confirm="Test Lead")
        self.assertFalse(self.dbstate(True)["exchange"]["team"])
        self.assertFalse(self.dbstate(True)["hr"]["records"])
        self.assertTrue(self.dbstate()["requests"])

    def test_large_receipt_does_not_lock_manager_out_of_export(self):
        self.start()
        before=self.dbstate(True)
        expense=dict(id=fixture.key(),line=1,amount=175000,date="2027-02-01",detail="Materials",payee="Demo",
                     receipt="data:application/pdf;base64,"+base64.b64encode(b"%PDF-1.4\n"+b"0"*5000+b"%%EOF").decode())
        with unittest.mock.patch.object(exchange,"MAX_PACKET",len(server.dump(self.export()).encode())+800):
            self.m("spend",400,id=self.bid,expense=expense)
            self.assertEqual(self.dbstate(True)["requests"],before["requests"])
            self.assertFalse(json.loads(self.export()["payload"])["files"])

    def test_ceo_change_alone_is_left_in_place(self):
        self.start()
        self.ceo_act("hr.save",person=self.sid,rev=1,**dict(self.hr,title="New title"))
        preview=self.tx("preview",self.export())
        change=next(r for r in preview["changes"] if r["kind"]=="employee")
        self.assertTrue(change["kept"])
        self.assertEqual(change["mode"],"same")
