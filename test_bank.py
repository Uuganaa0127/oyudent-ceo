"""Bank activity through a temporary SQLite workspace and in-memory HTTP requests."""
import base64
import json
import unittest
from unittest.mock import patch

import server
import test_server as fixtures


class BankTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.act = self.app.act
        self.row = dict(date="2026-12-10", payee="Example Supplies", detail="Materials",
                        amount=15000, category="supplies", reference="X-445", company="Example LLC",
                        kind="manual", direction="out")
        self.paste = ("Date: 10/12/2026\nPayee: Example Supplies\nDescription: Materials\n"
                      "Debit: MNT 15,000.00\nReference: X-445\nAccount: 888877775555")
        self.slip = "data:application/pdf;base64," + base64.b64encode(b"%PDF-synthetic").decode()

    def confirm(self, *rows, status=200):
        return self.act(self.owner, "bank.confirm", status, confirmed=True, rows=list(rows)).body

    def items(self):
        return self.app.state(self.owner)["bank"]["items"]

    def test_preview_csv_paste_tick_only_one_and_reopen(self):
        csv = ("Date,Payee,Details,Debit,Credit,Reference\n"
               "2026-12-10,Example Supplies,Materials,15000,,X-445\n"
               "2026-12-12,Example Restaurant,Staff lunch,8000,,AB2\n"
               "2026-12-12,Buyer,Income,,5000,IN45")
        upload = dict(name="statement.csv",data=base64.b64encode(csv.encode()).decode())
        sheet = self.act(self.owner,"bank.preview",kind="sheet",file=upload).body
        pasted = self.act(self.owner,"bank.preview",kind="text",text=self.paste).body
        self.assertEqual(sheet["rows"][0],pasted["rows"][0])
        self.assertEqual([r["category"] for r in sheet["rows"]],["supplies","meals"])
        self.assertRegex(sheet["source"],r"^[a-f0-9]{64}$")
        self.assertNotEqual(sheet["source"],pasted["source"])
        self.assertIn("888877775555",pasted["extracted"])
        self.assertEqual(self.items(),[])
        self.assertEqual(self.act(self.owner,"versions.list",kind="bank").body["entries"],[])
        selected = dict(sheet["rows"][0],kind="sheet",source=sheet["source"],line=0)
        result = self.confirm(selected)
        self.assertEqual((result["added"],result["period"]),(1,"2026-12"))
        self.app.srv.db_file = server.initialize(self.app.srv.db_file.parent)
        saved, = self.items()
        self.assertEqual((saved["amount"],saved["id"],saved["source"]),(15000,result["id"],sheet["source"]))
        state = json.dumps(self.app.state(self.owner))
        for private in (upload["data"],"888877775555","Example Restaurant"):
            self.assertNotIn(private,state)
        with server.database(self.app.srv.db_file) as db:
            self.assertFalse(db.execute("SELECT 1 FROM audit WHERE action='bank.preview'").fetchone())

    def test_preview_image_reader_and_signout_during_extraction(self):
        with patch("slipread.extract",return_value=self.paste) as extract:
            result = self.act(self.owner,"bank.preview",kind="slip",receipt=self.slip).body
            self.assertEqual(result["rows"][0]["amount"],15000)
            extract.assert_called_once_with(b"%PDF-synthetic","application/pdf")
            self.act(self.owner,"bank.preview",400,kind="slip",receipt="data:image/jpeg;base64,AA==")
            self.assertEqual(extract.call_count,1)
        def sign_out(*_):
            self.act(self.owner,"logout")
            return self.paste
        with patch("slipread.extract",side_effect=sign_out):
            denied = self.act(self.owner,"bank.preview",401,kind="slip",receipt=self.slip)
            self.assertNotIn("888877775555",str(denied.body))

    def test_owner_scope_and_no_unauthorized_preview(self):
        self.confirm(self.row)
        self.assertEqual(self.app.state(self.staff)["bank"],{})
        self.assertNotIn(self.row["payee"],json.dumps(self.app.state(self.staff)))
        with patch("bank.preview",side_effect=AssertionError("Unauthorized access")):
            for action in ("bank.preview","bank.confirm","bank.edit","bank.void"):
                self.act(self.staff,action,403)
                self.act("",action,401)
            self.act(self.staff,"versions.list",403,kind="bank")
            self.app.srv.db_file=server.initialize(self.app.srv.db_file.parent/"manager",manager=True)
            self.app.srv.manager=True
            manager=self.app.owner()
            self.assertEqual(self.app.state(manager)["bank"],{})
            self.act(manager,"bank.preview",403,kind="text",text=self.paste)
            self.act(manager,"bank.confirm",403,confirmed=True,rows=[self.row])

    def test_strict_direction_amount_and_whole_batch_rollback(self):
        self.act(self.owner,"bank.confirm",400,rows=[self.row])
        self.confirm(status=400)
        invalid = [dict(amount=a) for a in (0,-500,True,1.5,"150",server.SAFE_INT+1)]
        invalid.extend([dict(direction="in"),dict(direction="unknown"),dict(date="2026-02-29"),
                        dict(category="bad"),dict(payee="",detail=""),dict(source="invalid"),
                        dict(source="f"*64,line=-1),dict(kind="unsupported")])
        for change in invalid:
            with self.subTest(change=change):
                self.confirm(self.row,dict(self.row,**change),status=400)
        self.confirm(self.row,dict(self.row,amount=server.SAFE_INT,reference="X-446"),status=400)
        self.assertEqual(self.items(),[])
        self.assertEqual(self.act(self.owner,"versions.list",kind="bank").body["entries"],[])

    def test_duplicate_reimport_and_competing_edits(self):
        a = dict(self.row,source="a"*64,line=1,kind="sheet")
        b = dict(a,reference="X-446",line=2)
        result = self.confirm(a,a,b)
        self.assertEqual((result["added"],result["skipped"]),(2,1))
        again=self.confirm(dict(a,reference="New",amount=11111),dict(b,source="c"*64,reference="x-446 "))
        self.assertEqual((again["added"],again["skipped"]),(0,2))
        self.act(self.owner,"bank.edit",409,id=result["id"],rev=1,confirmed=True,row=b)
        self.assertEqual(len(self.items()),2)
        no_ref=dict(self.row,reference="",payee="Example Shop")
        self.assertEqual(self.confirm(no_ref,dict(no_ref,payee=" EXAMPLE   shop "))["skipped"],1)
        self.assertEqual(self.confirm(dict(no_ref,company="Second Company"))["added"],1)

    def test_edit_void_and_immutable_snapshots(self):
        token = "f"*64
        record=self.confirm(dict(self.row,source=token,line=1,kind="text"))
        key=record["id"]
        updated=dict(self.row,category="training",amount=11000,source="c"*64,line=8)
        self.act(self.owner,"bank.edit",400,id=key,rev=1,row=updated)
        self.act(self.owner,"bank.edit",id=key,rev=1,row=updated,confirmed=True)
        self.act(self.owner,"bank.edit",409,id=key,rev=1,row=updated,confirmed=True)
        saved,=self.items()
        self.assertEqual((saved["rev"],saved["category"],saved["amount"]),(2,"training",11000))
        self.assertEqual((saved["source"],saved["line"],saved["kind"]),(token,1,"text"))
        self.act(self.owner,"bank.void",400,id=key,rev=2,confirmed=True,reason="")
        self.act(self.owner,"bank.void",id=key,rev=2,confirmed=True,reason="Wrong source")
        self.act(self.owner,"bank.edit",409,id=key,rev=3,row=updated,confirmed=True)
        self.act(self.owner,"bank.void",409,id=key,rev=3,confirmed=True,reason="Again")
        history=self.act(self.owner,"versions.list",kind="bank",item=key).body["entries"]
        self.assertEqual([v["action"] for v in history],["bank.void","bank.edit","bank.confirm"])
        detail=self.act(self.owner,"versions.detail",seq=history[1]["seq"]).body
        self.assertEqual(detail["previous"]["data"]["amount"],15000)
        self.assertEqual(detail["selected"]["data"]["amount"],11000)
        self.assertEqual(detail["latest"]["data"]["void"],"Wrong source")
        self.assertFalse(detail["canRestore"])
        self.assertEqual(self.confirm(dict(self.row,source=token,line=1,kind="text"))["added"],1)
        self.assertEqual(sum(i["amount"] for i in self.items() if not i["void"]),15000)

    def test_no_payroll_or_approval_side_effects(self):
        person=self.app.state(self.staff)["user"]["id"]
        self.act(self.owner,"payroll.save",id=fixtures.key(),version=0,person=person,period="2026-12",
                 mode="monthly",rate=1000000,scheduled=160,hours=160,overtime=0,overtimeRate=0,
                 bonus=0,tax=0,insurance=0,other=0)
        for approve in (True,False):
            key=fixtures.key()
            self.act(self.staff,"submit",id=key,plan=fixtures.sample())
            if approve:
                self.act(self.owner,"decide",id=key,status="approved",approved=1000000)
        before=self.app.state(self.owner)
        self.confirm(dict(self.row,category="payroll",amount=1000000),dict(self.row,category="training",reference="X-77"))
        after=self.app.state(self.owner)
        for section in ("requests","payroll","hr","workflow","monthly","coursebudget"):
            self.assertEqual(before[section],after[section],section)
