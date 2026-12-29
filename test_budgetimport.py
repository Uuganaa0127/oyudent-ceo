"""Integration tests for imported, reviewed and approved department requests."""
import base64
from concurrent.futures import ThreadPoolExecutor
import unittest

import test_server as base


HEAD = "category,name,qty,factor,price,currency,fx\n"
ROWS = ["staff,Coordinator,2,8,25000,MNT,1\n",
        'food,"Tea, snacks",23,2,12000,,\n',
        "flight,Airfare,1,,0.75,USD,3522\n"]


def file(text, name="sheet.csv"):
    return {"data": base64.b64encode(text.encode("utf-8-sig")).decode(), "name": name}


class BudgetImportTests(unittest.TestCase):
    def setUp(self):
        self.app = base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.plan = base.sample()
        self.upload = dict(plan=self.plan, file=file(HEAD + "".join(ROWS)))

    def preview(self, expected=200):
        return self.app.act(self.staff, "budgetimport.preview", expected, **self.upload).body

    def submit(self, review, expected=200):
        return self.app.act(self.staff, "budgetimport.submit", expected, review=review, **self.upload).body

    def test_course_import_and_normal_decision(self):
        preview = self.preview()
        self.assertEqual(preview["total"], 400000 + 552000 + 2642)
        self.assertEqual(preview["revenue"], 7000000)
        self.assertEqual(preview["lines"][1]["name"], "Tea, snacks")
        self.assertEqual(self.app.state(self.owner)["requests"], [])
        self.upload.update(status="approved", approved=123, total=123)
        response = self.submit(preview["review"])
        state = self.app.state(self.owner)
        b = state["requests"][0]
        self.assertEqual(b["id"], response["id"])
        self.assertEqual((b["by"], b["status"], b["approved"]), ("Staff", "pending", 0))
        self.assertEqual(len(b["plan"]["lines"]), 3)
        self.assertEqual(state["budgetimport"]["imports"], [
            dict(id=b["id"], source="CSV", count=3, total=preview["total"])])
        self.app.act(self.staff, "decide", 403, id=b["id"], status="approved", approved=100)
        self.app.act(self.owner, "decide", id=b["id"], status="approved", approved=preview["total"])
        self.assertEqual(self.app.state(self.staff)["requests"][0]["approved"], preview["total"])

    def test_access_and_review_scope(self):
        other = self.app.staff(self.owner, "ops@example.test", "Operations")
        self.app.act("", "budgetimport.preview", 401, **self.upload)
        self.app.act(other, "budgetimport.preview", 403, **self.upload)
        review = self.preview()["review"]
        self.app.act(other, "budgetimport.submit", 403, review=review, **self.upload)
        self.app.act(self.owner, "budgetimport.submit", 409, review=review, **self.upload)
        self.submit(review)
        self.assertEqual(self.app.state(other)["budgetimport"]["imports"], [])
        self.assertEqual(self.app.state(other)["requests"], [])

    def test_changed_metadata_and_file_require_review(self):
        review = self.preview()["review"]
        self.upload["plan"]["title"] = "Other event"
        self.submit(review, 409)
        review = self.preview()["review"]
        self.upload["file"] = file(HEAD + ROWS[0])
        self.submit(review, 409)
        self.assertEqual(self.app.state(self.owner)["requests"], [])

    def test_duplicate_retries_and_row_order(self):
        review = self.preview()["review"]
        with ThreadPoolExecutor(2) as pool:
            first, other = list(pool.map(self.submit, [review, review]))
        self.assertEqual(first["id"], other["id"])
        self.assertNotEqual(first["duplicate"], other["duplicate"])
        self.upload["file"] = file(HEAD + "".join(reversed(ROWS)), "renamed.csv")
        second = self.preview()
        self.assertEqual(second["duplicate"], first["id"])
        self.assertTrue(self.submit(second["review"])["duplicate"])
        self.assertEqual(len(self.app.state(self.staff)["requests"]), 1)

    def test_general_budget_with_local_headers_and_defaults(self):
        self.plan.update(kind="general", goal="operations", paid=0, fee=0)
        self.upload["file"] = file("Ангилал\tНэр\tТоо хэмжээ\tНэгж үнэ\nМатериал\tШаазан\t1.5\t10000", "plan.tsv")
        check = self.app.act(self.owner, "budgetimport.preview", **self.upload).body
        self.assertEqual(check["total"], 15000)
        self.assertEqual(check["lines"][0]["currency"], "MNT")
        self.assertEqual(check["lines"][0]["category"], "materials")
        self.app.act(self.owner, "budgetimport.submit", review=check["review"], **self.upload)
        self.assertEqual(self.app.state(self.staff)["budgetimport"]["imports"][0]["source"], "TSV")

    def test_line_numbers_and_invalid_inputs(self):
        self.upload["file"] = file(HEAD + ROWS[0] + "\nteacher,X,3,1,10,USD,\nother,X,1,1,10,MNT,2")
        problems = self.preview(400)["error"]
        for n in (4, 5):
            self.assertIn("Row " + str(n), problems)
        for text in [
            "name,qty,price,price\nX,1,2,1", "category,name,qty,price,unknown\nfood,X,1,1,1",
            HEAD + "other,X,1,1,0,MNT,1", HEAD + ROWS[0]*61, HEAD + "teacher,X,.001,1,10.0,MNT,1",
            HEAD + "staff,X,10,-3,400,MNT,1", HEAD + "other,X,1,1,10,MNT,1,123",
            HEAD + "staff,=SUM(A1),1,1,100,MNT,1", HEAD + "unknown,X,1,1,10,MNT,1",
        ]:
            self.upload["file"] = file(text)
            self.preview(400)
        self.assertEqual(self.app.state(self.owner)["requests"], [])

    def test_xlsx_event_import(self):
        from test_sheetread import workbook
        sheet = """<worksheet><sheetData><row r="1">
            <c t="inlineStr"><is><t>category</t></is></c>
            <c t="inlineStr"><is><t>name</t></is></c>
            <c t="inlineStr"><is><t>qty</t></is></c>
            <c t="inlineStr"><is><t>price</t></is></c>
            </row><row r="7">
            <c t="inlineStr"><is><t>venue</t></is></c>
            <c t="inlineStr"><is><t>Hall</t></is></c>
            <c><v>2</v></c><c><v>120000</v></c>
            </row></sheetData></worksheet>"""
        raw = workbook(extra={"xl/worksheets/sheet3.xml": sheet})
        self.upload["file"] = dict(name="expenses.xlsx", data=base64.b64encode(raw).decode())
        self.plan["kind"] = "event"
        preview = self.preview()
        self.assertEqual(preview["lines"][0]["number"], 7)
        self.assertEqual(preview["total"], 240000)
        self.submit(preview["review"])
        self.assertEqual(self.app.state(self.owner)["budgetimport"]["imports"][0]["source"], "XLSX")
