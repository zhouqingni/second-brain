// The other look of the town: the same map seen from a corner, after dark, with the lamps on.
// It only draws. Places, roads and trees come from the survey in town.js, buildings from lamphouse.js.
import { hash, noise } from './pixel.js'
import { H, W, along, length } from './land.js'
import { LIT, ROUND, dusk, render, shade, sheet, tint } from './solid.js'
import { MARGIN, crewOf, figure, measure, spray, sprite } from './lamphouse.js'

export const LOOKS = {
  wood: {
    name: '森',
    grass: ['#2a6640', '#307046', '#37794c', '#255b39'], tuft: '#205030', road: ['#8d7350', '#806848'], lamp: '232,226,140',
    trees: [['#3f9142', '#72bf54', '#28663a'], ['#4fa045', '#8acb5e', '#2f6f38'], ['#2f8250', '#5cb06a', '#1f5a40']],
  },
  ice: {
    name: '冰',
    grass: ['#8794b8', '#939fc2', '#a0abcb', '#7c88ac'], tuft: '#6b769a', road: ['#95806a', '#8a7662'], lamp: '214,234,255', snow: true,
    trees: [['#2f7177', '#4f979a', '#21505c'], ['#37808a', '#5ba4a8', '#255a68'], ['#2b6a6a', '#4a8f8c', '#1d4a52']],
  },
  moon: {
    name: '月',
    grass: ['#46397a', '#4f4286', '#584b92', '#3e326d'], tuft: '#2f2558', road: ['#836a68', '#775f62'], lamp: '214,180,255',
    trees: [['#7446a8', '#a372d2', '#4e2f7c'], ['#5b4ab8', '#8b7ae0', '#3b3286'], ['#8a4a9c', '#b878c4', '#5d3070']],
  },
}
// What the town wears. Pixels are the default and have no name here. The choice stays in this browser.
export const wearing = () => {
  const look = localStorage.getItem('town-wear') || ''
  return Object.hasOwn(LOOKS, look) ? look : ''
}
export const wardrobe = () => [['', '像素'], ...Object.entries(LOOKS).map(([id, { name }]) => [id, name])]
const TAU = Math.PI * 2
const NIGHT = '#080823'
const WATER = ['#1f4a8c', '#234f94', '#28569c', '#1c4482']
const mod = (a, b) => ((a % b) + b) % b

/* Sprites are kept at three sizes and picked by how far the map is zoomed in. */
const SCALES = [1.5, 3, 5]
const scaleFor = (k) => SCALES[k <= 1.6 ? 0 : k <= 3.2 ? 1 : 2]
const houses = new Map()
function houseOf(plan, scale) {
  const key = scale + JSON.stringify(plan)
  if (!houses.has(key)) {
    if (houses.size > 180) houses.clear()
    houses.set(key, sprite(plan, scale))
  }
  return houses.get(key)
}
const props = new Map()
// Feet in the middle, 11 units above the lower edge.
function prop(key, w, h, scale, draw) {
  const id = key + '|' + scale
  if (!props.has(id)) {
    if (props.size > 500) props.clear()
    props.set(id, render(w, h + 5, scale, w / 2, h - 6, (b) => draw(b, w / 2, h - 6)))
  }
  return props.get(id)
}
const put = (ctx, p, x, y) => ctx.drawImage(p.node, x - p.w / 2, y - p.h + 11, p.w, p.h)
const SHADOW = 'rgba(18,13,42,.38)'

function tree(look, n, scale) {
  const { trees, snow } = LOOKS[look]
  return prop('tree' + look + n, 40, 52, scale, (b, x, y) => {
    const r = 11 + n * 0.8,
      top = y - 24 - n
    b.oval(x, y, 14, 5.4, SHADOW).poly([[x - 2.2, y], [x - 1.7, y - 16], [x + 1.7, y - 16], [x + 2.2, y]], '#4a3340').ball(x, top, r, trees[n])
    if (!snow) return
    const { ctx } = b
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, top, r, 0, TAU)
    ctx.clip()
    b.oval(x - 1, top - r * 0.86, r * 0.95, r * 0.62, '#eef3ff')
    ctx.restore()
  })
}
const cherry = (scale) =>
  prop('cherry', 52, 58, scale, (b, x, y) => {
    b.oval(x, y, 17, 6.4, SHADOW).line([[x, y], [x, y - 16], [x - 7, y - 25]], '#6a4250', 3.6).line([[x, y - 14], [x + 7, y - 24]], '#6a4250', 2.6)
    for (const [i, j, r] of [[-11, -26, 9], [11, -27, 9.4], [0, -23, 8], [0, -37, 11.5]]) b.oval(x + i, y + j, r, r, '#cf7ba2')
    for (const [i, j, r] of [[-12, -27, 8.6], [10, -28.4, 8.8], [-1, -24.4, 7.6], [-0.8, -38.4, 11]]) b.oval(x + i, y + j, r, r, '#f0a2c0')
    b.oval(x - 4, y - 41, 5.4, 5, '#ffc9dc').oval(x - 14, y - 30, 3.6, 3.3, '#ffc9dc').oval(x + 8, y - 31, 3.8, 3.4, '#ffc9dc')
    for (const [i, j] of [[-3, -30], [7, -36], [-10, -22], [13, -24], [2, -25], [-7, -37]]) b.oval(x + i, y + j, 1.5, 1, '#fff4f8')
  })
