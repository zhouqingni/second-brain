"""Money and health boards. Two JSON files in the vault hold what the user filled in, everything else is computed."""

from __future__ import annotations

import datetime as dt
import json
import math
import re
import secrets
import threading
from collections import Counter, defaultdict
from pathlib import Path

from desk import EditConflict, install_file, safe_child

LIMIT = 24 * 1024 * 1024
ROWS = 20000
CONFLICT = "看板数据刚被别处改过，未覆盖。请刷新后再试。"
KEY = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
INVEST = ("基金", "股票", "其他投资")
GROUPS = ("活钱", "备用金", *INVEST, "锁着的", "欠款")
SPENDING = "餐饮 购物 交通 住房 娱乐 医疗 学习 人情 其他".split()
EARNING = "工资 兼职 利息 退款 红包 其他".split()
METRICS = ("steps", "sleep", "rhr", "weight", "exercise")
_lock = threading.Lock()


def field(key, label, kind, *aliases, need=False, **more):
    return {"key": key, "label": label, "kind": kind, "aliases": aliases, "need": need, **more}


NOTE = field("note", "备注", "text", "说明", "摘要", limit=200)
# One definition drives the forms, the spreadsheet, the import and what the assistant may change.
TABLES = {
    "accounts": {
        "book": "money",
        "title": "账户",
        "hint": "银行卡、零钱、基金、信用卡都算一个账户。欠款直接写欠多少，不用写负号。",
        "fields": [
            field("name", "账户", "text", "名称", "账户名", "账户名称", need=True, limit=40, eg="银行卡"),
            field("group", "类别", "choice", "分组", "类型", need=True, options=GROUPS),
            field("amount", "现在有多少", "money", "余额", "当前余额", "市值", "金额", need=True, eg="12000"),
            field("cost", "投入的本金", "money", "本金", "成本", eg="只有投资才填"),
            NOTE,
        ],
    },
    "flows": {
        "book": "money",
        "title": "进账出账",
        "hint": "一行一笔。这里不会改账户余额，余额在「账户」里直接写现在的数。",
        "fields": [
            field("day", "日期", "day", "交易时间", "时间", "记账日期", "交易日期", need=True),
            field("kind", "进还是出", "choice", "收/支", "收支", "收支类型", "类型", need=True, options=("出账", "进账")),
            field("amount", "金额", "money", "金额(元)", "金额（元）", "交易金额", need=True, eg="35"),
            field("category", "分类", "text", "交易分类", "类别", limit=20, eg="餐饮", options=[*SPENDING, *EARNING[:-1]]),
            NOTE,
        ],
    },
    "fixed": {
        "book": "money",
        "title": "固定收支",
        "hint": "工资、房租、会员这类按时来的。一年一次的会摊到每个月。",
        "fields": [
            field("name", "名称", "text", "项目", need=True, limit=40, eg="房租"),
            field("kind", "进还是出", "choice", "收支", "类型", need=True, options=("出账", "进账")),
            field("every", "多久一次", "choice", "频率", "周期", need=True, options=("每月", "每年")),
            field("amount", "金额", "money", need=True, eg="2600"),
            NOTE,
        ],
    },
    "dreams": {
        "book": "money",
        "title": "梦想清单",
        "hint": "想买的、想去的。按从上到下的顺序攒，会算出每一样哪个月能实现。",
        "fields": [
            field("name", "梦想", "text", "名称", "想要的", need=True, limit=40, eg="去看海"),
            field("price", "要多少钱", "money", "价格", "金额", "预算", need=True, eg="4500"),
            field("got", "实现了", "flag", "已买", "完成"),
            NOTE,
        ],
    },
    "plan": {
        "book": "money",
        "title": "梦想基金",
        "single": True,
        "hint": "专门留给梦想的钱。",
        "fields": [
            field("saved", "已经攒了", "money", "已存", need=True, eg="3000"),
            field("monthly", "每月存入", "money", "每月存", need=True, eg="800"),
        ],
    },
    "worth": {
        "book": "money",
        "title": "以前的净资产",
        "hint": "改账户时会自动记下当天的数。想补以前的，在这里加。",
        "fields": [
            field("day", "日期", "day", need=True),
            field("net", "净资产", "money", "金额", need=True),
        ],
    },
    "days": {
        "book": "health",
        "title": "每天的数据",
        "hint": "手表和手机里的数据用「导入」更快，这里适合补几天。",
        "fields": [
            field("day", "日期", "day", "date", "时间", need=True),
            field("steps", "步数", "number", "steps", "步数(步)", high=200000),
            field("sleep", "睡眠（小时）", "number", "睡眠", "睡眠时长", "睡眠(小时)", "sleep", high=24),
            field("rhr", "静息心率", "number", "resting heart rate", "静息心率(次/分)", low=20, high=220),
            field("weight", "体重（公斤）", "number", "体重", "体重(kg)", "体重(公斤)", "weight", low=2, high=500),
            field("exercise", "运动（分钟）", "number", "运动", "运动时长", "运动(分钟)", "锻炼", high=1440),
        ],
    },
    "checks": {
        "book": "health",
        "title": "体检和化验",
        "hint": "一行一个项目。填了参考范围，会标出偏高和偏低。",
        "fields": [
            field("day", "日期", "day", "检查日期", need=True),
            field("name", "项目", "text", "检查项目", "名称", need=True, limit=60, eg="总胆固醇"),
            field("value", "结果", "text", "数值", "检查结果", need=True, limit=80, eg="4.6"),
            field("unit", "单位", "text", limit=20, eg="mmol/L"),
            field("low", "参考下限", "number", "下限", low=-1e6, high=1e9),
            field("high", "参考上限", "number", "上限", low=-1e6, high=1e9),
            NOTE,
        ],
    },
    "meds": {
        "book": "health",
        "title": "药和保健品",
        "hint": "停了就写停用日期，记录还在。",
        "fields": [
            field("name", "名称", "text", "药名", "药品", need=True, limit=60, eg="维生素 D"),
            field("kind", "种类", "choice", "类型", need=True, options=("保健品", "处方药", "非处方药")),
            field("dose", "怎么吃", "text", "用法", "用法用量", limit=80, eg="早饭后一粒"),
            field("start", "开始", "day", "开始日期"),
            field("stop", "停用", "day", "停用日期", "结束日期"),
            NOTE,
        ],
    },
    "events": {
        "book": "health",
        "title": "就诊和症状",
        "hint": "看过什么医生、哪天不舒服、对什么过敏。",
        "fields": [
            field("day", "日期", "day", need=True),
            field("kind", "种类", "choice", "类型", need=True, options=("就诊", "症状", "过敏", "疫苗", "其他")),
            field("text", "发生了什么", "text", "内容", "记录", need=True, limit=500, eg="膝盖有点酸，休息两天好了"),
        ],
    },
}
BOOKS = {
    book: [name for name, table in TABLES.items() if table["book"] == book]
    for book in ("money", "health")
}


