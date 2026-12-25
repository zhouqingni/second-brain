"""Boards: the sums, the files people bring, and an assistant that never writes on its own."""

from __future__ import annotations

import datetime as dt
import http.client
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import assistant
import life
import local_server
import mapping
import sheets
from reader import Library
from starter import create


def rows(root, table, *items):
    life.change(root, [{"table": table, "row": item} for item in items])


class LifeTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "Test 资料库"
        self.root.mkdir()

    def file(self, name, data):
        path = self.root / name
        path.write_bytes(data if isinstance(data, bytes) else data.encode())
        return path

    def test_filling_the_table_gives_every_number(self):
        rows(
            self.root,
            "accounts",
            {"name": "工资卡", "group": "活钱", "amount": "8,000"},
            {"name": "指数基金", "group": "基金", "amount": 5500, "cost": 5000},
            {"name": "信用卡", "group": "欠款", "amount": 1200},
        )
        rows(
            self.root,
            "fixed",
            {"name": "工资", "kind": "进账", "every": "每月", "amount": 6000},
            {"name": "保险", "kind": "出账", "every": "每年", "amount": 1200},
        )
        rows(self.root, "dreams", {"name": "望远镜", "price": 1500}, {"name": "旅行", "price": 1000})
        rows(self.root, "plan", {"saved": 1500, "monthly": 500})
        money = life.snapshot(self.root)["money"]
        self.assertEqual((money["net"], money["free"]), (12300, 6800))
        self.assertEqual(money["invest"]["gain"], 500)
        self.assertEqual(money["fixed"]["left"], 5900)
        self.assertEqual(money["dreams"][0]["when"], "now")
        self.assertRegex(money["dreams"][1]["when"], r"^\d{4}-\d{2}$")
        self.assertEqual(money["worth"][-1]["net"], 12300)

    def test_a_wrong_row_changes_nothing(self):
        rows(self.root, "accounts", {"name": "零钱", "group": "活钱", "amount": 10})
        with self.assertRaises(ValueError):
            life.change(
                self.root,
                [
                    {"table": "accounts", "row": {"name": "卡", "group": "活钱", "amount": 5}},
                    {"table": "accounts", "row": {"name": "坏的", "group": "活钱", "amount": "很多"}},
                ],
            )
        self.assertEqual(life.snapshot(self.root)["money"]["net"], 10)

    def test_a_sheet_survives_the_round_trip_and_repeats_nothing(self):
        rows(self.root, "flows", *[{"day": "2025-03-01", "kind": "出账", "amount": 12, "category": "餐饮"}] * 2)
        data = life.load(self.root, "money")[0]
        path = self.file("账本.xlsx", sheets.write_xlsx(data, life.BOOKS["money"]))
        found, _ = sheets.read(path)
        self.assertEqual(len(found["flows"]), 2)
        self.assertEqual(sum(life.merge(self.root, found).values()), 0)

    def test_apple_health_counts_each_step_and_night_once(self):
        record = '<Record type="HKQuantityTypeIdentifierStepCount" sourceName="{}" unit="count" startDate="2025-03-02 {}:00 +0800" endDate="2025-03-02 {}:30 +0800" value="{}"/>'
        sleep = '<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="表" startDate="2025-03-01 {} +0800" endDate="2025-03-02 {} +0800" value="HKCategoryValueSleepAnalysisAsleepCore"/>'
        xml = (
            "<?xml version='1.0'?><HealthData>"
            + record.format("手机", "09:00", "09:00", 900)
            + record.format("表", "09:00", "09:00", 1000)
            + sleep.format("23:00:00", "06:00:00")
            + sleep.format("23:30:00", "05:00:00")
            + "</HealthData>"
        )
        packed = io.BytesIO()
        with zipfile.ZipFile(packed, "w") as z:
            z.writestr("apple_health_export/export.xml", xml)
        found, _ = sheets.read(self.file("export.zip", packed.getvalue()))
        self.assertEqual([(d["day"], d["steps"], d["sleep"]) for d in found["days"]], [("2025-03-02", 1000, 7)])

    def test_any_other_watch_is_mapped_by_rules_and_summed_here(self):
        noon = lambda d, h: int(dt.datetime(2025, 3, d, h).timestamp() * 1000)
        points = [
            {"startTime": noon(3, h), "device": who, "value": json.dumps({"step": n})}
            for who, n in (("表", 700), ("手机", 400))
            for h in (9, 15)
        ]
        night = [
            {"startTime": noon(3, 0), "endTime": noon(3, 6), "stage": "睡着"},
            {"startTime": noon(3, 6), "endTime": noon(3, 7), "stage": "清醒"},
        ]
        path = self.file("别家手表.json", json.dumps([{"kind": "步", "points": points}, {"kind": "睡", "points": night}]))
        with self.assertRaises(sheets.Unknown):
            sheets.read(path)
        sets = mapping.load(path)
        self.assertIn("value.step", mapping.question(sets, "health"))
        where = next(i for i, (_, r) in enumerate(sets) if any("value.step" in x for x in r))
        rules = [
            {"set": where, "metric": "steps", "time": "startTime", "value": "value.step", "how": "sum", "source": "device"},
            {"set": where, "metric": "sleep", "time": "startTime", "end": "endTime", "how": "span", "where": {"stage": ["睡着"]}},
            {"set": 99, "metric": "weight", "time": "x", "value": "y"},
        ]
        found, skipped = mapping.apply(json.dumps({"rules": rules}), sets, "health")
        self.assertEqual([(d["day"], d["steps"], d["sleep"]) for d in found["days"]], [("2025-03-03", 1400, 6)])
        self.assertEqual(skipped, 1)

    def test_the_key_stays_here_and_follows_no_new_address(self):
        base = {"way": "openai", "url": "https://one.example/v1", "model": "m", "key": "secret-key"}
        shown = assistant.configure(self.root, base)
        self.assertNotIn("secret-key", json.dumps(shown))
        self.assertTrue(shown["hasKey"])
        if os.name == "posix":
            self.assertEqual(assistant.path_of(self.root).stat().st_mode & 0o77, 0)
        self.assertFalse(assistant.configure(self.root, {"url": "https://two.example/v1"})["hasKey"])
        for url in ("http://two.example", "ftp://two.example", "https://a:b@two.example"):
            with self.assertRaises(ValueError):
                assistant.configure(self.root, {"url": url})

    def test_reasoning_is_never_shown_as_the_answer(self):
        for raw in (
            "<think>先算一下</think>\n住房最多。",
            "<thinking_mode>\nhousing\n</thinking_mode>\n\n住房最多。",
            "先算一下</think>住房最多。",
            "住房最多。",
        ):
            self.assertEqual(assistant.spoken(raw), "住房最多。")
        with self.assertRaises(ValueError):
            assistant.spoken("<think>还没想完")

    def test_the_assistant_sees_what_was_ticked_and_only_proposes(self):
        rows(self.root, "accounts", {"name": "存折甲", "group": "活钱", "amount": 77})
        rows(self.root, "meds", {"name": "钙片乙", "kind": "保健品"})
        heard = []

        class Model(BaseHTTPRequestHandler):
            def do_POST(self):
                heard.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
                edit = [
                    {"table": "flows", "row": {"day": "2025-03-04", "kind": "出账", "amount": 9}},
                    {"table": "meds", "row": {"name": "没有勾选的表", "kind": "保健品"}},
                ]
                thought = '<think>\n```board\n[{"table": "flows", "drop": "x"}]\n```\n</think>\n'
                text = thought + "**记好了**格式。\n```board\n" + json.dumps(edit) + "\n```"
                reply = json.dumps({"choices": [{"message": {"content": text}}]}).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(reply)))
                self.end_headers()
                self.wfile.write(reply)

            def log_message(self, *args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Model)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        assistant.configure(
            self.root,
            {"way": "openai", "url": f"http://127.0.0.1:{server.server_port}", "model": "m", "share": ["money"]},
        )
        answer = assistant.ask(self.root, {"question": "记一笔 9 元"})
        sent = json.dumps(heard, ensure_ascii=False)
        self.assertIn("存折甲", sent)
        self.assertNotIn("钙片乙", sent)
        self.assertEqual((len(answer["edits"]), answer["wrong"]), (1, 1))
        self.assertEqual(answer["answer"], "记好了格式。")
        self.assertEqual(life.load(self.root, "money")[0]["flows"], [])
        life.change(self.root, [answer["edits"][0]["edit"]])
        self.assertEqual(len(life.load(self.root, "money")[0]["flows"]), 1)


