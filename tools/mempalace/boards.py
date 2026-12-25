"""HTTP side of the money and health boards. Only the launching window can reach it."""

from __future__ import annotations

import secrets
import tempfile
import threading
from pathlib import Path
from urllib.parse import unquote

import assistant
import life
import mapping
import sheets

MAX_UPLOAD = 4 * 1024 * 1024 * 1024
MAX_JSON = 256 * 1024
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


class Boards:
    def __init__(self, root, library, desk):
        self.root, self.library, self.desk = Path(root), library, desk
        self.waiting = None  # One import at a time, kept in memory until the user says yes.
        self.puzzle = None  # A file in an unknown format, waiting for its columns to be named.
        self.lock = threading.Lock()

    def get(self, name, params):
        if name == "" and not params:
            return {**life.snapshot(self.root), "assistant": assistant.public(self.root)}
        if name == "find" and params.keys() == {"q"}:
            return assistant.find(self.root, params["q"], self.library)
        if name == "prompt" and params.keys() == {"book"}:
            return {"prompt": assistant.sort_prompt(params["book"])}
        raise KeyError()

    def sheet(self, kind):
        if kind not in ("blank", *life.BOOKS):
            raise KeyError()
        if kind == "blank":
            return sheets.write_xlsx({}, [t for t in life.TABLES if t != "worth"])
        return sheets.write_xlsx(life.load(self.root, kind)[0], life.BOOKS[kind])

    def post(self, name, data):
        if not isinstance(data, dict):
            raise ValueError("需要 JSON 对象。")
        if name == "change":
            life.change(self.root, data.get("edits"))
            return self.get("", {})
        if name == "settings":
            return assistant.configure(self.root, data)
        if name == "ask":
            return assistant.ask(self.root, data, self.library, self.desk)
        if name == "sort":
            return self.hold(*assistant.sort(self.root, data.get("book"), data.get("text")))
        if name == "sorted":
            return self.hold(*assistant.sorted_rows(data.get("book"), data.get("text")))
        if name in ("map", "mapped"):
            return self.map(data, by_ai=name == "map")
        if name == "keep":
            return self.keep(data)
        raise KeyError()

    def upload(self, stream, length, name, book):
        if book not in life.BOOKS:
            raise ValueError("请选择要导入到哪里。")
        if not 0 < length <= MAX_UPLOAD:
            raise ValueError("文件是空的或太大。")
        with tempfile.TemporaryDirectory(prefix="second-brain-") as folder:
            path = Path(folder) / "upload"
            with path.open("wb") as out:
                while length:
                    chunk = stream.read(min(length, 1024 * 1024))
                    if not chunk:
                        raise ValueError("文件没有传完，请再试一次。")
                    out.write(chunk)
                    length -= len(chunk)
            name = unquote(name)[-200:]
            try:
                return self.hold(*sheets.read(path, name))
            except sheets.Unknown:
                sets = mapping.load(path, name)
        key = secrets.token_urlsafe(12)
        with self.lock:
            self.puzzle = (key, sets, book)
        return {
            "id": key,
            "unknown": [[title, len(rows)] for title, rows in sets],
            "prompt": mapping.question(sets, book),
        }

    def map(self, data, by_ai):
        """The AI sees column names and a few samples. The whole file is worked out here."""
        with self.lock:
            puzzle = self.puzzle
        if not puzzle or data.get("id") != puzzle[0]:
            raise ValueError("这次导入已经过期，请重新选一次文件。")
        _, sets, book = puzzle
        text = data.get("text")
        if by_ai:
            text = assistant.speak(self.root, mapping.question(sets, book), [{"role": "user", "content": "请写出规则。"}])
        return self.hold(*mapping.apply(text, sets, book))

    def hold(self, found, skipped):
        key = secrets.token_urlsafe(12)
        with self.lock:
            self.waiting = (key, found)
        return {
            "id": key,
            "skipped": skipped,
            "counts": {name: len(rows) for name, rows in found.items()},
            "rows": {name: rows[:200] for name, rows in found.items()},
            "span": {
                name: [min(r["day"] for r in rows), max(r["day"] for r in rows)]
                for name, rows in found.items()
                if rows and all("day" in r for r in rows)
            },
        }

    def keep(self, data):
        with self.lock:
            if not self.waiting or data.get("id") != self.waiting[0]:
                raise ValueError("这次导入已经过期，请重新选一次文件。")
            found = self.waiting[1]
            leave = data.get("leave", [])
            if not isinstance(leave, list) or not all(isinstance(x, str) for x in leave):
                raise ValueError("请检查要留下的内容。")
            chosen = {n: [r for r in rows if r["id"] not in leave] for n, rows in found.items()}
            added = life.merge(self.root, chosen)
            self.waiting = self.puzzle = None
        return {"added": added, **self.get("", {})}