def today():
    return dt.date.today()


# Cells arrive from forms, spreadsheets and models. Each one is parsed and bounded here.
def number(value, label="数字", low=0, high=1e12):
    if isinstance(value, bool):
        raise ValueError(f"「{label}」要填数字。")
    if isinstance(value, str):
        value = value.translate(str.maketrans("０１２３４５６７８９．－，", "0123456789.-,"))
        value = re.sub(r"[\s,¥￥]|元$|人民币|CNY|RMB", "", value)
        if not re.fullmatch(r"[+-]?\d{1,15}(\.\d{1,12})?", value):
            raise ValueError(f"「{label}」要填数字。")
        value = float(value)
    if not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"「{label}」的数字不对，请检查。")
    value = round(float(value), 2)
    return int(value) if value.is_integer() else value


def day(value, label="日期"):
    if isinstance(value, dt.datetime):
        value = value.date()
    if isinstance(value, dt.date):
        return value.isoformat()
    text = str(value).strip()
    if re.fullmatch(r"\d{5}(\.\d+)?", text):  # A spreadsheet stores dates as a day count.
        return (dt.date(1899, 12, 30) + dt.timedelta(days=int(float(text)))).isoformat()
    match = re.match(r"(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?!\d)", text) or re.match(
        r"(\d{4})(\d{2})(\d{2})(?!\d)", text
    )
    try:
        found = dt.date(*map(int, match.groups()))
        if 1900 <= found.year <= 2200:
            return found.isoformat()
    except (AttributeError, ValueError):
        pass
    raise ValueError(f"「{label}」写成 2026-01-31 这样。")