class BoardDoorTest(unittest.TestCase):
    def test_only_the_launching_window_reads_and_writes_the_boards(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve() / "Test 资料库"
            create(root, demo=True)
            env = {**os.environ, "BRAIN_VAULT": str(root), "PYTHONUTF8": "1", "_BRAIN_DEMO": ""}
            cli = [sys.executable, str(HERE / "brain_cli.py")]
            subprocess.run([*cli, "sync"], env=env, check=True, capture_output=True)
            shown = subprocess.run([*cli, "life", "show"], env=env, check=True, capture_output=True, encoding="utf-8")
            self.assertGreater(json.loads(shown.stdout)["money"]["net"], 0)
            library = Library(root / "tmp/mempalace-export")
            for read_only in (False, True):
                server = local_server.LocalServer(library, 0, read_only=read_only, inbox=mock.Mock())
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()

                def call(method, path, body=None, inbox=True):
                    link = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=20)
                    headers = {"X-Library-Key": server.token, "Origin": server.url.rstrip("/")}
                    if inbox:
                        headers["X-Inbox-Key"] = server.inbox_key
                    if body is not None:
                        headers["Content-Type"] = "application/json"
                    link.request(method, path, None if body is None else json.dumps(body), headers)
                    reply = link.getresponse()
                    data = reply.read()
                    link.close()
                    return reply.status, data

                try:
                    self.assertNotEqual(call("GET", "/api/life", inbox=False)[0], 200)
                    status, data = call("GET", "/api/life")
                    self.assertEqual(status, 200)
                    self.assertIn("钱攒够了", data.decode())
                    edit = {"edits": [{"table": "accounts", "row": {"name": "新", "group": "活钱", "amount": 1}}]}
                    self.assertEqual(call("POST", "/api/life/change", edit)[0] == 200, not read_only)
                    self.assertNotEqual(call("POST", "/api/life/change", edit, inbox=False)[0], 200)
                    self.assertEqual(call("GET", "/api/life/sheet?kind=blank")[1][:2], b"PK")
                finally:
                    server.shutdown()
                    server.server_close()
                    thread.join()


if __name__ == "__main__":
    unittest.main()
