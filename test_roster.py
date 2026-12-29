"""Private onboarding from spreadsheets, with no payment or account side effects."""
import base64
from concurrent.futures import ThreadPoolExecutor
import unittest

import test_server as base

HEADER = "code,name,department,title,contract,start,mode,rate,scheduled,overtimeRate\n"
FIRST = "AB-01,Naraa,Training,Teacher,full,2026-05-24,monthly,3500000,168,23000\n"
SECOND = "AB-02,Saraa,Sales,,part,2026-06-01,hourly,18000,88.25,0\n"


def upload(text):
    return {"name":"roster.csv", "data":base64.b64encode(text.encode("utf-8-sig")).decode()}


class RosterTests(unittest.TestCase):
    def setUp(self):
        self.app = base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.ceo = self.app.owner()
        self.staff = self.app.staff(self.ceo)
        self.file = upload(HEADER+FIRST+SECOND)

    def preview(self):
        return self.app.act(self.ceo,"roster.preview",file=self.file).body

    def save(self, review, expected=200):
        return self.app.act(self.ceo,"roster.import",expected,file=self.file,review=review).body

    def test_new_people_only_no_pay_or_logins(self):
        before = self.app.state(self.ceo)
        result = self.preview()
        self.assertEqual(self.app.state(self.ceo)["hr"], before["hr"])
        self.assertEqual(result["people"][1]["scheduled"],88.25)
        self.assertEqual(self.save(result["review"])["count"],2)
        after = self.app.state(self.ceo)
        for k in ("people","members","payroll"):
            self.assertEqual(before[k], after[k])
        new = [p for p in after["hr"]["records"] if p.get("code")]
        self.assertEqual(len(new),2)
        self.assertFalse(any(p.get("account") or p.get("invited") for p in new))
        self.assertFalse(self.app.state(self.staff)["hr"]["records"])
        self.save(result["review"],409)

    def test_access_and_preview_change(self):
        review = self.preview()["review"]
        for action in ("roster.preview","roster.import"):
            self.app.act(self.staff, action,403,file=self.file,review=review)
            self.app.act("", action,401,file=self.file,review=review)
        self.file = upload(HEADER+FIRST)
        self.save(review,409)
        self.assertEqual(len(self.app.state(self.ceo)["hr"]["records"]),2)

    def test_invalid_and_conflicting_rows(self):
        for row, status in [
            (SECOND.replace("AB-02","ab-01"),409),
            (SECOND.replace("Saraa,Sales","naRAA,training"),409),
            (SECOND.replace("Saraa,Sales","Staff,Сургалт"),409),
            (SECOND.replace("2026-06-01","2026-02-30"),400),
            (SECOND.replace("88.25","745"),400),
            (SECOND.replace("18000","18.45"),400),
            (SECOND.replace("hourly","daily"),400)]:
            bad = upload(HEADER+FIRST+row)
            for action in ("roster.preview","roster.import"):
                response = self.app.act(self.ceo,action,status,file=bad)
                self.assertIn("Row 3",response.body["error"])
        self.assertEqual(len(self.app.state(self.ceo)["hr"]["records"]),2)

    def test_concurrent_creates_are_atomic(self):
        review = self.preview()["review"]
        def send(_):
            return self.app.send(dict(action="roster.import",file=self.file,review=review),cookie=self.ceo).status
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(send, range(2))),[200,409])
        self.assertEqual(len(self.app.state(self.ceo)["hr"]["records"]),4)

    def test_xlsx_mongolian(self):
        from test_sheetread import workbook
        def row(n, values):
            cells = "".join(f'<c t="inlineStr"><is><t>{v}</t></is></c>' for v in values)
            return f'<row r="{n}">{cells}</row>'
        header = row(1,["Код","Нэр","Хэлтэс","Албан тушаал","Гэрээ","Эхлэх огноо",
                        "Цалингийн төрөл","Үнэлгээ","Төлөвлөсөн цаг","Илүү цагийн үнэлгээ"])
        line = row(7,["Х-001","Болд","Сургалт","Багш","Бүтэн","2026-01-01","Сарын","2000000","168","0"])
        sheet = f"<worksheet><sheetData>{header}{line}</sheetData></worksheet>"
        raw = workbook(extra={"xl/worksheets/sheet3.xml":sheet})
        self.file = dict(name="team.xlsx",data=base64.b64encode(raw).decode())
        review = self.preview()
        self.assertEqual(review["people"][0]["name"], "Болд")
        self.assertEqual(self.save(review["review"])["count"],1)