SAME = {
    "收入": "进账",
    "收": "进账",
    "进": "进账",
    "支出": "出账",
    "支": "出账",
    "出": "出账",
    "月": "每月",
    "年": "每年",
    "现金": "活钱",
    "存款": "备用金",
    "储备": "备用金",
    "投资": "其他投资",
    "锁定": "锁着的",
    "负债": "欠款",
    "信用卡": "欠款",
    "药": "处方药",
    "处方": "处方药",
}


def cell(spec, value):
    label, kind = spec["label"], spec["kind"]
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if kind == "money":
        return number(value, label, -1e12, 1e12)
    if kind == "number":
        return number(value, label, spec.get("low", 0), spec["high"])
    if kind == "day":
        return day(value, label)
    if kind == "flag":
        return value if isinstance(value, bool) else str(value).strip() in ("是", "1", "true", "True", "TRUE", "已买", "√", "✓", "实现了")
    text = str(value).strip()
    if kind == "choice":
        text = SAME.get(text, text)
        if text not in spec["options"]:
            raise ValueError(f"「{label}」可选 " + "、".join(spec["options"]) + "。")
        return text
    text = re.sub(r"\s+", " ", text)
    if len(text) > spec["limit"] or any(ord(ch) < 32 or 0x7F <= ord(ch) < 0xA0 for ch in text):
        raise ValueError(f"「{label}」请控制在 {spec['limit']} 字以内。")
    return text


def clean(table, row):
    """Return a complete row, or say which cell is wrong."""
    if table not in TABLES or not isinstance(row, dict):
        raise ValueError("没有这张表。")
    result = {}
    for spec in TABLES[table]["fields"]:
        value = cell(spec, row.get(spec["key"]))
        if value is None and spec["need"]:
            raise ValueError(f"还差「{spec['label']}」。")
        if value not in (None, False):
            result[spec["key"]] = value
    if table == "flows":
        if result["amount"] < 0:
            result["amount"] = -result["amount"]
        result.setdefault("category", "其他")
    if table == "accounts" and result["group"] == "欠款":
        result["amount"] = abs(result["amount"])
    if table == "days":
        if len(result) < 2:
            raise ValueError("这一天还没有数据。")
        key = result["day"]
    elif TABLES[table].get("single"):
        key = table
    else:
        key = row.get("id") or secrets.token_hex(6)
    if not isinstance(key, str) or not KEY.fullmatch(key):
        raise ValueError("这一行的编号无效。")
    return {"id": key, **result}


def blank(book):
    return {"version": 1, **{name: [] for name in BOOKS[book]}}


def path_of(root, book):
    return safe_child(Path(root), "life", book + ".json")


def load(root, book):
    path = path_of(root, book)
    if not path.exists():
        return blank(book), None
    if not path.is_file() or path.stat().st_size > LIMIT:
        raise ValueError(f"life/{book}.json 过大或不是普通文件，未读取。")
    raw = path.read_bytes()
    try:
        data = json.loads(raw.decode("utf-8-sig"))
        if not isinstance(data, dict) or data.get("version") != 1:
            raise ValueError("version 应为 1")
        result = blank(book)
        for name in BOOKS[book]:
            rows = data.get(name, [])
            if not isinstance(rows, list) or len(rows) > ROWS:
                raise ValueError(TABLES[name]["title"] + "应是列表")
            result[name] = [clean(name, row) for row in rows]
    except (ValueError, UnicodeError) as error:
        raise ValueError(f"life/{book}.json 有一处写错了，未改动文件。{error}") from None
    return result, raw


def save(root, book, data, raw):
    lines = []
    for name in BOOKS[book]:
        if len(data[name]) > ROWS:
            raise ValueError(f"「{TABLES[name]['title']}」最多 {ROWS} 行。")
        rows = ",\n".join("    " + json.dumps(row, ensure_ascii=False) for row in data[name])
        lines.append(f'  "{name}": [' + (f"\n{rows}\n  ]" if rows else "]"))
    payload = ('{\n  "version": 1,\n' + ",\n".join(lines) + "\n}\n").encode()
    if payload == raw:
        return
    path = path_of(root, book)
    path.parent.mkdir(mode=0o700, exist_ok=True)
    try:
        install_file(path, payload, expected=raw)
    except (EditConflict, ValueError):
        raise EditConflict(CONFLICT) from None


