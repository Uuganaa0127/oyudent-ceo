"""Bounded, in-memory value import. No spreadsheet code or linked data is evaluated."""
import base64
import binascii
import csv
import datetime as dt
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import io
import re
import xml.etree.ElementTree as ET
import zipfile
import zlib

from server import check, obj, field, Problem

MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 1500
MAX_COLS = 60
MAX_CELL = 4096
MAX_EXPANDED = 12 * 1024 * 1024
FORMULA = "Paste values only. Remove formulas and external links before importing."
LIMIT = "Use at most 1,500 rows including headers and 60 columns."
INVALID = "Invalid XLSX workbook. Save a new .xlsx copy or export UTF-8 CSV."
NUMBER = re.compile(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[Ee][+-]?[0-9]{1,3})?")


def read(body):
    """Read a browser upload from body.file and return a header and data rows as strings."""
    upload = obj(obj(body).get("file"))
    name = field(upload, "name", limit=255).lower()
    check(name.endswith((".csv", ".tsv", ".xlsx")), "Choose a CSV, TSV or XLSX file.")
    data = upload.get("data")
    check(isinstance(data, str) and 0 < len(data) <= 4 * ((MAX_BYTES + 2) // 3),
          "Upload a nonempty file up to 2 MB.")
    try:
        raw = base64.b64decode(data, validate=True)
    except (ValueError, binascii.Error):
        raise Problem("Invalid file encoding. Choose the file again.") from None
    check(0 < len(raw) <= MAX_BYTES, "Upload a nonempty file up to 2 MB.")
    if not name.endswith(".xlsx"):
        return _collect(_csv(raw, name.endswith(".tsv")))
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as book:
            return _collect(_excel(book))
    except (zipfile.BadZipFile, ET.ParseError, zlib.error, KeyError, IndexError, ValueError,
            OverflowError, InvalidOperation, RuntimeError, NotImplementedError, EOFError, OSError):
        raise Problem(INVALID) from None


class _Row(list):
    """Ordinary list with a worksheet row number for import error reporting."""
    __slots__ = ("row_number",)


def _collect(rows):
    output, size = [], 0
    for n, (line, cells) in enumerate(rows, 1):
        check(n <= MAX_ROWS and len(cells) <= MAX_COLS, LIMIT)
        row = _Row()
        row.row_number = line
        for col, value in enumerate(cells, 1):
            check(len(value) <= MAX_CELL and "\x00" not in value,
                  f"Check row {line}, column {col}. Use up to {MAX_CELL} characters.")
            value = value.strip()
            if value.startswith(("=", "+", "-", "@")) and not NUMBER.fullmatch(value):
                raise Problem(f"Row {line}, column {col}. {FORMULA}")
            size += len(value)
            check(size <= MAX_BYTES, "Too much cell data. Upload fewer rows.")
            row.append(value)
        if not any(row):
            continue
        if output:
            row += [""] * max(0, len(output[0]) - len(row))
        output.append(row)
    check(len(output) >= 2, "Include column headers and at least one row of data.")
    return output


def _csv(raw, tsv):
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise Problem("Save CSV or TSV files as UTF-8.") from None
    check("\x00" not in text, "Choose a UTF-8 text file.")
    header = text.lstrip().splitlines()[0] if text.strip() else ""
    # Excel sometimes emits a delimiter hint on the first line.
    offset = 0
    if re.fullmatch(r"sep=[,;\t]", header, re.I):
        sep = header[-1]
        offset = 1
        text = text.lstrip()[len(header):].lstrip("\r\n")
    elif tsv:
        sep = "\t"
    else:
        outside_quotes = re.sub(r'"[^"]*"', "", header)
        sep = max([",", ";", "\t"], key=outside_quotes.count)
    try:
        reader = csv.reader(io.StringIO(text, newline=""), delimiter=sep, strict=True)
        for row in reader:
            yield reader.line_num + offset, row
    except csv.Error:
        raise Problem("Invalid CSV. Check quoted text, separators and cell lengths.") from None


class _SafeTree(ET.TreeBuilder):
    """Reject DTDs before entity processing and cap XML depth and node count."""
    count = depth = 0

    def doctype(self, *args):
        raise Problem("XML document types are not supported.")

    def start(self, tag, attrs):
        self.count += 1
        self.depth += 1
        check(self.count <= 210000 and self.depth <= 64 and len(attrs) <= 128, INVALID)
        # Accept either the strict or transitional spreadsheet namespace.
        return super().start(tag.rsplit("}", 1)[-1], attrs)

    def end(self, tag):
        self.depth -= 1
        return super().end(tag.rsplit("}", 1)[-1])


def _xml(book, path):
    content = book.read(path)
    check(len(content) <= 6 * 1024 * 1024 and b"\x00" not in content, INVALID)
    return ET.fromstring(content.decode("utf-8-sig"), parser=ET.XMLParser(target=_SafeTree()))


def _worksheet(book, workbook):
    links = {}
    for path in book.namelist():
        if path.lower().endswith(".rels"):
            for link in _xml(book, path).findall("Relationship"):
                target = link.get("Target", "")
                check(link.get("TargetMode", "Internal").lower() == "internal"
                      and ":" not in target and not target.startswith("//"), FORMULA)
                if path == "xl/_rels/workbook.xml.rels" and link.get("Type", "").endswith("/worksheet"):
                    links[link.get("Id")] = target
    for sheet in workbook.findall("sheets/sheet"):
        if sheet.get("state", "visible") != "visible":
            continue
        rid = next((v for k, v in sheet.attrib.items() if k.endswith("}id")), None)
        if rid not in links:
            continue
        target = links[rid]
        path = target[1:] if target.startswith("/") else "xl/" + target
        check(path.startswith("xl/worksheets/") and path.endswith(".xml"), INVALID)
        return _xml(book, path)
    raise Problem("Include a visible Excel worksheet.")


def _formats(book):
    if "xl/styles.xml" not in book.namelist():
        return []
    root = _xml(book, "xl/styles.xml")
    custom = {int(n.get("numFmtId", "-1")): n.get("formatCode", "").lower()
              for n in root.findall("numFmts/numFmt")}
    formats = []
    for style in root.findall("cellXfs/xf"):
        code = int(style.get("numFmtId", "0"))
        pattern = re.sub(r'"[^"]*"|\\.|\[[^\]]*\]', "", custom.get(code, ""))
        if code in {14, 15, 16, 17, 22} or 27 <= code <= 36 or 50 <= code <= 58 or re.search("[dy]", pattern):
            formats.append("date")
        elif code in {18, 19, 20, 21, 45, 46, 47} or re.search("[hs]", pattern):
            formats.append("time")
        else:
            formats.append("")
    return formats


def _rich_text(node):
    # Read plain values or rich text runs, excluding phonetic annotations.
    return node.findtext("t", "") + "".join(run.findtext("t", "") for run in node.findall("r"))


def _cell(cell, strings, formats, mac):
    check(cell.find("f") is None, FORMULA)
    kind = cell.get("t", "n")
    value = cell.findtext("v", "")
    if kind == "inlineStr":
        node = cell.find("is")
        return _rich_text(node) if node is not None else ""
    if not value:
        return ""
    if kind == "s":
        idx = int(value)
        check(0 <= idx < len(strings), INVALID)
        return strings[idx]
    if kind == "d":
        return dt.datetime.fromisoformat(value.rstrip("Z")).date().isoformat()
    if kind in ("b", "str"):
        return value
    check(kind == "n" and len(value) <= 64 and NUMBER.fullmatch(value), "Check for Excel cell errors.")
    style = int(cell.get("s", "0"))
    check(style == 0 or 0 < style < len(formats), INVALID)
    fmt = formats[style] if formats else ""
    if fmt == "date":
        serial = Decimal(value)
        check(0 <= serial <= 3000000, "Invalid Excel date.")
        days = int(serial)
        check(mac or days != 60, "Invalid Excel date. February 1900 has 28 days.")
        # In the 1900 date system, serial 60 represents a nonexistent leap day.
        base = dt.date(1904, 1, 1) if mac else dt.date(1899, 12, 31)
        return (base + dt.timedelta(days=days - int(not mac and days > 60))).isoformat()
    if fmt == "time":
        hours = Decimal(value) * 24
        check(abs(hours) <= 100000, "Check the time or duration in Excel.")
        rounded = hours.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        return format(rounded, "f").rstrip("0").rstrip(".")
    return value


def _excel(book):
    entries = book.infolist()
    check(len(entries) <= 512 and sum(e.file_size for e in entries) <= MAX_EXPANDED,
          "Excel workbook is too large when expanded. Export a smaller worksheet.")
    paths = set()
    for part in entries:
        path = part.filename.lower()
        check(path not in paths and not path.startswith("/") and "\\" not in path
              and ".." not in path.split("/") and not part.flag_bits & 1
              and part.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED), INVALID)
        check(not path.startswith(("xl/externallinks/", "xl/connections", "xl/querytables/",
                                   "xl/vbaproject", "xl/macrosheets/")), FORMULA)
        paths.add(path)
    workbook = _xml(book, "xl/workbook.xml")
    props = workbook.find("workbookPr")
    mac = props is not None and props.get("date1904", "0").lower() in ("1", "true")
    sheet = _worksheet(book, workbook)
    formats = _formats(book)
    strings = []
    if "xl/sharedStrings.xml" in book.namelist():
        strings = [_rich_text(n) for n in _xml(book, "xl/sharedStrings.xml").findall("si")]
    previous = 0
    for node in sheet.findall("sheetData/row"):
        number = int(node.get("r", str(previous + 1)))
        check(previous < number <= 1048576, INVALID)
        previous = number
        row = []
        for cell in node.findall("c"):
            index = len(row)
            if "r" in cell.attrib:
                match = re.fullmatch(r"([A-Z]{1,3})([1-9][0-9]{0,6})", cell.attrib["r"])
                check(match and int(match[2]) == number, INVALID)
                col = 0
                for letter in match[1]:
                    col = col * 26 + ord(letter) - 64
                index = col - 1
            check(len(row) <= index < MAX_COLS, LIMIT)
            row.extend([""] * (index - len(row)))
            row.append(_cell(cell, strings, formats, mac))
        yield number, row
