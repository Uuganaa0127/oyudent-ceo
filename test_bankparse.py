"""Synthetic bank statement and slip fixtures. No live financial data."""
import base64
import unittest

import bankparse
import server
from test_sheetread import workbook


def sheet(value, name="sample.csv"):
    raw=value.encode() if isinstance(value,str) else value
    return bankparse.parse_sheet({"file":{"name":name,"data":base64.b64encode(raw).decode()}})


class ProposalTests(unittest.TestCase):
    def test_numbered_receipt_titles_are_not_amounts(self):
        for heading in ("PAYMENT SLIP 1", "Payment receipt No. 2", "Төлбөрийн баримт № 3"):
            text = heading + "\nDate: 2026-12-01\nPayee: Sample\nDebit: 123450 MNT"
            row, = bankparse.parse_text(text)
            self.assertEqual((row["amount"], row["direction"]), (123450, "out"))
        self.assertEqual(bankparse.parse_text("PAYMENT SLIP 12345"), [])

    def test_mongolian_columns_and_summary(self):
        results=sheet("""Гүйлгээний огноо;Харьцсан дансны нэр;Гүйлгээний утга;Зарлага;Орлого;Үлдэгдэл;Гүйлгээний дугаар
2026.12.15 13:30;Хангамж ХХК;Шүдний материал;1.350.000,00;;13,000,000.00;A01
2026/12/15;Харилцагч;Төлбөр;0;150000;15,000,000;A02
Нийт;;;1.350.000,00;150000;15,000,000;""")
        self.assertEqual(results,[dict(date="2026-12-15",payee="Хангамж ХХК",detail="Шүдний материал",
                                      amount=1350000,reference="A01",category="supplies",direction="out")])

    def test_tsv_transactions_and_ambiguous_amount(self):
        values=sheet("Date\tMerchant\tDescription\tAmount\tType\tBalance\n"
                     "24/2/2026\tExample\tTaxi\t2 500 ₮\tDebit\t28000\n"
                     "31/02/2026\tShop\tTea\t2000\t\t19123\n"
                     "24/02/2026\tPOS\tDeposit\t100000\tCR\t190000\n","sample.tsv")
        self.assertEqual([r["direction"] for r in values],["out","unknown"])
        self.assertEqual([r["date"] for r in values],["2026-02-24",""])
        self.assertEqual(values[0]["amount"],2500)
        self.assertEqual(values[0]["category"],"transport")

    def test_signed_bank_csv_and_formula_rejection(self):
        values=sheet('Date,Description,Amount\n2026-07-31,Rent,"-1,200,000.00"\n2026-07-31,Refund,"+12,000.00"')
        self.assertEqual([(v["category"],v["amount"],v["direction"]) for v in values],[("rent",1200000,"out")])
        for formula in ("=SUM(1)","-2+7","@SUM(1)","+CMD(2)"):
            with self.assertRaises(server.Problem):
                sheet(f'Date,Description,Amount\n2026-07-31,{formula},"-1,200.00"')

    def test_explicit_xlsx_date_and_sparse_cells(self):
        cells={"xl/worksheets/sheet3.xml":"""<worksheet><sheetData>
          <row r="1"><c t="s" r="A1"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Debit</t></is></c>
          <c t="inlineStr" r="D1"><is><t>Payee</t></is></c></row>
          <row r="6"><c r="A6" s="2"><v>61</v></c><c r="C6"><v>51000</v></c>
          <c t="inlineStr" r="D6"><is><t>Hotel</t></is></c></row></sheetData></worksheet>"""}
        row,=sheet(workbook(extra=cells),"sample.xlsx")
        self.assertEqual((row["date"],row["amount"],row["category"]),("1900-03-01",51000,"travel"))

    def test_separate_debit_credit_conflict_and_foreign_currency(self):
        rows=sheet("Date,Details,Debit,Credit,Currency\n2028-02-29,Coffee,500,700,MNT\n"
                   "2028-02-29,Tools,1000,,USD\n2028-02-29,Hotel,170.50,,MNT")
        self.assertEqual([(x["amount"],x["direction"]) for x in rows],[(0,"unknown")]*3)

    def test_bilingual_ocr_labels_avoid_fee_balance_and_accounts(self):
        text="""Гүйлгээний огноо: 2026.12.22 10:20
Хүлээн авагчийн нэр
Үлгэр ХХК
Хүлээн авагчийн данс: 123456789123
Гүйлгээний утга: Ажлын байрны түрээс
Шилжүүлсэн дүн
₮ 2 000 000,00
Шимтгэл: 150.00
Нийт дүн: 2,000,150.00
Үлдэгдэл: 9,999,999.00 ₮
Гүйлгээний дугаар: EX-012"""
        row,=bankparse.parse_text(text)
        self.assertEqual(row,dict(date="2026-12-22",payee="Үлгэр ХХК",detail="Ажлын байрны түрээс",
                                  amount=2000000,reference="EX-012",category="rent",direction="out"))
        self.assertNotIn("123456789123",str(row))

    def test_multiple_receipts_and_repeated_reference(self):
        one="Date: 05/09/2026 Payee: Example Description: Staff lunch Amount: -17,000 MNT Ref: T200"
        two="Date: 05/09/2026 Payee: Sample Description: Dinner Amount: -17,000 MNT Ref: T201"
        three="Transaction type: Credit\nAmount: 55000\nPayee: Income"
        rows=bankparse.parse_text("\f".join((one,one,two,three)))
        self.assertEqual([r["reference"] for r in rows],["T200","T201"])
        self.assertEqual([r["category"] for r in rows],["meals","meals"])
        conflict,=bankparse.parse_text(one+"\f"+one.replace("17,000","10,000"))
        self.assertEqual((conflict["amount"],conflict["direction"]),(0,"unknown"))

    def test_invalid_money_or_absent_evidence(self):
        for raw in ("12,34,555", "100.50", "USD 400", "1234567891234567890", "ABC", "1O00"):
            row,=bankparse.parse_text("Merchant: Example\nDebit: "+raw)
            self.assertEqual((row["amount"],row["direction"],row["date"]),(0,"unknown",""))
        self.assertEqual(bankparse.parse_text("Account: 123456789\nBalance: 200,000 ₮\nFee: 500"),[])
        row,=bankparse.parse_text("Date: 02/03\nAmount: 120 000 MNT\nDescription: Rent")
        self.assertEqual((row["amount"],row["direction"],row["date"]),(120000,"unknown",""))

    def test_all_categories(self):
        for label,text in dict(payroll="Цалингийн урьдчилгаа",rent="Office lease",
            utilities="Цахилгааны төлбөр",tax="НӨАТ төлөв",supplies="Dental supplies",
            travel="Нислэгийн тийз",training="Сургалтын төлбөр",marketing="Facebook Ads",meals="Хоол",
            transport="Taxi ride",fees="Гүйлгээний шимтгэл",other="Untitled").items():
            self.assertEqual(bankparse.classify(text),label,text)

    def test_pasted_semicolon_statement_and_repeated_header(self):
        header="Огноо / Date;Хүлээн авагч;Гүйлгээний утга;Зарлага / Debit;Орлого / Credit"
        text=f"Банкны хуулга\n{header}\n2026/12/28;Total Dental;Training fee;5 000;-\n{header}\n2026/12/29;Shop;Sales;-;2 000"
        item,=bankparse.parse_text(text)
        self.assertEqual((item["amount"],item["category"],item["direction"]),(5000,"training","out"))

    def test_ambiguous_ocr_never_joins_different_amounts(self):
        for value in ("12345 MNT 900", "MNT 80000 99", "20.00 15.00"):
            row,=bankparse.parse_text("Date: 2026-12-28\nDebit: "+value)
            self.assertEqual(row["amount"],0)