def put(data, table, row):
    """Insert or replace one row. Days and the dream fund have one row per key."""
    row = clean(table, row)
    rows = data[table]
    at = next((n for n, old in enumerate(rows) if old["id"] == row["id"]), None)
    if at is None:
        rows.append(row)
    else:
        rows[at] = row
    return row


def note_worth(data):
    """Editing an account records the day's total, which later becomes the curve."""
    if not data["accounts"]:
        return
    now = today().isoformat()
    row = {"day": now, "net": net_of(data)}
    old = next((w for w in data["worth"] if w["day"] == now), None)
    put(data, "worth", {**row, **({"id": old["id"]} if old else {})})


def change(root, edits):
    """Apply a list of row edits. Either every edit is valid and saved, or nothing changes."""
    if not isinstance(edits, list) or not 0 < len(edits) <= 200:
        raise ValueError("没有要改的内容。")
    done = []
    with _lock:
        books = {}
        for edit in edits:
            table = edit.get("table") if isinstance(edit, dict) else None
            if table not in TABLES:
                raise ValueError("没有这张表。")
            book = TABLES[table]["book"]
            data = books.setdefault(book, load(root, book))[0]
            if "drop" in edit:
                rows = [r for r in data[table] if r["id"] != edit["drop"]]
                if len(rows) == len(data[table]):
                    raise ValueError("这一行已经不在了，请刷新。")
                data[table] = rows
                done.append(None)
            elif edit.get("move") in ("up", "down"):
                rows = data[table]
                at = next((n for n, r in enumerate(rows) if r["id"] == edit.get("id")), None)
                to = None if at is None else at + (1 if edit["move"] == "down" else -1)
                if to is not None and 0 <= to < len(rows):
                    rows[at], rows[to] = rows[to], rows[at]
                done.append(None)
            else:
                done.append(put(data, table, edit.get("row")))
        if any(e["table"] == "accounts" and "move" not in e for e in edits):
            note_worth(books["money"][0])
        for book, (data, raw) in books.items():
            save(root, book, data, raw)
    return done


# Computation. The page and the assistant read the same numbers.
def total(values):
    return round(math.fsum(values), 2)


def signed(account):
    return -account["amount"] if account["group"] == "欠款" else account["amount"]


def net_of(data):
    return total(signed(a) for a in data["accounts"])


def months_back(count, end):
    result = []
    year, month = end.year, end.month
    for _ in range(count):
        result.append(f"{year:04d}-{month:02d}")
        year, month = (year - 1, 12) if month == 1 else (year, month - 1)
    return result[::-1]


