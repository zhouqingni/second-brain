"""The town is one JSON file in the vault. Buildings are plans made of plain values, never code."""

from __future__ import annotations

import hashlib
import json
import re
import threading
from pathlib import Path

from desk import EditConflict, install_file, safe_child

FILE = "town.json"
LIMIT = 512 * 1024
PLANS = Path(__file__).resolve().parent / "web" / "town-plans.json"
MODELS = PLANS.with_name("models.json")
SCENES = ("hub", "fountain")
WORLD = (1440, 900)
VIEWS = ("home", "inbox", "review", "library", "notes", "timeline", "life")
COLOR = re.compile(r"#[0-9a-fA-F]{6}")
SLUG = re.compile(r"[a-z0-9][a-z0-9-]{0,47}")
CONFLICT = "小镇刚被别处改过，未覆盖。请刷新后再试。"
EXTRAS = (
    "chimney flag antenna cross clock awning lamp tree bush boxes bench bike letterbox books papers "
    "reeds car"
).split()
ROOFS = ("none", "flat", "gable", "slope", "hip", "dome", "saw", "tent")
TEXTURES = ("none", "siding", "panel", "brick", "glass")
# name -> (allowed keys, required keys)
PARTS = {
    "rect": "x y w h color",
    "light": "x y w h color",
    "flat": "x y w h color",
    "bush": "x y w color",
    "slope": "x y w h color inset?",
    "wall": "x y w h color texture?",
    "gable": "x y w h color roof?",
    "window": "x y w h color? frame? panes?",
    "door": "x y w h color? kind?",
    "line": "x y x2 y2 color",
    "poly": "points color",
    "text": "x y text color size?",
    "bitmap": "x y rows colors scale? lit?",
}
_lock = threading.Lock()


def fail(where, reason):
    raise ValueError(f"小镇数据有误 · {where}：{reason}")


