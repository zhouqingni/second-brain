"""The progress tree a project keeps in its own front matter, and one view of what is in hand."""

from __future__ import annotations

import json
import re

import catalog

STATES = ("done", "here", "todo", "unknown", "dropped")
LIMIT = 200


def tidy(value):
    """Return usable steps and a list of problems. A bad entry never hides the others."""
    steps, problems = [], []
    if not value:
        return steps, problems
    if not isinstance(value, list):
        return steps, ["steps 应是一个列表"]
    if len(value) > LIMIT:
        problems.append(f"steps 最多 {LIMIT} 步")
    seen = set()
    for n, raw in enumerate(value[:LIMIT], 1):
        item = {"title": raw} if isinstance(raw, str) else raw
        title = item.get("title") if isinstance(item, dict) else None
        if not isinstance(title, str) or not title.strip():
            problems.append(f"第 {n} 步缺少 title")
            continue
        state = item.get("state", "done")
        if state not in STATES:
            problems.append(f"第 {n} 步的 state 只能是 {'、'.join(STATES)}")
            state = "unknown"
        if state == "here" and any(s["state"] == "here" for s in steps):
            problems.append(f"第 {n} 步重复标了 here，只留一处")
            state = "done"
        day = str(item.get("day") or "")
        try:
            day = day and catalog.valid_date(day)
        except ValueError:
            problems.append(f"第 {n} 步的日期写成 YYYY-MM-DD")
            day = ""
        key = str(item.get("id") or f"s{n}")
        if key in seen or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", key):
            problems.append(f"第 {n} 步的 id 重复或含有特殊字符")
            key = f"step-{n}"
        after = item.get("after")
        if after is None:
            after = [steps[-1]["id"]] if steps else []
        after = [str(a) for a in (after if isinstance(after, list) else [after])]
        # Only earlier steps may be named, so a tree can never loop.
        if any(a not in seen for a in after):
            problems.append(f"第 {n} 步的 after 要写在它前面的某一步")
            after = [a for a in after if a in seen]
        seen.add(key)
        steps.append(
            {
                "id": key,
                "day": day,
                "state": state,
                "title": title.strip()[:120],
                "note": str(item.get("note") or "").strip()[:300],
                "after": after,
            }
        )
    return steps, problems


def guess(text, projects):
    """The project whose title or longest keyword is in the text. A tie names nobody."""

    def plain(value):
        return re.sub(r"\s+", "", str(value)).lower()

    line, best, size = plain(text), "", 0
    for item in projects:
        if item.get("status") in ("archived", "superseded"):
            continue
        for word in map(plain, [item["title"], *item["keywords"]]):
            if len(word) < 2 or word not in line or len(word) < size:
                continue
            if len(word) > size:
                best, size = item["project"], len(word)
            elif best != item["project"]:
                best = ""
    return best


def command(root, library, args):
    """Print where each project stands, with the open tasks the user wrote about it."""
    from desk import Desk

    if len(args) > 1 or (args and args[0].startswith("-")):
        raise ValueError("用法：board [项目编号]")
    projects = library.home()["projects"]
    if args and args[0] not in {p["project"] for p in projects}:
        raise ValueError("没有这个项目编号，运行 board 查看全部。")
    jobs = [
        {
            "who": n["who"],
            "text": n["text"],
            "mark": n["mark"],
            "project": n["project"],
            "log": [{k: r[k] for k in ("day", "step")} for r in n["log"][:5]],
        }
        for n in Desk(library, root, read_only=True).snapshot()["notes"]
        if n["kind"] == "待办" and not n["done"]
    ]
    wanted = [p for p in projects if not args or p["project"] == args[0]]
    print(
        json.dumps(
            {
                "projects": [
                    {
                        "project": p["project"],
                        "title": p["title"],
                        "page": p["vault_path"],
                        "here": next((s for s in p["steps"] if s["state"] == "here"), None),
                        "next_step": p["next_step"],
                        "steps": len(p["steps"]),
                        "keywords": p["keywords"],
                    }
                    for p in wanted
                ],
                "tasks": [j for j in jobs if not args or j["project"] == args[0]],
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0