def month_after(count, start):
    index = start.year * 12 + start.month - 1 + count
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def money(data, now=None):
    now = now or today()
    by = defaultdict(list)
    for account in data["accounts"]:
        by[account["group"]].append(signed(account))
    groups = [
        ("随时能用", total(by["活钱"]), ["活钱"]),
        ("备用金", total(by["备用金"]), ["备用金"]),
        ("投资", total(v for g in INVEST for v in by[g]), list(INVEST)),
        ("锁着的", total(by["锁着的"]), ["锁着的"]),
        ("要还的", total(by["欠款"]), ["欠款"]),
    ]
    held = [a for a in data["accounts"] if a["group"] in INVEST and "cost" in a]
    cost = total(a["cost"] for a in held)
    gain = total(a["amount"] - a["cost"] for a in held)

    def monthly(kind):
        return total(
            f["amount"] / (12 if f["every"] == "每年" else 1) for f in data["fixed"] if f["kind"] == kind
        )

    income, spend = monthly("进账"), monthly("出账")
    sums = defaultdict(lambda: {"进账": [], "出账": []})
    parts = defaultdict(lambda: defaultdict(list))
    for flow in data["flows"]:
        month = flow["day"][:7]
        sums[month][flow["kind"]].append(flow["amount"])
        if flow["kind"] == "出账":
            parts[month][flow["category"]].append(flow["amount"])
    latest = max([f["day"][:7] for f in data["flows"]] + [f"{now.year:04d}-{now.month:02d}"])
    end = dt.date(int(latest[:4]), int(latest[5:]), 1)
    months = [
        {"month": m, "in": total(sums[m]["进账"]), "out": total(sums[m]["出账"])}
        for m in months_back(12, end)
    ]
    spending = {
        m["month"]: sorted(
            ([name, total(v)] for name, v in parts[m["month"]].items()), key=lambda x: -x[1]
        )
        for m in months
    }
    fund = data["plan"][0] if data["plan"] else {"saved": 0, "monthly": 0}
    left = fund["saved"]
    waiting = 0.0
    dreams = []
    for dream in data["dreams"]:
        if dream.get("got"):
            dreams.append({**dream, "has": dream["price"], "when": ""})
            continue
        has = min(left, dream["price"]) if left > 0 else 0
        left -= has
        waiting += dream["price"] - has
        wait = math.ceil(round(waiting / fund["monthly"], 6)) if fund["monthly"] > 0 else None
        when = "now" if waiting == 0 else month_after(wait, now) if wait and wait <= 1200 else ""
        dreams.append({**dream, "has": round(has, 2), "when": when})
    want = total(d["price"] for d in data["dreams"] if not d.get("got"))
    worth = sorted(({"day": w["day"], "net": w["net"]} for w in data["worth"]), key=lambda w: w["day"])
    result = {
        "net": net_of(data),
        "free": total(by["活钱"] + by["备用金"] + by["欠款"]),
        "groups": [{"name": n, "amount": v, "of": of} for n, v, of in groups],
        "invest": {"value": total(a["amount"] for a in held), "cost": cost, "gain": gain} if held else None,
        "fixed": {"in": income, "out": spend, "left": round(income - spend, 2)},
        "months": months,
        "spending": spending,
        "dreams": dreams,
        "fund": {**fund, "want": want},
        "worth": worth,
    }
    result["remind"] = money_reminders(data, result, now)
    return result


def money_reminders(data, sums, now):
    notes = []
    owed = -sums["groups"][4]["amount"]
    if owed > 0 and owed > sums["groups"][0]["amount"]:
        notes.append(["要还的比活钱多", "欠款超过了随时能用的钱，还款前看一眼备用金。"])
    if data["fixed"] and sums["fixed"]["left"] < 0:
        notes.append(["固定支出比固定收入多", f"每个月差 {-sums['fixed']['left']:,.0f} 元。"])
    ready = [d["name"] for d in sums["dreams"] if d["when"] == "now"]
    if ready:
        notes.append(["钱攒够了", "、".join(ready[:3]) + "，可以去实现了。"])
    if data["accounts"] and data["worth"]:
        last = max(w["day"] for w in data["worth"])
        old = (now - dt.date.fromisoformat(last)).days
        if old > 35:
            notes.append(["账户余额很久没更新", f"上次是 {old} 天前，净资产可能不准了。"])
    return notes


def mean(values, digits=2):
    values = [v for v in values if v is not None]
    return round(math.fsum(values) / len(values), digits) if values else None


def judge(check):
    try:
        value = number(check["value"], low=-1e9, high=1e9)
    except ValueError:
        return ""
    if "high" in check and value > check["high"]:
        return "偏高"
    if "low" in check and value < check["low"]:
        return "偏低"
    return "正常" if "high" in check or "low" in check else ""


