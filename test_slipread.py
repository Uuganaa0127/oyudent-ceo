"""Offline reader checks. Native OCR is opt-in so ordinary tests need no extra tools."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import slipread


def sample_pdf(pages=1):
    """Construct a valid synthetic PDF with selectable text, entirely in memory."""
    children = " ".join(f"{4+2*i} 0 R" for i in range(pages))
    objects = ["<< /Type /Catalog /Pages 2 0 R >>",
               f"<< /Type /Pages /Count {pages} /Kids [{children}] >>",
               "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    for i in range(pages):
        drawing = ("1 1 1 rg 0 0 612 320 re f 0 0 0 rg "
                   f"BT /F 32 Tf 40 240 Td (PAYMENT SLIP {i+1}) Tj "
                   "0 -54 Td (Date: 2026-12-01) Tj 0 -54 Td (Payee: Sample) Tj 0 -54 Td (Debit: 123450 MNT) Tj ET")
        objects.extend(["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 320] "
                        f"/Resources << /Font << /F 3 0 R >> >> /Contents {5+2*i} 0 R >>",
                        f"<< /Length {len(drawing)} >>\nstream\n{drawing}\nendstream"])
    doc = "%PDF-1.4\n"
    offsets = []
    for index, obj in enumerate(objects, 1):
        offsets.append(len(doc))
        doc += f"{index} 0 obj\n{obj}\nendobj\n"
    start = len(doc)
    doc += f"xref\n0 {len(objects)+1}\n0000000000 65535 f \n"
    doc += "".join(f"{offset:010d} 00000 n \n" for offset in offsets)
    doc += f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n"
    return doc.encode("ascii")


class SlipReadTests(unittest.TestCase):
    def test_invalid_mime_and_size_do_not_start_a_reader(self):
        with patch.object(slipread, "_commands") as commands:
            for data, mime in [(None, "image/jpeg"), (b"abc", "image/jpeg"), (b"", "image/png"),
                               (b"%PDF-", {}), (b"%PDF-", "text/html"), (sample_pdf(), "image/png"),
                               (b"%PDF-" + bytes(3*1024*1024), "application/pdf")]:
                self.assertEqual(slipread.extract(data, mime), "")
            commands.assert_not_called()

    def test_private_file_cleanup_and_fallback(self):
        payload = sample_pdf()
        paths = []
        def commands(path, deadline):
            paths.append(path)
            self.assertEqual(path.read_bytes(), payload)
            yield [sys.executable, "-c", "raise SystemExit(1)"]
            yield [sys.executable, "-c", "import sys;sys.stdout.buffer.write('Хүлээн авагч\\x00   \\n123450'.encode())"]
        with patch.object(slipread, "_commands", commands):
            self.assertEqual(slipread.extract(payload, "application/pdf"), "Хүлээн авагч\n123450")
        self.assertFalse(paths[0].parent.exists())

    def test_timeout_large_output_and_unavailable_tool(self):
        def read(code, timeout):
            return slipread._read([sys.executable, "-c", code], time.monotonic()+timeout)
        self.assertEqual(read("import time;time.sleep(5)", .1), "")
        self.assertEqual(read("print('a'*300000)", 3), "")
        self.assertEqual(len(read("print('a'*50000)", 3)), slipread._MAX_TEXT)
        with patch.object(slipread, "_commands", return_value=[["/missing/oyudent/reader"]]):
            self.assertEqual(slipread.extract(sample_pdf(), "application/pdf"), "")

    def test_reader_busy(self):
        with slipread._lock:
            self.assertEqual(slipread.extract(sample_pdf(), "application/pdf"), "")

    @unittest.skipUnless(sys.platform == "darwin" and os.environ.get("OYUDENT_TEST_SLIP_READER"),
                         "opt-in Mac PDFKit check")
    def test_mac_native_document(self):
        self.assertTrue(slipread._mac_reader(time.monotonic()+18))
        output = slipread.extract(sample_pdf(5), "application/pdf")
        self.assertEqual(output.count("123450"), 4)
        self.assertIn("PAYMENT SLIP 4", output)
        self.assertNotIn("PAYMENT SLIP 5", output)
        self.assertEqual(len(output.split("\f")), 4)
        import base64
        import bank
        receipt = "data:application/pdf;base64," + base64.b64encode(sample_pdf()).decode("ascii")
        row, = bank.preview(dict(kind="slip", receipt=receipt))["rows"]
        self.assertEqual((row["date"], row["payee"], row["amount"], row["direction"]),
                         ("2026-12-01", "Sample", 123450, "out"))

    @unittest.skipUnless(sys.platform == "darwin" and os.environ.get("OYUDENT_TEST_SLIP_READER"),
                         "opt-in Mac Vision check")
    def test_mac_native_images(self):
        with tempfile.TemporaryDirectory() as temp:
            sample = Path(temp) / "sample.pdf"
            sample.write_bytes(sample_pdf())
            for kind in ("png", "jpeg"):
                with self.subTest(kind=kind):
                    image = sample.with_suffix("." + kind)
                    subprocess.run(["/usr/bin/sips", "-s", "format", kind, str(sample), "--out", str(image)],
                                   check=True, timeout=10, capture_output=True)
                    result = slipread.extract(image.read_bytes(), "image/" + kind)
                    self.assertIn("123450", result)
            with self.subTest(kind="scanned PDF"):
                scan = Path(temp) / "scan.pdf"
                subprocess.run(["/usr/bin/sips", "-s", "format", "pdf", str(image), "--out", str(scan)],
                               check=True, timeout=10, capture_output=True)
                self.assertIn("123450", slipread.extract(scan.read_bytes(), "application/pdf"))