// Three kinds of street lamp: a lantern, a star and a stone one.
const LAMPS = [
  { high: 28, draw: (b, x, y) => b.line([[x, y], [x, y - 24]], '#4b3d6b', 2.2).poly([[x - 3.6, y - 24], [x - 4.6, y - 32], [x + 4.6, y - 32], [x + 3.6, y - 24]], LIT).poly([[x - 6.4, y - 31.4], [x, y - 37.4], [x + 6.4, y - 31.4]], '#5a4478') },
  { high: 40, draw: (b, x, y) => b.line([[x, y], [x, y - 36]], '#77659c', 2.2).star(x, y - 40, 5.6) },
  {
    high: 20,
    draw: (b, x, y) =>
      b.poly([[x - 5, y], [x - 3.4, y - 4], [x + 3.4, y - 4], [x + 5, y]], '#a9a3c6').poly([[x - 2, y - 4], [x - 2, y - 14], [x + 2, y - 14], [x + 2, y - 4]], '#948db4')
        .poly([[x - 5, y - 14], [x - 5, y - 16], [x + 5, y - 16], [x + 5, y - 14]], '#b7b1d2').poly([[x - 3.6, y - 16], [x - 3.6, y - 23], [x + 3.6, y - 23], [x + 3.6, y - 16]], LIT)
        .poly([[x - 8, y - 22], [x, y - 30], [x + 8, y - 22]], '#8f88b6'),
  },
]
const lamp = (n, scale) => prop('lamp' + n, 28, 58, scale, (b, x, y) => LAMPS[n].draw(b.oval(x, y, 6, 2.6, SHADOW), x, y))
const flower = (n, scale) =>
  prop('pot' + n, 18, 26, scale, (b, x, y) => {
    const c = ['#f08a9c', '#fbf8ea', '#c3aeea', '#f6be5e'][n]
    b.oval(x, y, 5, 2, SHADOW).poly([[x - 4, y - 6], [x + 4, y - 6], [x + 3, y], [x - 3, y]], '#b4673f').line([[x, y - 6], [x, y - 11]], '#4f8a4a', 1.2)
    for (let i = 0; i < 5; i++) b.oval(x + Math.cos((i / 5) * TAU) * 2.5, y - 13 + Math.sin((i / 5) * TAU) * 2.5, 1.9, 1.9, c)
    b.oval(x, y - 13, 1.4, 1.4, '#ffd98a')
  })
const HAIR = ['#7a4a3a', '#e8c070', '#f29ac0', '#8a6ad0', '#3c3550', '#f0a060', '#cfd0ea', '#5a86d0']
const COAT = ['#f0a0b8', '#8fb8f0', '#b79af0', '#f2c070', '#8cd0b0', '#f28f78']
// Townsfolk: a big head, a small body, and a lantern when out on an errand.
const person = (seed, step, lantern, scale) =>
  prop(`person${seed}${step}${lantern}`, 26, 34, scale, (b, x, y) => {
    const hair = HAIR[seed % 8],
      coat = COAT[(seed >> 3) % 6],
      style = (seed >> 6) % 5,
      { ctx } = b,
      head = y - 15
    b.oval(x, y, 6, 2.4, SHADOW)
    for (const i of [-1, 1]) b.line([[x + i * 1.8, y - 4], [x + i * (1.8 + step), y - 0.8]], '#4a3658', 2.2)
    b.poly([[x - 2.8, y - 10], [x + 2.8, y - 10], [x + 4, y - 3], [x, y - 2.4], [x - 4, y - 3]], dusk(coat))
    if (style === 1) b.oval(x - 5.6, head + 2.6, 2.4, 4, hair).oval(x + 5.6, head + 2.6, 2.4, 4, hair)
    b.oval(x, head, 6.1, 5.8, hair).oval(x, head + 1.5, 4.8, 4.2, '#fbdcc4')
    ctx.save()
    ctx.beginPath()
    ctx.ellipse(x, head, 6.1, 5.8, 0, 0, TAU)
    ctx.clip()
    b.oval(x - 1.5, head - 3.6, 6, 3.7, hair).oval(x - 2.6, head - 4.2, 2.4, 1.3, tint(hair, 0.35))
    ctx.restore()
    for (const i of [-2, 2.2]) b.oval(x + i, head + 1.9, 0.75, 1.05, '#35264a').oval(x + i * 1.6, head + 3.4, 1, 0.55, '#f5a9a4')
    if (style === 2) for (const i of [-1, 1]) b.poly([[x + i * 5, head - 3], [x + i * 4.6, head - 8.4], [x + i, head - 5]], hair)
    if (style === 3) b.poly([[x + 1.6, head - 5.6], [x + 5.6, head - 8], [x + 5.4, head - 3.6]], '#f2607a').poly([[x + 1.6, head - 5.6], [x - 1.6, head - 8], [x - 1.4, head - 3.8]], '#f2607a')
    if (style === 4) b.oval(x, head - 3.6, 7.4, 2.2, shade(coat, 0.2)).oval(x, head - 5.4, 4.4, 3.2, dusk(coat))
    if (lantern) b.line([[x + 3.4, y - 8], [x + 6.4, y - 7]], '#fbdcc4', 1.5).oval(x + 7, y - 4.8, 1.9, 2.1, LIT)
  })

