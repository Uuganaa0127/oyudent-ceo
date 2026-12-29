"""Import tests use small in-memory fixtures and only the standard library."""
import base64
import io
import unittest
from zipfile import ZipFile, ZIP_DEFLATED

import server
import sheetread


def load(content, name="data.csv"):
    return sheetread.read({"file": {"name": name, "data": base64.b64encode(content).decode()}})


def workbook(cell='<c r="C5" s="1"><v>0.3125</v></c>', mac=False, extra=None):
    parts = {
        "xl/workbook.xml": f"""<workbook xmlns:r="urn:sample"><workbookPr date1904="{int(mac)}"/>
        <sheets><sheet state="hidden" r:id="r1"/><sheet r:id="r2"/></sheets></workbook>""",
        "xl/_rels/workbook.xml.rels": """<Relationships>
        <Relationship Type="type/worksheet" Id="r1" Target="worksheets/sheet1.xml"/>
        <Relationship Type="type/worksheet" Id="r2" Target="/xl/worksheets/sheet3.xml"/>
        </Relationships>""",
        "xl/sharedStrings.xml": """<sst><si><r><t>Da</t></r><r><t>te</t></r></si>
        <si><t>Hours</t></si></sst>""",
        "xl/styles.xml": """<styleSheet><numFmts><numFmt numFmtId="168" formatCode="yyyy-mm-dd"/>
        </numFmts><cellXfs><xf/><xf numFmtId="46"/><xf numFmtId="168"/></cellXfs></styleSheet>""",
        "xl/worksheets/sheet3.xml": f"""<worksheet xmlns="urn:example"><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Job</t></is></c>
        <c r="C1" t="s"><v>1</v></c></row>
        <row r="5"><c r="A5" s="2"><v>61</v></c>{cell}</row>
        </sheetData></worksheet>""",
    }
    parts.update(extra or {})
    payload = io.BytesIO()
    with ZipFile(payload, "w", compression=ZIP_DEFLATED) as archive:
        for name, data in parts.items():
            archive.writestr(name, data)
    return payload.getvalue()


class SheetReaderTests(unittest.TestCase):
    def test_bom_multiline_tsv_and_semicolon(self):
        self.assertEqual(load('\ufeffӨдөр,Ажил\r\n1,"A, B\nC"'.encode()), [["Өдөр","Ажил"],["1","A, B\nC"]])
        rows = load(b"Name\tHours\tCost\n\nTom\t7.5", "1.TSV")
        self.assertEqual(rows[1], ["Tom", "7.5", ""])
        self.assertEqual(rows[1].row_number, 3)
        self.assertEqual(load(b"sep=;\ncount;amount\n1;2000")[1], ["1","2000"])
        self.assertEqual(load(b"count;amount\n1;2000")[1], ["1","2000"])

    def test_excel_visible_dates_and_sparse_rows(self):
        rows = load(workbook(), "report.xlsx")
        self.assertEqual(rows, [["Date","Job","Hours"],["1900-03-01","","7.5"]])
        self.assertEqual(rows[1].row_number, 5)
        self.assertEqual(load(workbook(mac=True), "mac.XLSX")[1][0], "1904-03-02")
        value = '<c r="C5" t="d"><v>2026-12-30T08:00:00Z</v></c>'
        self.assertEqual(load(workbook(value), "date.xlsx")[1][-1], "2026-12-30")

    def test_reject_formulas_and_invalid_references(self):
        for cell in ('<c><f>SUM(1,2)</f><v>3</v></c>', '<c t="s"><v>44</v></c>',
                     '<c r="ZZ5"/>', '<c r="A5"/>', '<c t="e"><v>#VALUE!</v></c>'):
            with self.subTest(cell=cell), self.assertRaises(server.Problem):
                load(workbook(cell), "a.xlsx")

    def test_reject_unsupported_files_and_bad_rows(self):
        for sample in (b"", b"header", b"A,B\n=SUM(5),6", b"X\n @SUM()", b"A\n\x00",
                       b"A\n\xff", b'A,B\n1,"open', b"X\n"*1501, b"A,"*61 + b"\n1,2",
                       b"A\n" + b"z"*4097, b"z" * (sheetread.MAX_BYTES + 1)):
            with self.subTest(length=len(sample)), self.assertRaises(server.Problem):
                load(sample)
        for suffix in ("xls", "xlsx", "xlsm", "docx"):
            with self.assertRaises(server.Problem):
                load(b"INVALID", "data."+suffix)
        with self.assertRaises(server.Problem):
            sheetread.read({"file":{"name":"a.csv","data":"$$"}})

    def test_reject_external_data_dtd_and_large_archives(self):
        for extra in ({"_rels/.rels":'<Relationships><Relationship TargetMode="External"/></Relationships>'},
                      {"xl/sharedStrings.xml":'<!DOCTYPE sst [<!ENTITY x "sample">]><sst/>'},
                      {"xl/connections.xml":"<connections/>"}, {"xl/vbaProject.bin":"x"},
                      {"../other":"x"}, {"extra.bin":b"0" * sheetread.MAX_EXPANDED}):
            with self.subTest(name=next(iter(extra))), self.assertRaises(server.Problem):
                load(workbook(extra=extra), "data.xlsx")
