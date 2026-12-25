"""Small local workspace and a completely synthetic, date-relative walkthrough."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import yaml
import navigation

ZONE = timezone(timedelta(hours=8))


def block(name):
    return f"<!-- {name}:start -->\n\n<!-- {name}:end -->"


def write(root, path, text):
    dest = root / path
    dest.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with dest.open("x", encoding="utf-8") as file:
        file.write(text.strip() + "\n")


def town_file():
    """An invented town for the walkthrough."""
    import json

    from town import starter

    def place(key, name, note, plan, x, y, *projects):
        data = {"id": key, "name": name, "note": note, "plan": plan, "x": x, "y": y}
        return {**data, "look": "虚构示例", **({"projects": list(projects)} if projects else {})}

    places = [
        place(
            "south-library",
            "城南图书馆",
            "活动场地，南门有小厅",
            {
                "template": "library",
                "wall": "#d9a679",
                "texture": "brick",
                "roof": {"type": "flat", "color": "#6b4a40", "h": 8},
                "windows": {"shape": "tall", "n": 6},
                "sign": {"text": "城南图书馆", "bg": "#2f5f58", "fg": "#fffbe9"},
                "extras": ["flag", "bike"],
            },
            1080,
            344,
            "field-notes",
        ),
        place(
            "nature-club",
            "城南自然社",
            "一起办散步活动",
            {"template": "cottage", "sign": {"text": "自然社"}, "storey": 34},
            544,
            696,
            "rainy-day",
        ),
        place(
            "reed-bay",
            "芦苇湾观鸟屋",
            "步道的终点",
            {"template": "hut"},
            1104,
            776,
        ),
        place(
            "sound-shop",
            "石桥录音铺",
            "借录音机的地方",
            {
                "template": "shop",
                "wall": "#e8ddc4",
                "base": "#43609a",
                "sign": {"text": "录音铺", "bg": "#2c3338", "fg": "#ffe9b0"},
            },
            248,
            420,
        ),
        place("my-home", "我的家", "", {"template": "home"}, 240, 696),
    ]
    return json.dumps(starter("芦苇镇", places), ensure_ascii=False)


def create(root, demo=False):
    date = datetime.now(ZONE).date()
    day = date.isoformat()
    yesterday, before, earlier = ((date - timedelta(days=n)).isoformat() for n in (1, 3, 6))
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    for sub in (
        "wiki/diary",
        "wiki/topics",
        "wiki/concepts",
        "raw",
        "inbox/markdown",
        "inbox/web",
        "reports",
        "answers/codex",
        "answers/claude",
    ):
        (root / sub).mkdir(mode=0o700, parents=True, exist_ok=True)

    def note(path, title, body, **props):
        data = {"title": title, "updated": day, "status": "active", **props}
        front = yaml.safe_dump(data, allow_unicode=True, sort_keys=False).strip()
        write(root, "wiki/" + path + ".md", f"---\n{front}\n---\n\n# {title}\n\n{body}")

    note("log", "更新记录", f"## {day} 初始化\n\n资料库已创建。")
    note(
        "derived/second-brain-wake-up",
        "从这里开始",
        "从「随手记」写下一个问题，笔记保存在 inbox/markdown。\n\n"
        "在 wiki/topics 新建 Markdown 可以加入知识库。阅读项目时可收藏原文或加入待办。",
        sources=["wiki/log.md"],
    )
    note(
        "derived/second-brain-maintenance-dashboard",
        "整理资料",
        "在终端运行 ./brain check 检查索引。原始材料存放在 raw，整理后用来源页记录出处。",
        sources=["wiki/log.md"],
    )
    for folder, title, labels in [
        ("derived", "日报和回顾", ["brief-archive", "evidence"]),
        ("projects", "项目", ["projects"]),
        ("sources", "来源", ["source-archive"]),
        ("decisions", "决策", ["decisions"]),
    ]:
        note(folder + "/README", title, "\n\n".join(block(name) for name in labels))
    index = "## 阅读起点\n\n- [[derived/second-brain-wake-up|从这里开始]]\n\n"
    if demo:
        index += "## 在城里观察自然\n\n- [[topics/sound-map|如何画一张声音地图]]\n- [[decisions/short-route|为什么只保留三站]]\n\n"
        title = "河岸声音地图"
        write(
            root,
            "raw/walk.md",
            "试走记录（虚构）\n\n五站走完需要 80 分钟，三站约 45 分钟。图书馆门前有一片适合听鸟的树荫。",
        )
        evidence = "wiki/sources/walk.md"
        note(
            "sources/walk",
            "河岸步道试走记录",
            "从图书馆走到芦苇湾。三站试走用了 45 分钟，五站需要 80 分钟。",
            raw_path="raw/walk.md",
            sources=["raw/walk.md"],
            source_type="field",
        )
        note(
            "topics/sound-map",
            "如何画一张声音地图",
            "先闭眼听一分钟，再在纸上标出方向、距离和节奏。\n\n## 三种声音\n\n"
            "- 近处的脚步和翻书声\n- 风吹过芦苇的摩擦声\n- 远处桥上的车铃声\n\n对照[[sources/walk|试走记录]]，下一次可以在相同地点比较清晨和黄昏。",
            sources=[evidence],
            summary="从身边的声音开始记录一条步道。",
        )
        note(
            "concepts/field-notes",
            title,
            "从图书馆到芦苇湾，画一张可以听见的地图。\n\n"
            "## 路线\n\n图书馆、石桥、芦苇湾。先阅读[[topics/sound-map|声音记录方法]]，再核对[[decisions/short-route|路线选择]]。",
            entity_type="project",
            project="field-notes",
            summary="给初次观鸟的读者设计一次 45 分钟的声音散步。",
            questions=["石桥的车声会盖过鸟声吗？"],
            next_step="确认集合地点，再印 12 份空白地图。",
            keywords=["地图", "南门", "集合"],
            steps=[
                {"id": "who", "day": earlier, "title": "想清楚给谁走", "note": "第一次观鸟的读者，走不了太久。"},
                {"id": "draw", "day": earlier, "title": "学会画声音地图", "after": "who"},
                {"id": "five", "day": before, "title": "试走五站", "note": "走完要 80 分钟，太长。", "after": "who"},
                {
                    "id": "bridge",
                    "day": before,
                    "state": "dropped",
                    "title": "桥下多停一站",
                    "note": "车声太大，听不见鸟。",
                    "after": "five",
                },
                {"id": "three", "day": yesterday, "title": "试走三站", "note": "45 分钟，刚好。", "after": ["five", "draw"]},
                {"id": "cut", "day": day, "state": "here", "title": "定成三站：图书馆、石桥、芦苇湾", "after": "three"},
                {"id": "meet", "state": "todo", "title": "确认集合地点", "after": "cut"},
                {"id": "print", "state": "todo", "title": "印 12 份空白地图", "after": "meet"},
            ],
            sources=[evidence],
            milestones=[
                {
                    "day": yesterday,
                    "known": day,
                    "kind": "观察",
                    "evidence": evidence,
                    "summary": "试走三站用时 45 分钟。",
                }
            ],
        )
        note(
            "concepts/rainy-day",
            "雨天活动手册",
            "下雨时把散步改成室内活动，用录音猜地点。\n\n## 已经有的\n\n三段试走录音，来自[[sources/walk|试走记录]]。",
            entity_type="project",
            project="rainy-day",
            summary="下雨也能办的室内听声活动。",
            questions=["一段录音放多久合适？"],
            next_step="挑出三段录音，剪成各一分钟。",
            keywords=["录音", "雨天"],
            steps=[
                {"id": "idea", "day": before, "title": "想到雨天可以听录音猜地点"},
                {"id": "record", "day": yesterday, "state": "here", "title": "试走时录了三段声音"},
                {"id": "trim", "state": "todo", "title": "剪成各一分钟"},
                {"id": "long", "state": "unknown", "title": "一段放多久合适", "after": "record"},
            ],
            sources=[evidence],
        )
        note(
            "decisions/short-route",
            "为什么只保留三站",
            "五站试走超过了活动时长。保留三站，让每一站都有安静听一分钟的时间。",
            project="field-notes",
            summary="第一次活动用三站路线。",
            sources=[evidence],
            milestones=[
                {
                    "day": day,
                    "known": day,
                    "kind": "决定",
                    "evidence": evidence,
                    "summary": "将步道从五站减为三站。",
                }
            ],
        )
        for when, topic, paragraph in [
            (
                yesterday,
                "图书馆试走开放",
                "阅读推广小组走过河岸步道，建议观察桥下与桥上的声音差异。",
            ),
            (
                day,
                "声音地图工作坊开放报名",
                "图书馆准备了录音工具，读者可以对照同一条步道在清晨与黄昏的鸟鸣。",
            ),
        ]:
            note(
                "derived/daily-brief-" + when,
                "自然手记 · " + when,
                f"## 1. {topic}\n\n{paragraph}\n\n## 2. 一分钟练习\n\n在纸上画出你能听到的最远的声音。",
                date=when,
                sources=[evidence],
            )
        for key, text in {
            "mail": "## 图书馆来信\n\n### 优先处理\n\n- **确认活动室** 明天中午前回信确认使用南门小厅，保留十二个座位。",
            "groups": "## 要我处理的事\n\n- **确认集合点** 领队建议改到图书馆南门，雨天也能等候。\n\n## 重点群 · 城南自然社\n\n志愿者可以带一台备用录音机。",
            "canvas": "声音设计工作坊下周开放，未来三天暂无需要提交的作业。",
            "official": "## 本周推荐\n\n- **怎样听出远近** 画三个同心圆，记录身边、街角和远处的声音。",
            "week": "本周完成河岸试走。三站路线比五站节省约三十五分钟，下一步确认集合点。",
        }.items():
            write(root, f"reports/{day}/{key}.md", text)
        write(
            root,
            f"reports/{yesterday}/mail.md",
            "## 图书馆来信\n\n第一轮试走已结束，等待活动室安排。",
        )
        write(
            root,
            "answers/claude/路线怎么缩短.md",
            "保留图书馆、石桥和芦苇湾三站，每站留一分钟听环境声。",
        )
        write(
            root,
            "answers/codex/怎样做纸质地图.md",
            "先画出三个观察点，再给每一站留一块空白，让读者标注声音。",
        )
        write(root, "town.json", town_file())
        demo_life(root, date)
    note("index", "第二大脑", index + "## 日报\n\n" + block("latest-brief"))
    navigation.update(root, quiet=True)


def demo_life(root, date):
    """An invented person's year of money and health, the same on every run of the same day."""
    import random

    import life

    dice = random.Random(20250401)
    months = [date.replace(day=1)]
    while len(months) < 12:
        months.append((months[-1] - timedelta(days=1)).replace(day=1))
    months.reverse()

    def rows(table, *items):
        keys = [f["key"] for f in life.TABLES[table]["fields"]]
        return {table: [life.clean(table, dict(zip(keys, item))) for item in items]}

    def ago(days):
        return (date - timedelta(days=days)).isoformat()

    flows = []
    habits = [
        ("餐饮", 24, 14, 62, ("午饭", "买菜", "咖啡", "和朋友吃饭")),
        ("交通", 9, 3, 28, ("地铁", "公交", "打车")),
        ("购物", 3, 39, 320, ("日用品", "衣服", "铅笔和纸")),
        ("娱乐", 2, 30, 120, ("电影", "展览")),
        ("学习", 1, 45, 160, ("书", "录音课")),
    ]
    for first in months:
        last = min(date, (first + timedelta(days=31)).replace(day=1) - timedelta(days=1)).day
        start = first.isoformat()
        flows.append((start, "出账", 2600, "住房", "房租"))
        for when, *flow in (
            (3, "出账", dice.randint(120, 240), "住房", "水电"),
            (10, "进账", 9200, "工资", "工资"),
            (18, "进账", dice.randint(4, 12) * 100, "兼职", "周末带队散步"),
        ):
            if when <= last and (when != 18 or dice.random() < 0.4):
                flows.append((first.replace(day=when).isoformat(), *flow))
        for category, times, low, high, notes in habits:
            for _ in range(times * last // 30):
                when = first.replace(day=dice.randint(1, last)).isoformat()
                flows.append((when, "出账", dice.randint(low, high), category, dice.choice(notes)))
    flows.sort()
    net, worth = 128590, [(date.isoformat(), 128590)]
    for first in reversed(months[1:]):
        net -= dice.randint(1500, 4800)
        if first != date:
            worth.append((first.isoformat(), net))
    money = {
        **rows(
            "accounts",
            ("工资卡", "活钱", 18600),
            ("零钱", "活钱", 1240),
            ("定期存款", "备用金", 30000),
            ("指数基金", "基金", 24800, 22000),
            ("债券基金", "基金", 15300, 15000),
            ("公积金", "锁着的", 41000),
            ("信用卡", "欠款", 2350, None, "每月 8 号还"),
        ),
        **rows("flows", *flows),
        **rows(
            "fixed",
            ("工资", "进账", "每月", 9200),
            ("房租", "出账", "每月", 2600),
            ("水电", "出账", "每月", 180),
            ("手机话费", "出账", "每月", 59),
            ("定投指数基金", "出账", "每月", 1000),
            ("保险", "出账", "每年", 1440),
        ),
        **rows(
            "dreams",
            ("一台录音机", 1800, True),
            ("去海边住三天", 2400),
            ("望远镜", 3200),
            ("学一期陶艺", 2800),
        ),
        **rows("plan", (3100, 800)),
        **rows("worth", *reversed(worth)),
    }
    days = []
    for back in range(400, -1, -1):
        weekend = (date - timedelta(days=back)).weekday() > 4
        gone = 400 - back
        days.append(
            (
                ago(back),
                dice.randint(3800, 9200) + (3500 if weekend and dice.random() < 0.6 else 0),
                round(dice.uniform(5.7, 7.6) + (0.7 if weekend else 0), 1),
                dice.randint(60, 66) - gone // 130,
                round(61.8 - gone * 0.004 + dice.uniform(-0.4, 0.4), 1) if back % 7 == 0 else None,
                dice.choice((0, 12, 20, 34, 45)),
            )
        )
    items = (
        ("总胆固醇", "mmol/L", None, 5.2),
        ("空腹血糖", "mmol/L", 3.9, 6.1),
        ("血红蛋白", "g/L", 115, 150),
        ("尿酸", "µmol/L", 155, 420),
        ("维生素 D", "ng/mL", 20, 100),
    )
    checks = [
        (ago(365 * year + 48), name, value, unit, low, high)
        for year, values in ((2, (4.6, 5.0, 122, 372, 21)), (1, (4.9, 5.1, 124, 401, 18)), (0, (5.4, 5.0, 126, 388, 26)))
        for (name, unit, low, high), value in zip(items, values)
    ]
    health = {
        **rows("days", *days),
        **rows("checks", *checks),
        **rows(
            "meds",
            ("维生素 D", "保健品", "早饭后一粒", ago(300)),
            ("钙片", "保健品", "晚饭后一片", ago(120)),
            ("过敏药", "处方药", "睡前一粒，吃了两周", ago(210), ago(196)),
        ),
        **rows(
            "events",
            (ago(210), "就诊", "春天打喷嚏，医生说是花粉过敏，开了两周的药。"),
            (ago(209), "过敏", "柏树花粉"),
            (ago(12), "症状", "走完三站以后膝盖有点酸，休息两天好了。"),
        ),
    }
    life.save(root, "money", money, None)
    life.save(root, "health", health, None)


def demo_tasks(root, library):
    """Invented work in hand, so the list, the trees and the days have something to show."""
    import uuid

    from desk import Desk

    desk = Desk(library, root)
    today = min(datetime.now(ZONE).date(), datetime.now().date())
    # who, what, mark, [(days ago, how far)], finished
    for who, text, mark, log, done in reversed(
        [
            ("图书馆", "回信确认南门小厅", "", [(1, "问了能不能坐十二个人"), (0, "信写好一半")], False),
            ("自己", "画空白地图的底稿", "", [(1, "画完图书馆到石桥")], False),
            ("录音铺", "剪三段录音", "", [], False),
            ("自然社", "问谁能带备用录音机", "waiting", [(3, "在群里问了一声")], False),
            ("录音铺", "还录音机", "", [(1, "")], True),
        ]
    ):
        uid = uuid.uuid4().hex
        desk.update("capture", {"id": uid, "kind": "待办", "text": text, "who": who})
        if mark:
            desk.update("task", {"id": uid, "mark": mark})
        for ago, step in log:
            day = (today - timedelta(days=ago)).isoformat()
            desk.update("work", {"id": uid, "day": day, "worked": True, "step": step})
        if done:
            desk.update("done", {"id": uid, "done": True})


def demo_focus(root, library):
    from briefing import edition_id, location, save
    from morning import Morning
    import workspace

    if not workspace.DEMO:
        return
    day = root.name
    if location(root, day).exists():
        return
    demo_tasks(root, library)
    issue = Morning(library, root=root).edition(day)
    tomorrow = (datetime.now(ZONE).date() + timedelta(days=1)).isoformat()
    save(
        root,
        issue,
        {
            "day": day,
            "edition": edition_id(issue),
            "items": [
                {
                    "kind": "do",
                    "title": "给图书馆回信，确认南门小厅",
                    "detail": "明天中午前确认十二个座位。领队也建议改在南门集合，回信时一起确认雨天等候的位置。",
                    "refs": {"mail": "保留十二个座位", "groups": "建议改到图书馆南门"},
                    "until": tomorrow + " 12:00",
                },
                {
                    "kind": "check",
                    "title": "确认备用录音机由谁带",
                    "detail": "自然社有人愿意带一台。出发前确定交接人，避免重复借用。",
                    "refs": {"groups": "备用录音机"},
                },
                {
                    "kind": "optional",
                    "title": "给散步地图加一页听觉练习",
                    "detail": "画三个同心圆，沿途用一分钟分别记录身边、街角和远处的声音。",
                    "refs": {"official": "画三个同心圆", "ai": "一分钟练习"},
                },
                {
                    "kind": "watch",
                    "title": "本周可以先把时间留给试走",
                    "detail": "课程日历显示未来三天暂无需提交的作业。三站路线已经试走过一次。",
                    "refs": {"canvas": "暂无需要提交的作业", "week": "本周完成河岸试走"},
                },
            ],
        },
    )