/* The ground is a sheet of tiles. Each one is grass, road, water or bridge. */
const TW = 32,
  TH = 16,
  PART = 240
const ROWS = Math.ceil(H / (TH / 2)) + 2,
  COLS = Math.ceil(W / TW) + 2
const tileAt = (r, c) => [(c + (r & 1) / 2) * TW, (r * TH) / 2]
const wet = (kind) => kind === 'water' || kind === 'bridge'
// Where a building stands, in the units of the map.
export function footing(item) {
  const m = (item.solid ??= measure(item.plan))
  const wide = (m.w + m.d) / 2,
    deep = (m.w + m.d) / 4
  const front = item.y + m.dy
  return { m, wide, deep, x: item.x, y: front - deep, front, sort: front - (m.round ? deep * 0.84 : Math.min(m.w, m.d) / 2.6) }
}
const within = (f, x, y, gap = 0) =>
  (f.m.round
    ? Math.hypot((x - f.x) / (f.wide + gap), (y - f.y) / (f.deep + gap / 2))
    : Math.abs(x - f.x) / (f.wide + gap) + Math.abs(y - f.y) / (f.deep + gap / 2)) < 1

export function survey(world) {
  if (world.lamp) return world.lamp
  const { mask, ground, paths } = world
  const list = world.list.map(footing)
  const land = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[Math.floor(y / 4) * (W / 4) + Math.floor(x / 4)] > 0
  const standing = (x, y, gap) => list.find((f) => within(f, x, y, gap))
  const tiles = []
  for (let r = 0; r < ROWS; r++) {
    tiles.push([])
    for (let c = 0; c < COLS; c++) {
      const [x, y] = tileAt(r, c)
      let dry = 0
      for (const [a, b] of [[0, 0], [-8, 0], [8, 0], [0, -4], [0, 4]])
        if (land(Math.max(0, Math.min(W - 1, x + a)), Math.max(0, Math.min(H - 1, y + b)))) dry++
      const on = standing(x, y, 3),
        path = ground.near(x, y)
      const road = path < 1.5 && (!on || on.m.round)
      tiles[r].push(dry < 3 && !on ? (path < 3 ? 'bridge' : 'water') : road ? 'road' : 'grass')
    }
  }
  const kind = (x, y) => {
    const a = Math.round(x / TW + y / TH),
      b = Math.round(y / TH - x / TW)
    return tiles[a + b]?.[Math.floor((a - b) / 2)] || 'grass'
  }
  // A narrow river would break into single tiles. Close the gaps.
  for (let r = 0; r < ROWS - 2; r++)
    for (let c = 1; c < COLS - 1; c++) {
      const o = r & 1,
        [a, b] = [tiles[r + 1][c + o - 1], tiles[r + 1][c + o]]
      const [x, y] = tileAt(r + 1, c + o)
      if (wet(tiles[r][c]) && wet(tiles[r + 2][c]) && !wet(a) && !wet(b) && !standing(x, y, 4)) tiles[r + 1][c + o] = b === 'road' ? 'bridge' : 'water'
    }

  const lamps = []
  let n = 0
  for (const path of paths.values()) {
    const long = length(path)
    for (let d = 26; d < long - 14; d += 62) {
      const [x, y] = along(path, d),
        [x2, y2] = along(path, d + 2)
      const q = Math.hypot(x2 - x, y2 - y) || 1,
        side = n++ % 2 ? 1 : -1
      for (const e of [side, -side]) {
        const X = x - ((y2 - y) / q) * 16 * e,
          Y = y + ((x2 - x) / q) * 11 * e
        if (!land(X, Y) || kind(X, Y) !== 'grass' || standing(X, Y, Y > y ? 9 : 15) || lamps.some((o) => Math.hypot(o.x - X, (o.y - Y) * 1.4) < 46)) continue
        lamps.push({ x: X, y: Y, lamp: [0, 0, 1, 0, 2][lamps.length % 5] })
        break
      }
    }
  }
  // Nothing tall right in front of a facade.
  const hides = (x, y) => list.some((f) => y > f.y && y < f.front + 30 && Math.abs(x - f.x) / (f.wide + 12) + Math.abs(y - f.y) / (f.deep + 28) < 1.25)
  const clear = (x, y) => kind(x, y) === 'grass' && land(x + 10, y) && land(x - 10, y) && !standing(x, y, 15) && !hides(x, y) && !lamps.some((o) => Math.hypot(o.x - x, (o.y - y) * 1.5) < 18)
  const trees = []
  for (const { x, y } of world.trees) if (clear(x, y)) trees.push({ x, y })
  for (const { x, y } of [...trees])
    for (const [a, b] of [[24, 12], [-24, 12], [0, 22]])
      if (hash(x, a + b) > 0.68 && clear(x + a, y + b) && ground.near(x + a, y + b) > 13 && !trees.some((t) => Math.hypot(t.x - x - a, (t.y - y - b) * 1.7) < 21)) trees.push({ x: x + a, y: y + b })
  let pink = 0
  for (const [i, t] of trees.entries()) {
    t.tree = i % 3
    if (pink < 10 && hash(t.x, 77) > 0.82 && list.some((f) => Math.hypot(f.x - t.x, (f.y - t.y) * 1.4) < 135)) (t.cherry = true), pink++
  }
  return (world.lamp = { land, kind, standing, tiles, lamps, trees, parts: new Map(), props: [...trees, ...lamps].sort((a, b) => a.y - b.y) })
}

