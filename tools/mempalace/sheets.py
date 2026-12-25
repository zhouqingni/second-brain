"""Read and write the board as a spreadsheet, and read an Apple Health export. Standard library only."""

from __future__ import annotations

import csv
import datetime as dt
import io
import re
import zipfile
from collections import defaultdict
from html import escape
from pathlib import Path
from xml.etree import ElementTree

import life

MAX_SHEET = 64 * 1024 * 1024
MAX_EXPORT = 16 * 1024 * 1024 * 1024
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
LINK = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def tidy(value):
    return re.sub(r"[\s*：:]+", "", str(value)).replace("（", "(").replace("）", ")").lower()


def part(book, name):
    info = book.getinfo(name)
    if info.file_size > MAX_SHEET:
        raise ValueError("表格太大，请分成几份再导入。")
    data = book.read(info)
    if b"<!DOCTYPE" in data[:4096] or b"<!ENTITY" in data:
        raise ValueError("这份表格里有不支持的内容，未读取。")
    return ElementTree.fromstring(data)


def read_xlsx(path):
    with zipfile.ZipFile(path) as book:
        names = set(book.namelist())
        shared = []
        if "xl/sharedStrings.xml" in names:
            shared = ["".join(t.text or "" for t in si.iter(MAIN + "t")) for si in part(book, "xl/sharedStrings.xml")]
        links = {r.get("Id"): r.get("Target", "") for r in part(book, "xl/_rels/workbook.xml.rels")}
        result = []
        for sheet in part(book, "xl/workbook.xml").iter(MAIN + "sheet"):
            target = links.get(sheet.get(LINK), "")
            target = target.lstrip("/") if target.startswith("/") else "xl/" + target
            if target not in names:
                continue
            rows = []
            for row in part(book, target).iter(MAIN + "row"):
                cells = []
                for item in row.iter(MAIN + "c"):
                    ref = re.match(r"[A-Z]{1,3}", item.get("r") or "")
                    at = len(cells)
                    if ref:
                        at = 0
                        for ch in ref.group():
                            at = at * 26 + ord(ch) - 64
                        at -= 1
                    if at > 200:
                        break
                    cells += [""] * (at + 1 - len(cells))
                    raw = item.findtext(MAIN + "v") or ""
                    kind = item.get("t")
                    if kind == "s":
                        raw = shared[int(raw)] if raw.isdigit() and int(raw) < len(shared) else ""
                    elif kind == "inlineStr":
                        raw = "".join(t.text or "" for t in item.iter(MAIN + "t"))
                    elif kind == "b":
                        raw = "是" if raw == "1" else ""
                    elif kind == "e":
                        raw = ""
                    cells[at] = raw
                rows.append(cells)
            result.append((sheet.get("name", ""), rows))
        return result


def decode(raw):
    for encoding in ("utf-8-sig", "gb18030"):
        try:
            return raw.decode(encoding)
        except UnicodeError:
            continue
    raise ValueError("看不懂这份文件的文字编码，请另存为 UTF-8。")


class Unknown(ValueError):
    """A readable file whose columns are not ours. An AI can still map it."""


def csv_rows(text):
    if "\x00" in text:
        raise ValueError("这不是文字表格。")
    line = max(text.splitlines()[:40], key=lambda s: s.count(",") + s.count("\t"), default="")
    mark = "\t" if line.count("\t") > line.count(",") else ","
    try:
        return list(csv.reader(io.StringIO(text), delimiter=mark))
    except csv.Error:
        raise ValueError("这份 CSV 有一行读不出来。") from None


def read_csv(path):
    return [("", csv_rows(decode(Path(path).read_bytes())))]


def columns(table, header):
    """Match one header row against a table. A note may collect several columns."""
    cells = [tidy(c) for c in header]
    found = {}
    for spec in life.TABLES[table]["fields"]:
        for label in (spec["label"], *spec["aliases"], spec["key"]):
            if tidy(label) in cells:
                found[spec["key"]] = [cells.index(tidy(label))]
                break
    if table == "flows":
        extra = [cells.index(k) for k in ("交易对方", "商品说明", "商品") if k in cells]
        if extra:
            found["note"] = extra
        for k in ("交易状态", "当前状态"):
            if k in cells:
                found["state"] = [cells.index(k)]
    return found


def recognise(title, rows):
    """Bills put a page of text above the table, so look for the header instead of assuming row one."""
    best = None
    named = [n for n, t in life.TABLES.items() if t["title"] == title.strip()]
    for at, header in enumerate(rows[:60]):
        if sum(1 for c in header if str(c).strip()) < 2:
            continue
        for name in named or life.TABLES:
            found = columns(name, header)
            need = [f["key"] for f in life.TABLES[name]["fields"] if f["need"]]
            missing = [k for k in need if k not in found]
            # A signed amount says the direction by itself.
            if missing and not (name == "flows" and missing == ["kind"]):
                continue
            if name == "days" and len(found) < 2:
                continue
            score = (len(found), -at)
            if best is None or score > best[0]:
                best = (score, name, at, found)
    return best and best[1:]