def health(data, now=None):
    now = now or today()
    days = sorted(data["days"], key=lambda d: d["day"])
    series = [[d["day"], *(d.get(m) for m in METRICS)] for d in days]
    buckets = defaultdict(list)
    for row in series:
        buckets[row[0][:7]].append(row)
    months = [
        [month, *(mean(r[n + 1] for r in rows) for n in range(len(METRICS)))]
        for month, rows in sorted(buckets.items())
    ]
    recent = {}
    for n, metric in enumerate(METRICS):
        known = [(r[0], r[n + 1]) for r in series if r[n + 1] is not None]
        if known:
            last = dt.date.fromisoformat(known[-1][0])
            since = (last - dt.timedelta(days=29)).isoformat()
            values = [v for d, v in known if d >= since]
            recent[metric] = {"mean": mean(values), "count": len(values), "last": known[-1][0], "latest": known[-1][1]}
    checks = defaultdict(list)
    for check in sorted(data["checks"], key=lambda c: c["day"]):
        checks[check["name"]].append({**check, "state": judge(check)})
    items = sorted(checks.items(), key=lambda x: x[1][-1]["state"] not in ("偏高", "偏低"))
    result = {
        "days": series,
        "months": months,
        "recent": recent,
        "checks": [{"name": name, "rows": rows} for name, rows in items],
        "meds": sorted(
            ({**m, "on": not m.get("stop") or m["stop"] >= now.isoformat()} for m in data["meds"]),
            key=lambda m: not m["on"],
        ),
        "events": sorted(data["events"], key=lambda e: e["day"], reverse=True),
    }
    result["remind"] = health_reminders(result, now)
    return result


def health_reminders(sums, now):
    notes = []
    for item in sums["checks"]:
        last = item["rows"][-1]
        if last["state"] in ("偏高", "偏低"):
            notes.append([f"{item['name']}{last['state']}", f"{last['day']} 的结果是 {last['value']} {last.get('unit', '')}，超出了填写的参考范围。".replace(" ，", "，")])
    sleep = sums["recent"].get("sleep")
    if sleep and sleep["count"] >= 7 and sleep["mean"] < 7:
        notes.append(["睡得偏少", f"最近平均 {sleep['mean']:.1f} 小时，一般建议成年人至少 7 小时。"])
    last = max((r["last"] for r in sums["recent"].values()), default="")
    if last and (now - dt.date.fromisoformat(last)).days > 21:
        notes.append(["健康数据该更新了", f"最后一天是 {last}。"])
    return notes


def snapshot(root):
    books = {book: load(root, book)[0] for book in BOOKS}
    return {
        "today": today().isoformat(),
        "tables": {
            name: {
                **{k: v for k, v in table.items() if k != "fields"},
                "fields": [{k: v for k, v in f.items() if k != "aliases"} for f in table["fields"]],
            }
            for name, table in TABLES.items()
        },
        # Daily rows are already in the health series. Send the rest for the forms.
        "rows": {n: books[b][n] for b in BOOKS for n in BOOKS[b] if n != "days"},
        "money": money(books["money"]),
        "health": health(books["health"]),
    }


def merge(root, found):
    """Add imported rows. Named rows update in place, repeated transactions are not added twice."""
    added = Counter()
    with _lock:
        for book in BOOKS:
            if not any(found.get(name) for name in BOOKS[book]):
                continue
            data, raw = load(root, book)
            for name in BOOKS[book]:
                rows = found.get(name) or []
                table = data[name]
                if name == "flows":
                    have = Counter(map(flow_key, table))
                    for row in rows:
                        if have[flow_key(row)] > 0:
                            have[flow_key(row)] -= 1
                        else:
                            table.append(clean(name, {**row, "id": None}))
                            added[name] += 1
                    continue
                known = {natural(name, r): n for n, r in enumerate(table)}
                for row in rows:
                    at = known.get(natural(name, row))
                    old = table[at] if at is not None else {}
                    # An empty cell in the import means "not provided", never "erase".
                    new = clean(name, {**old, **row, "id": old.get("id")})
                    if at is None:
                        known[natural(name, new)] = len(table)
                        table.append(new)
                        added[name] += 1
                    elif new != old:
                        table[at] = new
                        added[name] += 1
            if book == "money" and added["accounts"]:
                note_worth(data)
            save(root, book, data, raw)
    return dict(added)


def flow_key(row):
    return row["day"], row["kind"], row["amount"], row.get("note", "")


def natural(name, row):
    keys = {
        "accounts": ("name",),
        "fixed": ("name", "kind"),
        "dreams": ("name",),
        "worth": ("day",),
        "days": ("day",),
        "checks": ("day", "name"),
        "meds": ("name", "start"),
        "events": ("day", "kind", "text"),
    }.get(name, ())
    return tuple(row.get(k) for k in keys)
