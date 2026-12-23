"""Work in hand: ticks are per day, wording stays in Markdown, and a removal can be undone."""

from __future__ import annotations

import datetime as dt
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import uuid
from contextlib import closing
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import progress
from desk import Desk
from reader import Library
from starter import create


class BoardTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "Test 资料库"
        create(self.root, demo=True)
        env = {**os.environ, "BRAIN_VAULT": str(self.root), "PYTHONUTF8": "1"}
        subprocess.run(
            [sys.executable, str(HERE / "brain_cli.py"), "sync"], env=env, check=True, capture_output=True
        )
        self.library = Library(self.root / "tmp/mempalace-export")
        self.desk = Desk(self.library, self.root)
        self.today = dt.date.today()

    def add(self, text, **data):
        uid = uuid.uuid4().hex
        self.desk.update("capture", {"id": uid, "kind": "待办", "text": text, **data})
        return uid

    def get(self, uid):
        return next((n for n in self.desk.snapshot()["notes"] if n["id"] == uid), None)

    def test_a_tick_is_one_day_of_work_and_not_the_end(self):
        uid = self.add("剪三段录音", who="录音铺")
        before = (self.today - dt.timedelta(days=2)).isoformat()
        self.desk.update("work", {"id": uid, "day": before, "step": "剪完一段"})
        self.desk.update("work", {"id": uid, "worked": True})
        item = self.get(uid)
        self.assertFalse(item["done"])
        self.assertEqual(item["who"], "录音铺")
        self.assertEqual(
            [(r["day"], r["worked"], r["step"]) for r in item["log"]],
            [(self.today.isoformat(), True, ""), (before, True, "剪完一段")],
        )
        self.desk.update("work", {"id": uid, "worked": False})
        self.assertEqual(len(self.get(uid)["log"]), 1)
        tomorrow = (self.today + dt.timedelta(days=1)).isoformat()
        with self.assertRaises(ValueError):
            self.desk.update("work", {"id": uid, "day": tomorrow, "worked": True})
        self.desk.update("done", {"id": uid, "done": True})
        self.assertEqual(self.get(uid)["finished"], self.today.isoformat())
        self.desk.update("done", {"id": uid, "done": False})
        self.assertIsNone(self.get(uid)["finished"])

    def test_words_choose_a_project_until_the_user_does(self):
        uid = self.add("印空白地图")
        self.assertEqual(self.get(uid)["project"], "field-notes")
        self.desk.update("task", {"id": uid, "project": "rainy-day", "mark": "waiting"})
        self.assertEqual(self.get(uid)["project"], "rainy-day")
        self.assertEqual(self.get(uid)["mark"], "waiting")
        self.desk.update("task", {"id": uid, "project": ""})
        self.assertEqual(self.get(uid)["project"], "")
        for bad in ({"project": "nowhere"}, {"mark": "P"}):
            with self.assertRaises(ValueError):
                self.desk.update("task", {"id": uid, **bad})
        # Both projects have a word of the same length here, so it stays with neither.
        self.assertEqual(self.get(self.add("地图和录音"))["project"], "")

    def test_removing_can_be_undone(self):
        uid = self.add("擦望远镜")
        self.desk.update("work", {"id": uid, "step": "擦好一台"})
        self.desk.update("remove", {"id": uid, "removed": True})
        self.assertIsNone(self.get(uid))
        self.assertEqual(self.desk.snapshot()["unavailable"], 0)
        self.desk.update("remove", {"id": uid, "removed": False})
        self.assertEqual(self.get(uid)["log"][0]["step"], "擦好一台")
        with self.assertRaises(ValueError):
            self.desk.update("remove", {"id": uid, "removed": False})

    def test_only_to_dos_carry_progress_and_read_only_refuses(self):
        uid = uuid.uuid4().hex
        self.desk.update("capture", {"id": uid, "kind": "想法", "text": "一个想法"})
        with self.assertRaises(ValueError):
            self.desk.update("work", {"id": uid, "worked": True})
        job = self.add("看一眼")
        with self.assertRaises(ValueError):
            Desk(self.library, self.root, read_only=True).update("work", {"id": job, "worked": True})

    def test_a_desk_from_before_opens_and_upgrades(self):
        uid = self.add("旧的待办")
        path = self.root / ".second-brain" / "desk-local.sqlite3"
        with closing(sqlite3.connect(path)) as db:
            db.executescript("DROP TABLE tasks; DROP TABLE work; PRAGMA user_version=1;")
        self.assertEqual(self.get(uid)["log"], [])
        self.desk.update("work", {"id": uid, "step": "接着做"})
        self.assertEqual(self.get(uid)["log"][0]["step"], "接着做")

    def test_steps_are_tidied_and_problems_are_named(self):
        steps, problems = progress.tidy(
            [
                "想一想",
                {"id": "try", "day": "2025-04-14", "title": "试走"},
                {"id": "try", "state": "here", "title": "重名"},
                {"title": "两处", "state": "here"},
                {"title": "绕回去", "after": "later"},
                {"title": "怪状态", "state": "maybe", "day": "昨天"},
                {"note": "没有标题"},
            ]
        )
        self.assertEqual(len(steps), 6)
        self.assertEqual(steps[1]["after"], [steps[0]["id"]])
        self.assertEqual(sum(s["state"] == "here" for s in steps), 1)
        self.assertEqual(len({s["id"] for s in steps}), 6)
        self.assertEqual(steps[4]["after"], [])
        self.assertEqual(steps[5]["state"], "unknown")
        self.assertEqual(len(problems), 6)
        self.assertEqual(progress.tidy(None), ([], []))
        self.assertEqual(progress.tidy("x")[0], [])

    def test_the_library_serves_steps(self):
        item = next(p for p in self.library.home()["projects"] if p["project"] == "field-notes")
        self.assertEqual([s["id"] for s in item["steps"] if s["state"] == "here"], ["cut"])
        self.assertEqual(item["steps"][4]["after"], ["five", "draw"])
        self.assertIn("地图", item["keywords"])


if __name__ == "__main__":
    unittest.main()
