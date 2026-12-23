# 小镇

小镇是书桌旁边的一页像素地图。楼代表和你有关系的公司、地方和人，项目住在楼里，日报、手记这些页面各有一座公共建筑，你用的 AI 站在镇子正中的中台。它只读写资料库里的 `town.json`，画面全部由浏览器现画，不含图片，也不联网。

## 怎么玩

- 拖动地图，用滚轮、双指或右上角的按钮缩放。键盘用方向键和加减号，「楼名单」可以打开每一栋。
- **点楼**看那里手上的活、项目停在哪、下一步，也可以直接加一件活。项目页、时间线、手记里的楼名会带你回到地图上的那一栋。
- 右边是[手上的活](board.md)，不想看就按「手上的活」收起来。正在弄的活挂在哪栋楼，就有人从中台走去那里。做完一件，楼脚多一盆花。
- **点中台**选你用的模型，最多站 8 个，在路上走的也是它们。
- 中台前有一座喷水池，点一下水会溅高。建造里有它的卡，可以多放几座，也能搬走。
- **建造**模式里拖楼搬家，点楼改名字、招牌、颜色、样子和住户。底部可以盖新楼。放下以后，路和树会自己让开，所有的路都通到中台。
- 不想看见的楼收进仓库，项目和图纸都保留。只有仓库里的楼可以拆，拆掉后项目回到「还没安家」，笔记不受影响。

在偏好设置里打开「打开先看小镇」，以后启动直接进镇子。只读模式可以逛，不能改。

| 建筑 | 通向 |
| --- | --- |
| 中台 | 书桌 |
| 邮局 | 汇总 |
| 报亭 | 日报 |
| 图书馆 | 知识库 |
| 公告板 | 手记 |
| 车站 | 时间线 |

## 什么该盖成楼

楼是**对象**，会长期存在，和你有明确关系。例如客户、供应商、学校、社团、常去的地方、家。**项目不盖楼**，它住进委托方或发生的地方。没有明确对象的个人项目放在家里。时间线上的事件也不盖楼。

## 命令

```sh
./brain town show                 # 楼、住户、还没安家的项目
./brain town plans                # 样板楼，以及屋顶、墙面、配件、零件的可选值
./brain town plans cafe           # 打印一份样板图纸
./brain town check 新楼.json      # 只检查，不写入
./brain town put 新楼.json        # 加入或更新，文件里可以是一栋或一组
./brain town house 项目编号 楼编号
./brain town store 楼编号
./brain town models               # 能选哪些模型，现在站着谁
./brain town models claude deepseek
```

`put` 没写位置时，打开页面会自动找空地。更新已有的楼时，名字和图纸按文件更新，其余没写的字段保持原样。

## 图纸

图纸是数据，不能放代码。最省事的是选样板再改几处。

```json
{
  "id": "corner-cafe",
  "name": "转角咖啡",
  "note": "每周三的读书会",
  "projects": ["book-club"],
  "look": "店主提供的门面照片",
  "plan": {
    "template": "cafe",
    "wall": "#e8dcc0",
    "roof": { "color": "#3f6fb0" },
    "sign": { "text": "转角", "bg": "#22384c", "fg": "#ffffff" }
  }
}
```

`id` 用小写字母、数字和连字符。`note` 写和你的关系，`look` 写外观的依据，`page` 可以指向一篇 `wiki/` 笔记。

| 字段 | 含义 |
| --- | --- |
| `w` `floors` `storey` | 宽度、层数、每层高。普通小楼宽 80 到 120，每层 28 左右 |
| `wall` `texture` | 墙的颜色和质感 |
| `base` `base_texture` | 底层换一种墙 |
| `roof` | `type`、`color`、`h`。人字顶用 `gable`，正面看到屋面用 `slope` 或 `hip` |
| `windows` | `shape`、每层几扇 `n`、`glass`、`frame` |
| `door` | `type`、`n`、`at`（0 是最左，1 是最右）、`color`、`w`、`h` |
| `sign` | `text`、`at`（墙上、屋顶或侧面挂牌）、`bg`、`fg` |
| `extras` | 旗、烟囱、路灯、自行车等，最多 6 样 |
| `parts` | 自己画的零件，见下 |

样板不够用时加 `parts`。坐标从墙的左上角算起，屋顶最高处是 `y: 0`，向右向下增加，单位和 `w` 相同。用偶数，一格是 2。`bitmap` 适合画门头图案，每个字符是一格颜色，点代表透明。

```json
{
  "type": "bitmap", "x": 30, "y": 34, "scale": 2,
  "rows": ["..r..", ".rrr.", "rrwrr", ".rrr.", "..r.."],
  "colors": { "r": "#c4453a", "w": "#fffbe9" }
}
```

中台和喷水池是两张固定的画，写作 `"scene": "hub"` 和 `"scene": "fountain"`。中台用 `models` 列出模型编号。要加一个新模型，在 [models.json](../tools/mempalace/web/models.json) 里照着画一张 14 格宽的点阵，写上名字和站台的颜色。这些像素小像只表示你用的是哪个模型，与各家公司没有关系。

想完全自己画时设 `"bare": true`，写 `w`、`h` 和全部 `parts`，可参考 `town plans kiosk` 和 `town plans board`。

### 画法

- 楼一律正面、横平竖直。先抓住三件事，**轮廓和层数、主色、一处最好认的特征**。细节越多越糊。
- 每个面只用一种颜色加一层明暗，不用渐变，不画圆角。
- 名字只写在招牌上，四个字以内最清楚，地图上不另加标签。
- 商标属于各自的主人。自己本机用可以画简化图案，公开分享镇子前请换成文字或虚构的名字。

## 分享之前

`town.json` 里有对象的名字、关系和项目编号，普通书桌窗口也能看见。它和笔记一样属于个人资料，不要提交到公开仓库，截图前先换成示例库。仓库里的芦苇镇全部是虚构的。

## 源码

| 文件 | 负责 |
| --- | --- |
| [town.py](../tools/mempalace/town.py) | 校验、保存和命令 |
| [town-plans.json](../tools/mempalace/web/town-plans.json) | 样板楼 |
| [models.json](../tools/mempalace/web/models.json) | 各个模型的像素小像 |
| [pixel.js](../tools/mempalace/web/pixel.js) | 像素画笔，把图纸画成楼 |
| [land.js](../tools/mempalace/web/land.js) | 地形、找空地、修路、种树 |
| [town.js](../tools/mempalace/web/town.js) | 地图、建造和各页的入口 |
| [board.js](../tools/mempalace/web/board.js)、[tree.js](../tools/mempalace/web/tree.js) | 手上的活、项目卡片和进度树，见[说明](board.md) |
| [pixel.css](../tools/mempalace/web/pixel.css) | 所有页面的像素外观。版式仍在原来的样式表里 |