function groundPart(town, look, scale, i, j) {
  const key = [look, scale, i, j].join()
  if (town.parts.has(key)) return town.parts.get(key)
  if (town.parts.size > 40) town.parts.clear()
  const [node, ctx] = sheet(PART * scale, PART * scale)
  ctx.setTransform(scale, 0, 0, scale, -i * PART * scale, -j * PART * scale)
  const { tiles, standing } = town,
    { grass, road, tuft, snow } = LOOKS[look]
  const poly = (points, color) => {
    ctx.beginPath()
    points.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.fillStyle = color
    ctx.fill()
  }
  const tile = (x, y, color, over = 0.35) => poly([[x, y - 8 - over], [x + 16 + over * 2, y], [x, y + 8 + over], [x - 16 - over * 2, y]], color)
  const each = (draw) => {
    for (let r = Math.max(0, Math.floor((j * PART) / 8) - 2); r <= Math.min(ROWS - 1, Math.ceil(((j + 1) * PART) / 8) + 2); r++)
      for (let c = Math.max(0, Math.floor((i * PART) / TW) - 2); c <= Math.min(COLS - 1, Math.ceil(((i + 1) * PART) / TW) + 2); c++) draw(...tileAt(r, c), tiles[r][c], r, c)
  }
  // Four tiles share a shade, like a large checkered cloth.
  each((x, y, kind, r, c) => {
    const u = Math.floor((r + (c * 2 + (r & 1))) / 4),
      v = Math.floor((r - (c * 2 + (r & 1))) / 4)
    const n = Math.floor(hash(u + 50, v + 50) * 4)
    tile(x, y, wet(kind) ? WATER[n] : kind === 'road' ? road[(u + v) & 1] : grass[n])
  })
  each((x, y, kind, r, c) => {
    const o = r & 1,
      up = [tiles[r - 1]?.[c + o - 1], tiles[r - 1]?.[c + o]]
    if (wet(kind)) {
      if (up[0] && !wet(up[0])) poly([[x - 16, y], [x, y - 8], [x, y - 4], [x - 16, y + 4]], shade(road[1], 0.45))
      if (up[1] && !wet(up[1])) poly([[x + 16, y], [x, y - 8], [x, y - 4], [x + 16, y + 4]], shade(road[1], 0.6))
      const h = hash(r, c + 9)
      if (kind === 'water' && h > 0.72) (ctx.fillStyle = 'rgba(127,176,230,.4)'), ctx.fillRect(x - 5, y + (h - 0.85) * 14, 8 + h * 3, 0.9)
    }
    if (kind === 'bridge') {
      tile(x, y - 2, '#4f3a3c', 0.5)
      tile(x, y - 4.4, '#a07a58', 0.5)
      ctx.strokeStyle = 'rgba(70,44,40,.4)'
      ctx.lineWidth = 0.8
      ctx.beginPath()
      for (const [a, b] of [[-8, -8.4], [-12, -6.4], [-4, -10.4]]) ctx.moveTo(x + a, y + b), ctx.lineTo(x + a + 16, y + b + 8)
      ctx.stroke()
    }
    if (kind !== 'grass' || standing(x, y)) return
    ctx.fillStyle = tuft
    for (let q = 0; q < 2; q++) {
      const h = hash(r * 3 + q, c * 5)
      if (h > 0.55) ctx.fillRect(x + (hash(r + q * 11, c) - 0.5) * 18, y + (h - 0.78) * 14, 0.9, 2.4)
    }
    if (snow || noise(x / 34 + 5, y / 26 + 2) < 0.76) return
    for (let q = 0; q < 3; q++) {
      const a = hash(r + q, c * 3 + 1)
      ctx.beginPath()
      ctx.arc(x + (a - 0.5) * 20, y + (hash(r * 5, c + q) - 0.5) * 9, 1.4, 0, TAU)
      ctx.fillStyle = ['#e6a8dc', '#f0e6fa', '#b8a0f0', '#ffd890'][Math.floor(a * 40) % 4]
      ctx.fill()
    }
  })
  town.parts.set(key, node)
  return node
}
// Light falls on the ground around lamps and doors. Far from both it is dark.
function lightOf(town, world, look) {
  const list = world.list.map(footing)
  const key = look + list.map((f) => [f.x, f.y]).join(';')
  if (town.light?.key === key) return town.light
  const [warm, ctx] = sheet(W / 2, H / 2)
  ctx.scale(0.5, 0.5)
  ctx.globalCompositeOperation = 'lighter'
  const color = LOOKS[look].lamp
  const pool = (pen, x, y, r, flat, stops) => {
    pen.save()
    pen.translate(x, y)
    pen.scale(1, flat)
    const g = pen.createRadialGradient(0, 0, 0, 0, 0, r)
    for (const [at, c] of stops) g.addColorStop(at, c)
    pen.fillStyle = g
    pen.fillRect(-r, -r, r * 2, r * 2)
    pen.restore()
  }
  const spot = (x, y, r, a) => pool(ctx, x, y, r, 0.56, [[0, `rgba(${color},${a})`], [0.35, `rgba(${color},${a / 2})`], [1, `rgba(${color},0)`]])
  for (const f of list) spot(f.x, f.y + 6, f.wide * 1.5 + 30, 0.2)
  for (const o of town.lamps) spot(o.x, o.y, 58, 0.22)
  const [dark, pen] = sheet(W / 4, H / 4)
  pen.scale(0.25, 0.25)
  pen.fillStyle = NIGHT
  pen.fillRect(0, 0, W, H)
  pen.globalCompositeOperation = 'destination-out'
  const open = (x, y, r) => pool(pen, x, y, r, 0.72, [[0, '#000'], [0.6, '#000'], [0.82, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']])
  for (const f of list) open(f.x, f.y - f.m.h * 0.3, f.wide + 210)
  for (const o of town.lamps) open(o.x, o.y - 10, 200)
  return (town.light = { key, warm, dark })
}

/* People. One stands at the door for every project that lives there. */
function residents(town, world, wanted) {
  const key = JSON.stringify([wanted, world.list.map((p) => [p.x, p.y])])
  if (town.people?.key === key) return town.people
  const people = []
  for (const item of world.list) {
    const f = footing(item)
    for (const { id, name } of (wanted[item.id] || []).slice(0, 5)) {
      let seed = 0
      for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) % 99991
      for (let i = 0; i < 40; i++) {
        const turn = hash(seed, i) * Math.PI,
          far = 1.08 + hash(seed, i + 60) * 0.4
        const x = f.x + Math.cos(turn) * f.wide * far * 0.8,
          y = f.y + Math.sin(turn) * f.deep * far + 8
        if (!town.land(x, y) || wet(town.kind(x, y)) || town.standing(x, y, 6) || people.some((p) => Math.hypot(p.x - x, (p.y - y) * 1.5) < 17)) continue
        if (town.trees.some((t) => Math.hypot(t.x - x, (t.y - y) * 2) < 12) || town.lamps.some((t) => Math.hypot(t.x - x, (t.y - y) * 2) < 9)) continue
        people.push({ home: item.id, name, seed, x, y, face: seed % 2 ? 1 : -1 })
        break
      }
    }
  }
  people.key = key
  return (town.people = people)
}
function bubble(ctx, x, y, text, css) {
  const size = Math.max(6, 11 / css),
    say = [...text].length > 12 ? [...text].slice(0, 11).join('') + '…' : text
  ctx.font = `600 ${size}px ${ROUND}`
  const w = ctx.measureText(say).width + size * 1.3,
    h = size * 1.75,
    top = y - h - size * 0.55
  ctx.beginPath()
  ctx.roundRect(x - w / 2, top, w, h, size * 0.5)
  ctx.moveTo(x - size * 0.42, top + h - 0.2)
  ctx.lineTo(x, top + h + size * 0.5)
  ctx.lineTo(x + size * 0.42, top + h - 0.2)
  ctx.fillStyle = '#fffaf0'
  ctx.fill()
  ctx.fillStyle = '#4a3b62'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(say, x, top + h / 2)
}
let halo
function haloOf() {
  if (halo) return halo
  const [node, ctx] = sheet(64, 64)
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,214,150,.44)')
  g.addColorStop(0.3, 'rgba(255,196,120,.15)')
  g.addColorStop(1, 'rgba(255,180,100,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return (halo = node)
}
const corners = (f, gap = 0) => [[f.x - f.wide - gap, f.y], [f.x, f.y - f.deep - gap / 2], [f.x + f.wide + gap, f.y], [f.x, f.y + f.deep + gap / 2]]
function outline(ctx, f, gap) {
  ctx.beginPath()
  if (f.m.round) ctx.ellipse(f.x, f.y, f.wide + gap, f.deep + gap / 2, 0, 0, TAU)
  else corners(f, gap).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

// `options`: look, dpr, grid, chosen, drag, residents, walkers (already placed), pots(item), splash(item).
export function paint(ctx, world, eye, wide, high, t, options) {
  const { k } = eye,
    { look } = options,
    scale = scaleFor(k)
  const town = survey(world),
    color = LOOKS[look].lamp
  const ox = Math.round(eye.x * k - wide / 2) / k,
    oy = Math.round(eye.y * k - high / 2) / k,
    vw = wide / k,
    vh = high / k
  ctx.setTransform(k, 0, 0, k, -ox * k, -oy * k)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'medium'
  const sees = (x, y, r, up = r) => x + r > ox && x - r < ox + vw && y + r > oy && y - up < oy + vh
  for (let j = Math.max(0, Math.floor(oy / PART)); j * PART < Math.min(H, oy + vh); j++)
    for (let i = Math.max(0, Math.floor(ox / PART)); i * PART < Math.min(W, ox + vw); i++) ctx.drawImage(groundPart(town, look, scale, i, j), i * PART, j * PART, PART, PART)
  const light = lightOf(town, world, look)
  const add = (draw, power = 1) => {
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = power
    draw()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  const shine = (x, y, r, power) => add(() => ctx.drawImage(haloOf(), x - r, y - r, r * 2, r * 2), power)
  add(() => ctx.drawImage(light.warm, 0, 0, W, H))
  ctx.fillStyle = 'rgba(170,208,255,.55)'
  for (let i = 0; i < 80; i++) {
    const x = hash(i, 7) * W,
      y = hash(i, 9) * H
    if (Math.sin(t * 1.2 + i * 1.9) > 0.5 && town.kind(x, y) === 'water') ctx.fillRect(x - 4, y, 7 + (i % 4), 0.9)
  }
  if (options.grid) {
    ctx.strokeStyle = 'rgba(255,255,255,.1)'
    ctx.lineWidth = 0.6
    ctx.beginPath()
    for (let n = -Math.ceil(H / 32); n <= Math.ceil((W / 2 + H) / 32); n++) {
      ctx.moveTo(0, n * 32 - 8), ctx.lineTo(W, n * 32 - 8 + W / 2)
      ctx.moveTo(0, n * 32 - 8), ctx.lineTo(W, n * 32 - 8 - W / 2)
    }
    ctx.stroke()
  }
  const drawHouse = (item, x, y) => {
    const { m } = footing(item),
      s = houseOf(item.plan, scale)
    const at = [x - s.w / 2, y + m.dy - (m.w + m.d) / 2 - m.h - MARGIN]
    ctx.drawImage(s.node, ...at, s.w, s.h)
    if (s.light) add(() => ctx.drawImage(s.light, ...at, s.w, s.h))
    return [s, at]
  }

  const acts = [],
    talk = []
  for (const p of residents(town, world, options.residents || {})) {
    if (!sees(p.x, p.y, 14, 34)) continue
    acts.push([p.y, () => {
      ctx.save()
      ctx.translate(p.x, 0)
      ctx.scale(p.face, 1)
      put(ctx, person(p.seed % 240, 0, 0, scale), 0, p.y - (Math.sin(t * 1.6 + p.seed) > 0.9 ? 0.7 : 0))
      ctx.restore()
    }])
    if (p.name && mod(t + p.seed * 1.7, 36) < 5) talk.push([p.x, p.y - 23, p.name])
  }
  for (const w of options.walkers || []) {
    const hit = world.list.find((item) => within(footing(item), w.x, w.y, 2) && !footing(item).m.round)
    const f = hit && footing(hit)
    // Paths end at a front wall that now stands at an angle. Walk around the corner instead of through it.
    const y = f ? f.y + (1 - Math.min(1, Math.abs(w.x - f.x) / f.wide)) * f.deep + 6 : w.y + 1
    const rise = w.bob ? 1 : 0
    acts.push([y, () => {
      if (w.model) {
        ctx.fillStyle = SHADOW
        ctx.beginPath()
        ctx.ellipse(w.x, y, 9, 3.4, 0, 0, TAU)
        ctx.fill()
        figure(ctx, w.model, w.x, y + 0.6 - rise, 1.45)
        ctx.fillStyle = LIT
        ctx.beginPath()
        ctx.ellipse(w.x + 12.4, y - 7 - rise, 2.2, 2.6, 0, 0, TAU)
        ctx.fill()
      } else put(ctx, person(w.n * 67 + 5, w.bob ? 1 : 0, 1, scale), w.x, y - rise * 0.7)
      shine(w.x + (w.model ? 12.4 : 7), y - 7, 24)
      if (!w.work) return
      ctx.fillStyle = '#ffe9a8'
      const up = ((t * 1.6) % 1) * 9
      for (const n of [-1, 0, 1]) ctx.beginPath(), ctx.arc(w.x + n * 8, y - 25 - up + Math.abs(n) * 2, 1.1, 0, TAU), ctx.fill()
    }])
  }
  for (const item of world.list) {
    if (options.drag?.item === item && options.drag.moved) continue
    const f = footing(item)
    if (!sees(f.x, f.front, f.wide + MARGIN, f.m.h + f.deep * 2 + MARGIN)) continue
    acts.push([f.sort, () => {
      if (options.chosen === item.id) {
        outline(ctx, f, 7)
        ctx.fillStyle = 'rgba(255,243,184,.2)'
        ctx.fill()
        ctx.strokeStyle = '#fff3b8'
        ctx.lineWidth = Math.max(1.4, 2 / k)
        ctx.lineJoin = 'round'
        ctx.stroke()
      }
      const [s, at] = drawHouse(item, item.x, item.y)
      if (options.chosen === item.id) add(() => ctx.drawImage(s.node, ...at, s.w, s.h), 0.2)
      if (s.pen.clock) {
        const now = new Date(),
          x = at[0] + s.pen.clock[0],
          y = at[1] + s.pen.clock[1]
        ctx.strokeStyle = '#4b3a70'
        ctx.lineCap = 'round'
        for (const [turn, r, width] of [[((now.getHours() % 12) + now.getMinutes() / 60) / 12, 3.6, 1.3], [now.getMinutes() / 60, 5.6, 0.9]]) {
          ctx.lineWidth = width
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + Math.sin(turn * TAU) * r, y - Math.cos(turn * TAU) * r)
          ctx.stroke()
        }
      }
      if (item.plan.scene === 'fountain') spray(ctx, f.x, f.y, t || 3.2, options.splash?.(item) ?? 1)
      const pots = options.pots?.(item) || 0
      for (let i = 0; i < pots; i++) {
        const along = (i + 0.7) / 6.4
        put(ctx, flower(i % 4, scale), f.x - f.wide * (1 - along) - 2, f.y + f.deep * along + 7)
      }
    }])
  }
  acts.sort((a, b) => a[0] - b[0])
  let next = 0
  for (const o of town.props) {
    while (next < acts.length && acts[next][0] <= o.y) acts[next++][1]()
    if (!sees(o.x, o.y, 30, 62)) continue
    if (o.lamp !== undefined) put(ctx, lamp(o.lamp, scale), o.x, o.y), shine(o.x, o.y - LAMPS[o.lamp].high, 28, 0.92 + Math.sin(t * 2 + o.x) * 0.08)
    else put(ctx, o.cherry ? cherry(scale) : tree(look, o.tree, scale), o.x, o.y)
  }
  while (next < acts.length) acts[next++][1]()

  // While building, the dark corners open up so that there is somewhere to build.
  ctx.globalAlpha = options.grid ? 0.35 : 1
  ctx.drawImage(light.dark, 0, 0, W, H)
  ctx.globalAlpha = 1
  for (let i = 0; i < 90; i++) {
    const x = mod(hash(i, 21) * W + t * (2 + hash(i, 3) * 4), W),
      y = mod(hash(i, 22) * H - t * (1 + hash(i, 4) * 3) + Math.sin(t * 0.6 + i) * 6, H)
    if (!sees(x, y, 3)) continue
    ctx.fillStyle = `rgba(${i % 4 ? color : '255,255,255'},${0.4 + 0.4 * Math.sin(t * (0.8 + hash(i, 5)) + i * 2)})`
    ctx.beginPath()
    ctx.arc(x, y, 0.7 + hash(i, 6) * 0.7, 0, TAU)
    ctx.fill()
  }
  if (options.drag?.item && options.drag.moved && options.grid) {
    const { item, x, y, ok } = options.drag
    outline(ctx, footing({ ...item, x, y }), 8)
    ctx.fillStyle = ok ? 'rgba(255,243,184,.45)' : 'rgba(226,84,84,.55)'
    ctx.fill()
    ctx.globalAlpha = ok ? 1 : 0.7
    drawHouse(item, x, y)
    ctx.globalAlpha = 1
  }
  const said = []
  for (const [x, y, name] of talk.sort((a, b) => a[1] - b[1])) {
    if (said.some((o) => Math.abs(o[0] - x) < 70 && Math.abs(o[1] - y) < 18)) continue
    said.push([x, y])
    bubble(ctx, x, y, name, k / (options.dpr || 1))
  }
}

// What is under the pointer: people first, then the drawing itself, front to back.
export function pick(world, x, y, k) {
  const person = world.lamp?.people?.find((p) => Math.abs(x - p.x) < 8 && y < p.y + 2 && y > p.y - 22)
  if (person) return world.list.find((item) => item.id === person.home)
  const scale = scaleFor(k)
  return world.list
    .map((item) => [item, footing(item)])
    .sort((a, b) => b[1].sort - a[1].sort)
    .find(([item, f]) => {
      const s = houseOf(item.plan, scale)
      const i = x - (item.x - s.w / 2),
        j = y - (item.y + f.m.dy - (f.m.w + f.m.d) / 2 - f.m.h - MARGIN)
      if (i < 0 || j < 0 || i >= s.w || j >= s.h) return false
      return s.node.getContext('2d').getImageData(Math.floor(i * s.scale), Math.floor(j * s.scale), 1, 1).data[3] > 150
    })?.[0]
}

/* Small pictures on cards and buttons */
function fill(node, w, h) {
  const dpr = window.devicePixelRatio || 1
  node.width = Math.round(w * dpr)
  node.height = Math.round(h * dpr)
  node.style.width = w + 'px'
  node.style.height = h + 'px'
  const ctx = node.getContext('2d')
  ctx.scale(dpr, dpr)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return ctx
}
function stamp(ctx, plan, x, y, k) {
  const s = houseOf(plan, 3),
    m = measure(plan)
  const at = [x - (s.w / 2) * k, y - (m.h + MARGIN + (m.w + m.d) / 2) * k, s.w * k, s.h * k]
  ctx.drawImage(s.node, ...at)
  if (!s.light) return
  ctx.globalCompositeOperation = 'lighter'
  ctx.drawImage(s.light, ...at)
  ctx.globalCompositeOperation = 'source-over'
}
export function portrait(node, plan, wide, high) {
  const m = measure(plan),
    w = m.w + m.d + 16,
    h = m.h + (m.w + m.d) / 2 + 10
  const k = Math.min(wide / w, high / h, 1.5)
  const ctx = fill(node, Math.ceil(w * k), Math.ceil(h * k))
  stamp(ctx, plan, (w * k) / 2, (h - 7) * k, k)
}
export function headshot(node, ids, size = 2) {
  const ctx = fill(node, ids.length * 17 * size, 15 * size)
  ids.forEach((id, i) => figure(ctx, id, (i + 0.5) * 17 * size, 14 * size, size))
}
export function swatch(node, look, plan) {
  const [w, h] = [116, 74],
    ctx = fill(node, w, h),
    { grass, lamp: color } = LOOKS[look]
  ctx.fillStyle = NIGHT
  ctx.fillRect(0, 0, w, h)
  for (let r = 0; r < 12; r++)
    for (let c = 0; c < 6; c++) {
      const [x, y] = tileAt(r, c)
      ctx.beginPath()
      ctx.moveTo(x, y - 8.4), ctx.lineTo(x + 16.8, y), ctx.lineTo(x, y + 8.4), ctx.lineTo(x - 16.8, y)
      ctx.fillStyle = grass[Math.floor(hash(r + 3, c) * 4)]
      ctx.fill()
    }
  const g = ctx.createRadialGradient(52, 52, 0, 52, 52, 60)
  g.addColorStop(0, `rgba(${color},.32)`)
  g.addColorStop(1, `rgba(${color},0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  put(ctx, tree(look, 1, 3), 94, 44)
  stamp(ctx, plan, 46, 68, 0.72)
  put(ctx, tree(look, 0, 3), 104, 64)
}
/* The edge of the town, seen from its outskirts. Every page ends on it. */
const EDGE = [
  [0.09, { template: 'home', floors: 1 }],
  [0.79, { template: 'library', floors: 2 }],
]
export function vista(node, look, planOf) {
  const w = node.clientWidth,
    h = node.clientHeight
  if (!w || !h) return
  const dpr = window.devicePixelRatio || 1,
    { grass, lamp: color, snow } = LOOKS[look]
  node.width = Math.round(w * dpr)
  node.height = Math.round(h * dpr)
  const ctx = node.getContext('2d')
  ctx.scale(dpr, dpr)
  const hill = (base, swell, step, fill) => {
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, base + Math.sin(x / step) * swell + Math.sin(x / (step * 0.43) + 2) * swell * 0.45)
    ctx.lineTo(w, h)
    ctx.fillStyle = fill
    ctx.fill()
  }
  const land = (x) => h - 46 + Math.sin(x / 210) * 7 + Math.sin(x / 90.3 + 2) * 3.15
  hill(h - 92, 13, 170, shade(grass[3], 0.55))
  ctx.globalAlpha = 0.45
  for (let x = 12, i = 0; x < w; x += 22 + hash(i, 5) * 34, i++) put(ctx, tree(look, i % 3, 1.5), x, h - 62 + hash(i, 9) * 12)
  ctx.globalAlpha = 1
  const slope = ctx.createLinearGradient(0, h - 60, 0, h)
  slope.addColorStop(0, tint(grass[1], snow ? 0.2 : 0.04))
  slope.addColorStop(1, shade(grass[3], 0.4))
  hill(h - 46, 7, 210, slope)
  const doors = EDGE.filter(([at]) => w > 700 || at < 0.5).map(([at, plan]) => [at * w, planOf({ plan })])
  const lights = []
  for (let x = 26, i = 0; x < w; x += 30 + hash(i, 2) * 74, i++) {
    if (doors.some(([at]) => Math.abs(at - x) < 78)) continue
    const y = land(x) + 6 + hash(i, 3) * 12
    if (i % 4 === 2) {
      put(ctx, lamp(i % 3, 3), x, y)
      lights.push([x, y - 28, 62])
    } else put(ctx, !snow && look === 'moon' && i % 5 === 0 ? cherry(3) : tree(look, i % 3, 3), x, y)
  }
  for (const [x, plan] of doors) {
    stamp(ctx, plan, x, land(x) + 14, 0.8)
    lights.push([x, land(x) - 6, 110])
  }
  ctx.globalCompositeOperation = 'lighter'
  for (const [x, y, r] of lights) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(${color},.34)`)
    g.addColorStop(1, `rgba(${color},0)`)
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  ctx.globalCompositeOperation = 'source-over'
}
export { crewOf }
