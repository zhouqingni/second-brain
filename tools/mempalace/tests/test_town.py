"""The town is data: bad plans are refused, saves never overwrite a newer map."""

from __future__ import annotations

import http.client
import json
import sys
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import town
from desk import EditConflict
from local_server import LocalServer
from reader import Library
from starter import create


class TownTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "Test 资料库"
        create(self.root, demo=True)

    def do(self, op, **data):
        revision = town.snapshot(self.root)["revision"]
        return town.update(self.root, {"op": op, "revision": revision, **data})["town"]

    def test_templates_and_demo_are_valid(self):
        known = town.templates()
        for name, item in known.items():
            town.check_plan(item["plan"], name, known)
        places = town.load(self.root)[0]["places"]
        self.assertEqual({p["opens"] for p in places if p.get("opens")}, set(town.VIEWS))
        self.assertIn("rainy-day", [x for p in places for x in p.get("projects", [])])

    def test_bad_plans_are_refused(self):
        known = town.templates()
        good = {"id": "cafe", "name": "咖啡馆", "plan": {"template": "cafe"}}
        self.assertEqual(town.check_place(good, known), good)
        for change in (
            {"id": "../x"},
            {"name": " "},
            {"name": "两\n行"},
            {"script": "alert(1)"},
            {"page": "wiki/../secret.md"},
            {"x": 10},
            {"x": float("nan"), "y": 1},
            {"plan": {"template": "nowhere"}},
            {"plan": {"wall": "red", "w": 80}},
            {"plan": {"template": "cafe", "wall": "url(x)"}},
            {"plan": {"template": "cafe", "extras": ["rocket"]}},
            {"plan": {"template": "cafe", "parts": [{"type": "rect", "x": 0}]}},
            {"plan": {"template": "cafe", "parts": [{"type": "eval", "x": 0}]}},
            {"plan": {"scene": "castle"}},
            {"plan": {"template": "hub", "models": ["nobody"]}},
            {"plan": {"template": "hub", "models": ["claude", "claude"]}},
            {"plan": {"template": "hub", "models": "claude"}},
        ):
            with self.subTest(change), self.assertRaises(ValueError):
                town.check_place({**good, **change}, known)

    def test_move_store_drop_and_projects(self):
        place = {"id": "cafe", "name": "咖啡馆", "plan": {"template": "cafe"}}
        self.do("save", place={**place, "projects": ["rainy-day"]})
        homes = [p["id"] for p in town.load(self.root)[0]["places"] if "rainy-day" in p.get("projects", [])]
        self.assertEqual(homes, ["cafe"])
        self.do("settle", spots={"cafe": [400, 200]})
        with self.assertRaises(ValueError):
            self.do("drop", id="cafe")
        stored = next(p for p in self.do("store", id="cafe")["places"] if p["id"] == "cafe")
        self.assertEqual((stored["stored"], stored["projects"]), (True, ["rainy-day"]))
        self.assertNotIn("cafe", [p["id"] for p in self.do("drop", id="cafe")["places"]])

    def test_an_older_window_cannot_overwrite(self):
        old = town.snapshot(self.root)["revision"]
        self.do("rename", name="新镇")
        with self.assertRaises(EditConflict):
            town.update(self.root, {"op": "rename", "revision": old, "name": "旧镇"})
        self.assertEqual(town.load(self.root)[0]["name"], "新镇")
        (self.root / town.FILE).write_text("{", encoding="utf-8")
        with self.assertRaises(ValueError):
            town.snapshot(self.root)
        self.assertEqual((self.root / town.FILE).read_text(encoding="utf-8"), "{")

    def test_put_keeps_what_the_file_leaves_out(self):
        before = next(p for p in town.load(self.root)[0]["places"] if p["id"] == "newsstand")
        source = self.root / "tmp-plan.json"
        plan = {"id": "newsstand", "name": "早报亭", "plan": {"template": "shop"}}
        source.write_text(json.dumps(plan), encoding="utf-8")
        self.assertEqual(town.command(self.root, None, ["put", str(source)]), 0)
        after = next(p for p in town.load(self.root)[0]["places"] if p["id"] == "newsstand")
        self.assertEqual(after, {**before, **plan})

    def test_http(self):
        library = Library(self.root / "tmp/mempalace-export")
        for read_only in (False, True):
            with LocalServer(library, 0, read_only=read_only) as server:
                worker = threading.Thread(
                    target=server.serve_forever, kwargs={"poll_interval": 0.03}, daemon=True
                )
                worker.start()

                def ask(method, path, data=None, key=server.token):
                    with closing(
                        http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=4)
                    ) as conn:
                        conn.request(
                            method,
                            path,
                            body=json.dumps(data) if data else None,
                            headers={
                                "X-Library-Key": key,
                                "Content-Type": "application/json",
                                "Origin": f"http://127.0.0.1:{server.server_port}",
                            },
                        )
                        r = conn.getresponse()
                        return r.status, r.read().decode()

                try:
                    for asset in ("town.js", "land.js", "pixel.js", "town.css", "pixel.css"):
                        self.assertEqual(ask("GET", "/" + asset)[0], 200, asset)
                    status, body = ask("GET", "/api/town")
                    self.assertEqual(status, 200)
                    data = {"op": "store", "id": "station", "revision": json.loads(body)["revision"]}
                    self.assertEqual(ask("GET", "/api/town", key="no")[0], 403)
                    # Read-only windows refuse before reading a body, so none is sent.
                    sent = None if read_only else data
                    self.assertEqual(ask("POST", "/api/desk/town", sent)[0], 403 if read_only else 200)
                    if not read_only:
                        self.assertEqual(ask("POST", "/api/desk/town", data)[0], 409)
                finally:
                    server.shutdown()
                    worker.join()


if __name__ == "__main__":
    unittest.main()
