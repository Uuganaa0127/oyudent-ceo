"""Exercise the separate CEO and local manager workspaces with real HTTP handlers."""
import contextlib
import io
from pathlib import Path
import sqlite3
import unittest
from unittest import mock

import server
import test_server as base


class ManagerTests(unittest.TestCase):
    def setUp(self):
        self.app = base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.ceo = self.app.owner()
        self.ceodb = self.app.srv.db_file
        self.managerdb = server.initialize(Path(self.app.directory.name)/"mgr", manager=True)
        self.employee = dict(name="Ann",code="A1",dept="Training",rate=0,scheduled=160,
                             overtimeRate=0,rev=0,mode="hourly",contract="part",title="Instructor")
        self.app.srv.db_file = self.managerdb
        self.app.srv.manager = True
        self.mgr = self.app.owner()

    def test_mode_isolation(self):
        with self.assertRaises(ValueError):
            server.initialize(self.managerdb.parent)
        with self.assertRaises(ValueError):
            server.initialize(self.ceodb.parent,manager=True)
        with contextlib.closing(sqlite3.connect(self.ceodb)) as db, db:
            db.execute("DROP TABLE workspace_kind")
        with self.assertRaises(ValueError):
            server.initialize(self.ceodb.parent,manager=True)
        self.assertEqual(server.initialize(self.ceodb.parent),self.ceodb)
        self.assertEqual(server.initialize(self.managerdb.parent,manager=True),self.managerdb)
        self.assertIsNone(self.app.state(self.ceo)["user"])
        self.assertTrue(self.app.state()["manager"])
        state=self.app.state(self.mgr)
        self.assertTrue(state["user"]["manager"])
        self.assertFalse(state["people"] or state["hr"]["records"] or state["exchange"]["team"])
        self.assertEqual(self.app.send(cookie=self.mgr,remote=True).status,403)
        self.assertEqual(self.app.send(cookie=self.mgr,path="/budget.html").status,403)
        self.app.act("","join",403,**self.app.auth)
        for action in ("invite","ollama.models","submit","payroll.lock","hr.save","staffwork.save",
                       "hr.invite","versions.restore","decision","void","exchange.issue"):
            self.app.act(self.mgr,action,403)
        self.app.act(self.mgr,"logout")
        self.assertIsNone(self.app.state(self.mgr)["user"])
        self.app.act("","login",email=self.app.auth["email"],password=self.app.auth["password"])

    def test_transfer_permissions(self):
        def transfer(cookie,**kw):
            return self.app.send({"action":"exchange.accept"},path="/api/transfer",cookie=cookie,**kw).status
        self.assertEqual(transfer(""),401)
        self.assertEqual(transfer(self.mgr,origin="https://other.test"),403)
        self.assertEqual(transfer(self.mgr,origin=""),403)
        self.assertEqual(transfer(self.mgr,mime="text/plain"),415)
        self.assertEqual(self.app.send({"action":"invite"},path="/api/transfer",cookie=self.mgr).status,400)
        self.app.act(self.mgr,"exchange.accept",400)
        self.assertEqual(server.MAX_TRANSFER,25*1024**2)
        self.assertEqual(server.MAX_BODY,5*1024**2)
        with mock.patch.object(server,"MAX_TRANSFER",5):
            self.assertEqual(transfer(self.mgr),413)
        self.app.srv.db_file=self.ceodb
        self.app.srv.manager=False
        self.assertEqual(transfer(self.app.staff(self.ceo)),403)

    def test_assignment_and_export(self):
        self.app.srv.db_file=self.ceodb
        self.app.srv.manager=False
        act=self.app.act
        worker=act(self.ceo,"hr.save",**dict(self.employee,rate=777777,notes="Private review")).body["id"]
        act(self.ceo,"hr.save",**dict(self.employee,dept="Sales",code="S1"))
        approved=base.key()
        act(self.ceo,"submit",id=approved,plan=dict(base.sample(),dept="Training"))
        act(self.ceo,"decide",id=approved,status="approved",approved=500000)
        receipt="data:application/pdf;base64,JVBERi0xLjQK"
        expense=dict(id=base.key(),line=0,amount=5000,date="2027-01-10",payee="Trainer",detail="Lunch",receipt=receipt)
        act(self.ceo,"spend",id=approved,expense=expense)
        packet=act(self.ceo,"exchange.issue",manager="Nancy",dept="Training",pay=False).body["packet"]
        self.app.srv.db_file=self.managerdb
        self.app.srv.manager=True
        accepted=self.app.send(dict(action="exchange.accept",packet=packet),path="/api/transfer",cookie=self.mgr)
        self.assertEqual(accepted.status,200,str(accepted.body))
        state=self.app.state(self.mgr)
        self.assertNotIn("Private review",server.dump(state))
        self.assertEqual([(r["person"],r["fixed"],r["rate"]) for r in state["hr"]["records"]],[(worker,True,0)])
        act(self.mgr,"hr.save",403,**dict(self.employee,dept="Sales"))
        act(self.mgr,"hr.save",403,**dict(self.employee,rate=12))
        act(self.mgr,"hr.save",403,**dict(self.employee,person=worker,name="Other"))
        person=act(self.mgr,"hr.save",**dict(self.employee,code="A2",name="New worker")).body["id"]
        act(self.mgr,"timesheets.submit",person=person,period="2027-01",rev=0,
            rows=[dict(hours=2,overtime=0,date="2027-01-04")])
        act(self.mgr,"submit",id=base.key(),plan=dict(base.sample(),dept="Training"))
        act(self.mgr,"spend",id=approved,expense=dict(expense,id=base.key()))
        newest=self.app.state(self.mgr)
        self.assertEqual(newest["exchange"]["pending"],4)
        budget=next(b for b in newest["requests"] if b["id"]==approved)
        self.assertEqual([e["receipt"] for e in budget["expenses"]],[False,True])
        for action in ("hr.invite","timesheets.review","hr.review","invite","decide","void","close"):
            act(self.mgr,action,403)
        self.assertIn("packet",act(self.mgr,"exchange.export").body)

    def test_launch_flags(self):
        with mock.patch.object(server.sys,"argv",["server.py","--manager"]), \
                mock.patch.object(server.os,"umask"), mock.patch.object(server,"initialize") as init, \
                mock.patch.object(server,"ThreadingHTTPServer") as http, \
                contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
            server.main()
            http.assert_called_once_with(("127.0.0.1",8734),server.Handler)
            init.assert_called_once_with("~/.oyudent-manager",manager=True)
            for flag in ("--demo","--lan","--survey-lan"):
                server.sys.argv=["server.py","--manager",flag]
                with self.assertRaises(SystemExit):
                    server.main()