def rows_of(sheets):
    result, skipped, seen = defaultdict(list), 0, False
    for title, rows in sheets:
        known = recognise(title, rows)
        if not known:
            continue
        seen = True
        name, at, found = known
        specs = {f["key"]: f for f in life.TABLES[name]["fields"]}
        for line in rows[at + 1 :]:
            row = {}
            for key, spots in found.items():
                values = [str(line[s]).strip() for s in spots if s < len(line)]
                values = [v for v in values if v not in ("", "/", "--")]
                if values:
                    row[key] = " ".join(values)
            state = row.pop("state", "")
            if not row:
                continue
            if name == "flows":
                if any(word in state for word in ("关闭", "已全额退款", "失败")) or row.get("kind") in ("不计收支", "中性交易"):
                    skipped += 1
                    continue
                if "kind" not in found:
                    row["kind"] = "出账" if str(row.get("amount", "")).lstrip("¥￥ ").startswith("-") else "进账"
            for key in ("note", "name", "category"):
                if key in row and key in specs:
                    row[key] = re.sub(r"[\x00-\x1f\x7f-\x9f]+", " ", row[key])[: specs[key]["limit"]]
            try:
                result[name].append(life.clean(name, row))
            except ValueError:
                skipped += 1
    if not seen:
        raise Unknown("没认出这张表。表头要有日期、金额、收支这类列名，也可以先下载空白表格照着填。")
    return dict(result), skipped


# Apple Health. A phone and a watch both count the same walk, so never add sources together.
STAMP = "%Y-%m-%d %H:%M:%S"
APPLE = {
    "HKQuantityTypeIdentifierStepCount": "steps",
    "HKQuantityTypeIdentifierAppleExerciseTime": "exercise",
    "HKQuantityTypeIdentifierRestingHeartRate": "rhr",
    "HKQuantityTypeIdentifierBodyMass": "weight",
    "HKCategoryTypeIdentifierSleepAnalysis": "sleep",
}


def read_apple(stream):
    sums = {"steps": defaultdict(float), "exercise": defaultdict(float)}
    beats, weights, nights = defaultdict(list), {}, defaultdict(list)
    root = None
    try:
        for event, node in ElementTree.iterparse(stream, events=("start", "end")):
            if root is None:
                root = node
                if node.tag != "HealthData":
                    raise ValueError("这不是苹果健康导出的文件。")
                continue
            if event != "end" or node.tag != "Record":
                if event == "end" and node.tag in ("Workout", "ActivitySummary", "Correlation", "ClinicalRecord", "Me", "ExportDate"):
                    root.clear()
                continue
            metric = APPLE.get(node.get("type"))
            if metric:
                start, value = (node.get("startDate") or "")[:19], node.get("value") or ""
                try:
                    if metric == "sleep":
                        if "Asleep" in value:
                            begin = dt.datetime.strptime(start, STAMP)
                            end = dt.datetime.strptime((node.get("endDate") or "")[:19], STAMP)
                            if begin < end <= begin + dt.timedelta(hours=24):
                                # Falling asleep after six in the evening belongs to the next morning.
                                nights[(begin + dt.timedelta(hours=6)).date().isoformat()].append((begin, end))
                    elif metric in sums:
                        sums[metric][start[:10], node.get("sourceName")] += float(value)
                    elif metric == "rhr":
                        beats[start[:10]].append(float(value))
                    else:
                        kilos = float(value) * {"lb": 0.45359237, "g": 0.001, "st": 6.35029318}.get(node.get("unit"), 1)
                        if start > weights.get(start[:10], ("",))[0]:
                            weights[start[:10]] = (start, kilos)
                except ValueError:
                    pass
            root.clear()
    except ElementTree.ParseError:
        raise ValueError("这份导出文件不完整，请重新导出一次。") from None
    days = defaultdict(dict)
    for metric, values in sums.items():
        for (day, _), amount in values.items():
            days[day][metric] = max(days[day].get(metric, 0), round(amount))
    for day, values in beats.items():
        days[day]["rhr"] = round(sum(values) / len(values))
    for day, (_, kilos) in weights.items():
        days[day]["weight"] = round(kilos, 1)
    for day, spans in nights.items():
        asleep, edge = 0.0, None
        for begin, end in sorted(spans):
            begin = max(begin, edge) if edge else begin
            if end > begin:
                asleep += (end - begin).total_seconds()
                edge = end
        days[day]["sleep"] = round(asleep / 3600, 2)
    rows, skipped = [], 0
    for day, values in sorted(days.items()):
        try:
            rows.append(life.clean("days", {"day": day, **values}))
        except ValueError:
            skipped += 1
    if not rows:
        raise ValueError("文件里没有步数、睡眠、心率或体重。")
    return {"days": rows[-life.ROWS :]}, skipped