def number(value, where, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
        fail(where, f"需要 {low} 到 {high} 之间的数字")
    return value


def words(value, where, limit, *, empty=False):
    if not isinstance(value, str) or len(value) > limit or not (empty or value.strip()):
        fail(where, f"需要不超过 {limit} 字的文字")
    if any(ord(ch) < 32 or 0x7F <= ord(ch) < 0xA0 for ch in value):
        fail(where, "请去掉换行和控制字符")
    return value.strip()


def color(value, where):
    if not isinstance(value, str) or not COLOR.fullmatch(value):
        fail(where, "颜色写成 #rrggbb")
    return value


def choice(value, where, options):
    if value not in options:
        fail(where, "可选 " + "、".join(options))
    return value


def keys(value, where, allowed):
    if not isinstance(value, dict):
        fail(where, "需要 JSON 对象")
    extra = set(value) - set(allowed)
    if extra:
        fail(where, "不认识 " + "、".join(sorted(map(str, extra))))
    return value


def templates():
    return json.loads(PLANS.read_text(encoding="utf-8"))


def models():
    """The AI models that can stand at the hub, drawn as small bitmaps."""
    return json.loads(MODELS.read_text(encoding="utf-8"))


def check_models(value, where):
    if not isinstance(value, list) or len(value) > 8:
        fail(where, "最多选 8 个模型")
    for item in value:
        choice(item, where, tuple(models()))
    if len(set(value)) != len(value):
        fail(where, "同一个模型只写一次")


def check_part(part, where):
    if not isinstance(part, dict) or part.get("type") not in PARTS:
        fail(where, "type 可选 " + "、".join(PARTS))
    spec = PARTS[part["type"]].split()
    names = {name.rstrip("?") for name in spec}
    keys(part, where, names | {"type"})
    for name in spec:
        if not name.endswith("?") and name not in part:
            fail(where, "缺少 " + name)
    for name, value in part.items():
        at = where + "." + name
        if name in ("x", "y", "x2", "y2", "inset"):
            number(value, at, -120, 400)
        elif name in ("w", "h"):
            number(value, at, 1, 320)
        elif name in ("color", "frame", "roof"):
            color(value, at)
        elif name == "texture":
            choice(value, at, TEXTURES)
        elif name == "kind":
            choice(value, at, ("wood", "glass", "shutter", "arch"))
        elif name == "panes":
            number(value, at, 1, 40)
        elif name in ("scale", "size"):
            number(value, at, 1, 24)
        elif name == "lit" and not isinstance(value, bool):
            fail(at, "需要 true 或 false")
        elif name == "text":
            words(value, at, 16)
        elif name == "points":
            if not isinstance(value, list) or not 3 <= len(value) <= 24:
                fail(at, "需要 3 到 24 个点")
            for point in value:
                if not isinstance(point, list) or len(point) != 2:
                    fail(at, "每个点写成 [x, y]")
                for n in point:
                    number(n, at, -120, 400)
        elif name == "rows":
            if not isinstance(value, list) or not 1 <= len(value) <= 64:
                fail(at, "需要 1 到 64 行")
            for row in value:
                if not isinstance(row, str) or len(row) > 96:
                    fail(at, "每行不超过 96 格")
        elif name == "colors":
            if not isinstance(value, dict) or not 1 <= len(value) <= 24:
                fail(at, "需要 1 到 24 种颜色")
            for key, tone in value.items():
                if len(key) != 1:
                    fail(at, "每种颜色用一个字符代表")
                color(tone, at)


def check_plan(plan, where, known):
    keys(
        plan,
        where,
        "template w h floors storey wall gable base base_texture texture roof windows door sign extras parts "
        "bare headroom scene models".split(),
    )
    if "template" in plan:
        choice(plan["template"], where + ".template", known)
    elif "w" not in plan and "scene" not in plan:
        fail(where, "请选样板 template，或至少写宽度 w")
    for name, low, high in (
        ("w", 40, 240),
        ("h", 16, 260),
        ("floors", 0, 12),
        ("storey", 16, 60),
        ("headroom", 0, 80),
    ):
        if name in plan:
            number(plan[name], where + "." + name, low, high)
    for name in ("wall", "gable", "base"):
        if name in plan:
            color(plan[name], where + "." + name)
    for name in ("texture", "base_texture"):
        if name in plan:
            choice(plan[name], where + "." + name, TEXTURES)
    if "scene" in plan:
        choice(plan["scene"], where + ".scene", SCENES)
    if "models" in plan:
        check_models(plan["models"], where + ".models")
    if "bare" in plan and not isinstance(plan["bare"], bool):
        fail(where + ".bare", "需要 true 或 false")
    for name, value in keys(plan.get("roof", {}), where + ".roof", ("type", "color", "h")).items():
        at = f"{where}.roof.{name}"
        if name == "type":
            choice(value, at, ROOFS)
        elif name == "color":
            color(value, at)
        else:
            number(value, at, 2, 120)
    windows = keys(plan.get("windows", {}), where + ".windows", ("shape", "n", "glass", "frame"))
    for name, value in windows.items():
        at = f"{where}.windows.{name}"
        if name == "shape":
            choice(value, at, ("none", "square", "tall", "wide", "arch", "band"))
        elif name == "n":
            number(value, at, 0, 20)
        else:
            color(value, at)
    door = keys(plan.get("door", {}), where + ".door", ("type", "n", "at", "color", "w", "h"))
    for name, value in door.items():
        at = f"{where}.door.{name}"
        if name == "type":
            choice(value, at, ("none", "wood", "glass", "shutter", "arch"))
        elif name == "color":
            color(value, at)
        else:
            number(value, at, *{"n": (1, 8), "at": (0, 1), "w": (8, 120), "h": (8, 60)}[name])
    sign = keys(plan.get("sign", {}), where + ".sign", ("text", "at", "bg", "fg"))
    for name, value in sign.items():
        at = f"{where}.sign.{name}"
        if name == "text":
            words(value, at, 12, empty=True)
        elif name == "at":
            choice(value, at, ("wall", "roof", "blade"))
        else:
            color(value, at)
    extras = plan.get("extras", [])
    if not isinstance(extras, list) or len(extras) > 6:
        fail(where + ".extras", "最多 6 样")
    for item in extras:
        choice(item, where + ".extras", EXTRAS)
    parts = plan.get("parts", [])
    if not isinstance(parts, list) or len(parts) > 160:
        fail(where + ".parts", "最多 160 个零件")
    for n, part in enumerate(parts):
        check_part(part, f"{where}.parts[{n}]")


def check_place(place, known, where="place"):
    keys(place, where, "id name note opens projects page look plan x y stored".split())
    if not isinstance(place.get("id"), str) or not SLUG.fullmatch(place["id"]):
        fail(where + ".id", "用小写字母、数字和连字符")
    where = place["id"]
    result = {"id": place["id"], "name": words(place.get("name"), where + ".name", 24)}
    for name, limit in (("note", 80), ("look", 120)):
        if place.get(name):
            result[name] = words(place[name], f"{where}.{name}", limit)
    if place.get("opens"):
        result["opens"] = choice(place["opens"], where + ".opens", VIEWS)
    if place.get("page"):
        page = words(place["page"], where + ".page", 300)
        if not re.fullmatch(r"wiki/[^\\]+\.md", page) or ".." in page:
            fail(where + ".page", "写成 wiki/ 开头的笔记路径")
        result["page"] = page
    projects = place.get("projects", [])
    if not isinstance(projects, list) or len(projects) > 60:
        fail(where + ".projects", "最多 60 个项目")
    for item in projects:
        if not isinstance(item, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,79}", item):
            fail(where + ".projects", "写项目编号")
    if projects:
        result["projects"] = list(dict.fromkeys(projects))
    plan = place.get("plan", {"template": "home"})
    check_plan(plan, where + ".plan", known)
    result["plan"] = plan
    if (place.get("x") is None) != (place.get("y") is None):
        fail(where, "x 和 y 要一起写")
    if place.get("x") is not None:
        result["x"] = round(number(place["x"], where + ".x", 0, WORLD[0]))
        result["y"] = round(number(place["y"], where + ".y", 0, WORLD[1]))
    if not isinstance(place.get("stored", False), bool):
        fail(where + ".stored", "需要 true 或 false")
    if place.get("stored"):
        result["stored"] = True
    return result


def check(town):
    keys(town, "town", ("version", "name", "seed", "places"))
    if town.get("version") != 1:
        fail("version", "目前只有 1")
    places = town.get("places")
    if not isinstance(places, list) or len(places) > 80:
        fail("places", "最多 80 栋楼")
    known = templates()
    result, seen, homes = [], set(), {}
    for n, item in enumerate(places):
        place = check_place(item, known, f"places[{n}]")
        if place["id"] in seen:
            fail(place["id"], "编号重复")
        seen.add(place["id"])
        for project in place.get("projects", []):
            if project in homes:
                fail(place["id"], f"项目 {project} 已经在 {homes[project]}")
            homes[project] = place["id"]
        result.append(place)
    return {
        "version": 1,
        "name": words(town.get("name", "小镇"), "name", 16),
        "seed": int(number(town.get("seed", 7), "seed", 0, 9999)),
        "places": result,
    }


# The public buildings open the desk's own pages. They can be moved or stored like any other.
PUBLIC = [
    ("square", "中台", "home", "hub", 760, 470),
    ("post-office", "邮局", "inbox", "post", 600, 400),
    ("newsstand", "报亭", "review", "kiosk", 912, 424),
    ("library", "图书馆", "library", "library", 780, 270),
    ("notice-board", "公告板", "notes", "board", 640, 568),
    ("station", "车站", "timeline", "station", 936, 612),
    ("fountain", "喷水池", "", "fountain", 760, 528),
    ("ledger-house", "看板楼", "life", "clocktower", 460, 540),
]


def starter(name="小镇", places=()):
    public = [
        {"id": i, "name": n, "opens": o or None, "plan": {"template": t}, "x": x, "y": y}
        for i, n, o, t, x, y in PUBLIC
    ]
    return check({"version": 1, "name": name, "seed": 7, "places": [*public, *places]})


def path_of(root):
    return safe_child(Path(root), FILE)


def load(root):
    """Return the town, its revision and the exact bytes used for a compare-and-swap save."""
    path = path_of(root)
    if not path.exists():
        return starter(), "", None
    if not path.is_file() or path.stat().st_size > LIMIT:
        raise ValueError("town.json 过大或不是普通文件，未读取。")
    raw = path.read_bytes()
    return with_new_doors(check(json.loads(raw.decode("utf-8-sig")))), hashlib.sha256(raw).hexdigest(), raw


def with_new_doors(town):
    """A town drawn before the boards existed gets their building in the store room, off the map."""
    if len(town["places"]) < 80 and not any(p.get("opens") == "life" for p in town["places"]):
        key, name, opens, plan, x, y = PUBLIC[-1]
        if key not in {p["id"] for p in town["places"]}:
            spot = {"id": key, "name": name, "opens": opens, "plan": {"template": plan}, "x": x, "y": y}
            town["places"].append({**spot, "stored": True})
    return town


def save(root, town, raw):
    town = check(town)
    lines = ",\n".join(
        "    " + json.dumps(place, ensure_ascii=False, separators=(", ", ": "))
        for place in town["places"]
    )
    head = json.dumps({k: town[k] for k in ("version", "name", "seed")}, ensure_ascii=False)[:-1]
    payload = f'{head}, "places": [\n{lines}\n]}}\n'.encode()
    if len(payload) > LIMIT:
        raise ValueError("小镇数据过大，请减少零件或点阵。")
    if payload != raw:
        try:
            install_file(path_of(root), payload, expected=raw)
        except EditConflict:
            raise EditConflict(CONFLICT) from None
        except ValueError:
            raise EditConflict(CONFLICT) from None
    return town, hashlib.sha256(payload).hexdigest()


def snapshot(root):
    town, revision, _ = load(root)
    return {"town": town, "revision": revision, "templates": templates(), "models": models()}


def house(town, project, place_id):
    """A project lives in one building at a time."""
    for place in town["places"]:
        left = [p for p in place.get("projects", []) if p != project]
        if place["id"] == place_id:
            left.append(project)
        if left:
            place["projects"] = left
        else:
            place.pop("projects", None)


def update(root, data):
    if not isinstance(data, dict):
        raise ValueError("需要 JSON 对象。")
    with _lock:
        town, revision, raw = load(root)
        if data.get("revision") != revision:
            raise EditConflict(CONFLICT)
        places = {p["id"]: p for p in town["places"]}
        op = data.get("op")

        def target():
            if data.get("id") not in places:
                raise ValueError("镇上没有这栋楼。")
            return places[data["id"]]

        if op == "settle":
            spots = data.get("spots")
            if not isinstance(spots, dict) or not spots or set(spots) - set(places):
                raise ValueError("请检查楼的位置。")
            for key, spot in spots.items():
                if not isinstance(spot, list) or len(spot) != 2:
                    raise ValueError("请检查楼的位置。")
                places[key].update(x=spot[0], y=spot[1])
                places[key].pop("stored", None)
        elif op == "store":
            target()["stored"] = True
        elif op == "save":
            place = check_place(data.get("place"), templates())
            for project in place.get("projects", []):
                house(town, project, place["id"])
            if place["id"] in places:
                town["places"][town["places"].index(places[place["id"]])] = place
            else:
                town["places"].append(place)
        elif op == "house":
            project = data.get("project")
            if not isinstance(project, str):
                raise ValueError("请选择项目。")
            house(town, project, target()["id"])
        elif op == "drop":
            if not target().get("stored"):
                raise ValueError("先把楼收进仓库，再决定要不要拆。")
            town["places"].remove(places[data["id"]])
        elif op == "rename":
            town["name"] = data.get("name")
        else:
            raise ValueError("没有这个小镇操作。")
        town, revision = save(root, town, raw)
        return {"town": town, "revision": revision}


USAGE = """小镇的楼写在个人库的 town.json，图纸是数据，不是代码。

  town show                 列出镇上的楼、各楼的项目，以及还没安家的项目
  town plans [样板名]       列出样板楼，或打印一份样板图纸
  town check [文件.json]    检查镇子，或检查一份图纸文件（不写入）
  town put <文件.json>      加入或更新一栋楼，也可以是一组楼。没写位置会自动找空地
  town house <项目> <楼>    让项目搬进某栋楼
  town store <楼>           把楼收进仓库，项目和数据都保留
  town models [编号 …]      列出能站在中台的 AI 模型，或选定用哪几个（最多 8 个）
"""


def command(root, library, args):
    name, rest = (args[0], args[1:]) if args else ("help", [])

    def dump(value):
        print(json.dumps(value, ensure_ascii=False, indent=2))
        return 0

    def read(path):
        source = Path(path).expanduser()
        if source.stat().st_size > LIMIT:
            raise ValueError("文件过大。")
        value = json.loads(source.read_text(encoding="utf-8-sig"))
        known = templates()
        items = value if isinstance(value, list) else [value]
        return [check_place(item, known, f"[{n}]") for n, item in enumerate(items)]

    if name == "plans" and len(rest) < 2:
        known = templates()
        if rest:
            if rest[0] not in known:
                raise ValueError("没有这个样板，运行 town plans 查看。")
            return dump(known[rest[0]])
        return dump(
            {
                "templates": {k: v["name"] for k, v in known.items()},
                "roof": ROOFS,
                "texture": TEXTURES,
                "extras": EXTRAS,
                "parts": PARTS,
            }
        )
    if name == "check" and len(rest) < 2:
        if rest:
            return dump({"ok": True, "places": [p["id"] for p in read(rest[0])]})
        town, _, raw = load(root)
        return dump({"ok": True, "saved": raw is not None, "places": len(town["places"])})
    if name == "show" and not rest:
        town, _, _ = load(root)
        projects = {p["project"]: p["title"] for p in library.home()["projects"]}
        housed = {p for place in town["places"] for p in place.get("projects", [])}
        return dump(
            {
                "name": town["name"],
                "places": [
                    {k: p[k] for k in ("id", "name", "note", "opens", "projects", "look", "stored") if k in p}
                    for p in town["places"]
                ],
                "unhoused": {k: v for k, v in projects.items() if k not in housed},
            }
        )
    if name == "put" and len(rest) == 1:
        done = []
        for place in read(rest[0]):
            town, revision, _ = load(root)
            old = next((p for p in town["places"] if p["id"] == place["id"]), {})
            for key in ("note", "opens", "projects", "page", "look", "x", "y", "stored"):
                if key in old and key not in place:
                    place[key] = old[key]
            update(root, {"op": "save", "revision": revision, "place": place})
            done.append(place["id"])
        return dump({"saved": done})
    if name == "house" and len(rest) == 2:
        if rest[0] not in {p["project"] for p in library.home()["projects"]}:
            raise ValueError("没有这个项目编号，运行 town show 查看。")
        _, revision, _ = load(root)
        update(root, {"op": "house", "revision": revision, "project": rest[0], "id": rest[1]})
        return dump({"saved": rest})
    if name == "store" and len(rest) == 1:
        _, revision, _ = load(root)
        update(root, {"op": "store", "revision": revision, "id": rest[0]})
        return dump({"stored": rest[0]})
    if name == "models":
        known = models()
        town, revision, _ = load(root)
        full = templates()
        hub = next(
            (p for p in town["places"] if (p["plan"].get("scene") or full.get(p["plan"].get("template"), {}).get("plan", {}).get("scene")) == "hub"),
            None,
        )
        if rest:
            check_models(rest, "models")
            if not hub:
                raise ValueError("镇上还没有中台，先在建造里放一座。")
            hub["plan"]["models"] = rest
            update(root, {"op": "save", "revision": revision, "place": hub})
        chosen = hub and hub["plan"].get("models", full["hub"]["plan"]["models"])
        return dump({"models": {k: v["name"] for k, v in known.items()}, "chosen": chosen or []})
    print(USAGE)
    return 0 if name in ("help", "-h", "--help") else 2