def read(path, name=""):
    """Return (rows by table, skipped lines) for any file the board can take."""
    path = Path(path)
    suffix = Path(name or path.name).suffix.lower()
    try:
        if zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as book:
                if "xl/workbook.xml" in book.namelist():
                    return rows_of(read_xlsx(path))
                exports = [
                    i for i in book.infolist() if i.filename.lower().endswith(".xml") and "cda" not in i.filename.lower()
                    and i.filename.count("/") <= 1
                ]
                if not exports:
                    raise Unknown("没认出这个压缩包。")
                entry = max(exports, key=lambda i: i.file_size)
                if entry.file_size > MAX_EXPORT:
                    raise ValueError("导出文件太大。")
                with book.open(entry) as stream:
                    if b"<HealthData" not in stream.read(65536):
                        raise Unknown("没认出这个压缩包。")
                with book.open(entry) as stream:
                    return read_apple(stream)
        if suffix == ".xml":
            with path.open("rb") as stream:
                return read_apple(stream)
        if suffix in (".csv", ".tsv", ".txt"):
            if path.stat().st_size > MAX_SHEET:
                raise ValueError("表格太大，请分成几份再导入。")
            return rows_of(read_csv(path))
    except (zipfile.BadZipFile, ElementTree.ParseError, KeyError, csv.Error, RuntimeError):
        raise ValueError("文件打不开，可能没有下载完整，或者有密码。") from None
    raise Unknown("可以导入 Excel（.xlsx）、CSV、JSON，或手机健康应用导出的 zip。")


# Writing. One sheet per table with the same headers the import looks for.
def letter(n):
    return (letter(n // 26 - 1) if n >= 26 else "") + chr(65 + n % 26)


def write_xlsx(books, tables=None):
    tables = tables or list(life.TABLES)
    out = io.BytesIO()
    head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    package = "http://schemas.openxmlformats.org/package/2006"
    space = MAIN[1:-1]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as book:

        def add(name, text):
            book.writestr(name, head + text)

        kinds = "".join(
            f'<Override PartName="/xl/worksheets/sheet{n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            for n in range(1, len(tables) + 1)
        )
        add(
            "[Content_Types].xml",
            f'<Types xmlns="{package}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            f'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>{kinds}</Types>',
        )
        add("_rels/.rels", f'<Relationships xmlns="{package}/relationships"><Relationship Id="r1" Type="{office}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        add(
            "xl/workbook.xml",
            f'<workbook xmlns="{space}" xmlns:r="{office}"><sheets>'
            + "".join(f'<sheet name="{escape(life.TABLES[t]["title"])}" sheetId="{n}" r:id="s{n}"/>' for n, t in enumerate(tables, 1))
            + "</sheets></workbook>",
        )
        add(
            "xl/_rels/workbook.xml.rels",
            f'<Relationships xmlns="{package}/relationships">'
            + "".join(f'<Relationship Id="s{n}" Type="{office}/worksheet" Target="worksheets/sheet{n}.xml"/>' for n in range(1, len(tables) + 1))
            + f'<Relationship Id="st" Type="{office}/styles" Target="styles.xml"/></Relationships>',
        )
        add(
            "xl/styles.xml",
            f'<styleSheet xmlns="{space}"><fonts count="2"><font><sz val="12"/><name val="Arial"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts>'
            '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1D5F60"/></patternFill></fill></fills>'
            '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
            '<cellXfs count="2"><xf fontId="0"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>',
        )
        for n, name in enumerate(tables, 1):
            specs = life.TABLES[name]["fields"]

            def text(ref, value, style=""):
                return f'<c r="{ref}" t="inlineStr"{style}><is><t xml:space="preserve">{escape(str(value))}</t></is></c>'

            lines = ['<row r="1">' + "".join(text(f"{letter(c)}1", f["label"], ' s="1"') for c, f in enumerate(specs)) + "</row>"]
            for r, row in enumerate(books.get(name, []), 2):
                cells = []
                for c, spec in enumerate(specs):
                    value = row.get(spec["key"])
                    ref = f"{letter(c)}{r}"
                    if value is True:
                        cells.append(text(ref, "是"))
                    elif isinstance(value, (int, float)):
                        cells.append(f'<c r="{ref}"><v>{value}</v></c>')
                    elif value:
                        cells.append(text(ref, value))
                lines.append(f'<row r="{r}">{"".join(cells)}</row>')
            rules = [
                f'<dataValidation type="list" allowBlank="1" sqref="{letter(c)}2:{letter(c)}2000"><formula1>"{",".join(f["options"])}"</formula1></dataValidation>'
                for c, f in enumerate(specs)
                if f["kind"] == "choice"
            ]
            add(
                f"xl/worksheets/sheet{n}.xml",
                f'<worksheet xmlns="{space}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                f'<cols><col min="1" max="{len(specs)}" width="18" customWidth="1"/></cols><sheetData>{"".join(lines)}</sheetData>'
                + (f'<dataValidations count="{len(rules)}">{"".join(rules)}</dataValidations>' if rules else "")
                + "</worksheet>",
            )
    return out.getvalue()
