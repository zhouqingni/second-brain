// Land, water, roads and trees. Placement and routing are plain math, usable without a page.
import { GREENS, canvas, flowers, hash, nightOf, noise, rgb, trees } from './pixel.js'

export const W = 1440,
  H = 900
const C = 4,
  R = 8
const gw = W / C,
  gh = H / C,
  rw = W / R,
  rh = Math.ceil(H / R)
const WATER = 0,
  GRASS = 1,
  MEADOW = 2

export function terrain(seed = 7) {
  const mask = new Uint8Array(gw * gh)
  const s = (seed % 97) * 3.7
  const bend = (y) =>
    W * 0.27 + Math.sin(y / 170 + s) * 74 + Math.sin(y / 67 + s * 2) * 20 + (noise(y / 40, s) - 0.5) * 26
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const x = i * C,
        y = j * C
      const wobble = (noise(x / 70 + s, y / 62) - 0.5) * 60 + (noise(x / 22, y / 20 + s) - 0.5) * 20
      const coast = W * 0.9 + Math.sin(y / 190 + s) * 58 + wobble
      const bank = 17 + noise(y / 50, s + 4) * 12
      const pond = Math.hypot((x - W * 0.66) / 92, (y - H * 0.86) / 44) + wobble / 220
      const wet = x > coast || Math.abs(x - bend(y) + wobble * 0.2) < bank || pond < 1
      mask[j * gw + i] = wet ? WATER : x < bend(y) ? MEADOW : GRASS
    }
  return mask
}
const dry = (mask, x, y) => {
  const i = Math.floor(x / C),
    j = Math.floor(y / C)
  return i >= 0 && j >= 0 && i < gw && j < gh && mask[j * gw + i] > 0
}

// The strip of ground a building stands on. `box` comes from layout().
export const footprint = (p, box) => ({
  l: p.x - box.w / 2 - 6,
  r: p.x + box.w / 2 + 6,
  t: p.y - Math.min(56, Math.max(28, box.body * 0.6)),
  b: p.y + 12,
})
export function fits(mask, p, box, others = []) {
  const a = footprint(p, box)
  if (a.l < 8 || a.r > W - 8 || p.y - box.h < 4 || a.b > H - 12) return false
  for (let x = a.l; x <= a.r; x += 8) for (let y = p.y - 16; y <= a.b; y += 8) if (!dry(mask, x, y)) return false
  return !others.some((o) => {
    const b = footprint(o, o.box)
    return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t
  })
}
// Free ground behind a tall building still hides whatever is put there.
const covered = (p, box, others) =>
  others.some((o) => {
    const [back, tall, front] = o.y > p.y ? [p, box, o] : [o, o.box, p]
    const high = front === o ? o.box.h : box.h
    return Math.abs(o.x - p.x) < (o.box.w + box.w) / 2 && front.y - high < back.y - tall.h * 0.4
  })
// First free spot in widening rings, so a new building lands near the square and in sight.
export function findSpot(mask, box, others, from = { x: W * 0.52, y: H * 0.5 }) {
  let hidden = null
  for (let ring = 0; ring < 60; ring++) {
    const n = ring ? 6 + ring * 3 : 1
    for (let i = 0; i < n; i++) {
      const turn = (i / n) * Math.PI * 2 + ring * 1.7
      const p = {
        x: Math.round((from.x + Math.cos(turn) * ring * 18) / R) * R,
        y: Math.round((from.y + Math.sin(turn) * ring * 13) / R) * R,
      }
      if (!fits(mask, p, box, others)) continue
      if (!covered(p, box, others)) return p
      hidden ??= p
    }
  }
  return hidden
}

// Every road leads to the square. One shortest-path tree over uneven ground merges and bends by itself.
export function roads(mask, places, hub) {
  if (!hub) return { tree: null, paths: new Map() }
  const cost = new Float32Array(rw * rh)
  for (let j = 0; j < rh; j++)
    for (let i = 0; i < rw; i++) {
      const x = i * R + 4,
        y = j * R + 4
      const rim = x < 16 || y < 16 || x > W - 16 || y > H - 16
      cost[j * rw + i] = (dry(mask, x, y) ? 0.6 + noise(x / 46, y / 46) * 2.6 : 9) + (rim ? 20 : 0)
    }
  for (const p of places) {
    const f = footprint(p, p.box)
    for (let j = Math.max(0, Math.floor(f.t / R)); j < Math.min(rh, Math.floor((p.y + 2) / R)); j++)
      for (let i = Math.max(0, Math.floor(f.l / R)); i <= Math.min(rw - 1, Math.floor(f.r / R)); i++)
        cost[j * rw + i] = Infinity
  }
  const door = (p) => Math.min(rh - 1, Math.floor((p.y + 8) / R)) * rw + Math.floor(p.x / R)
  for (const p of places) cost[door(p)] = 1
  const start = door(hub)
  const dist = new Float64Array(rw * rh).fill(Infinity),
    back = new Int32Array(rw * rh).fill(-1)
  dist[start] = 0
  const heap = [[0, start]]
  const push = (item) => {
    let n = heap.push(item) - 1
    while (n && heap[(n - 1) >> 1][0] > item[0]) (heap[n] = heap[(n - 1) >> 1]), (n = (n - 1) >> 1)
    heap[n] = item
  }
  const pop = () => {
    const top = heap[0],
      last = heap.pop()
    if (heap.length) {
      let n = 0
      for (;;) {
        let k = n * 2 + 1
        if (k >= heap.length) break
        if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++
        if (heap[k][0] >= last[0]) break
        heap[n] = heap[k]
        n = k
      }
      heap[n] = last
    }
    return top
  }
  while (heap.length) {
    const [d, q] = pop()
    if (d > dist[q]) continue
    const i = q % rw,
      j = (q / rw) | 0
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= rw || j + b >= rh) continue
        const to = q + b * rw + a
        const next = d + cost[to] * (a && b ? 1.42 : 1)
        if (next < dist[to]) (dist[to] = next), (back[to] = q), push([next, to])
      }
  }
  const paths = new Map()
  for (const p of places) {
    if (p === hub) continue
    const points = [[p.x, p.y + 4]]
    let q = door(p)
    if (dist[q] === Infinity) continue
    for (; q !== start; q = back[q]) points.push([(q % rw) * R + 4, ((q / rw) | 0) * R + 4])
    points.push([hub.x, hub.y + 8])
    paths.set(p.id, soften(points))
  }
  return { paths }
}
function soften(points) {
  let line = points
  for (let pass = 0; pass < 5; pass++)
    line = line.map((p, i) =>
      !i || i === line.length - 1
        ? p
        : [0, 1].map((k) => (line[i - 1][k] + p[k] * 2 + line[i + 1][k]) / 4)
    )
  return line
}
export const length = (path) =>
  path.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0), 0)
export function along(path, distance) {
  let left = distance
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]]
    const step = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (left <= step && step) return [a[0] + ((b[0] - a[0]) * left) / step, a[1] + ((b[1] - a[1]) * left) / step]
    left -= step
  }
  return path[path.length - 1]
}

const TONE = Object.fromEntries(
  Object.entries({
    1: ['#96b458', '#86a64d', '#789a44', '#6a8b3c'],
    2: ['#a3b45f', '#93a653', '#849749', '#758840'],
    road: ['#efe6d2', '#dfd3b9', '#cfc1a3', '#b9a98a'],
    sand: ['#efdfb4', '#e3d09e'],
    sea: ['#8fcac4', '#66acb0', '#4a929b', '#40858f'],
    plank: ['#c79a66', '#b48654', '#7a5439'],
    cliff: ['#a58d68', '#8d7655'],
  }).map(([k, v]) => [k, v.map(rgb)])
)
function stamp(field, x, y, w) {
  const reach = w + 8
  for (let j = Math.max(0, ((y - reach) / C) | 0); j <= Math.min(gh - 1, ((y + reach) / C) | 0); j++)
    for (let i = Math.max(0, ((x - reach) / C) | 0); i <= Math.min(gw - 1, ((x + reach) / C) | 0); i++) {
      const d = Math.hypot((i + 0.5) * C - x, ((j + 0.5) * C - y) * 1.15) - w
      if (d < field[j * gw + i]) field[j * gw + i] = d
    }
}
export function paint(mask, places, hub, paths) {
  const field = new Float32Array(gw * gh).fill(99)
  for (const path of paths.values())
    path.forEach(([x, y], i) => {
      stamp(field, x, y, 5.5)
      const next = path[i + 1]
      if (next) stamp(field, (x + next[0]) / 2, (y + next[1]) / 2, 5.5)
    })
  for (const p of places) for (let x = -p.box.w / 2 + 4; x <= p.box.w / 2 - 4; x += 8) stamp(field, p.x + x, p.y, 6)
  const paved = new Uint8Array(gw * gh)
  for (let q = 0; q < gw * gh; q++) {
    const x = q % gw,
      y = (q / gw) | 0
    paved[q] = field[q] + (mask[q] ? (noise((x * C) / 13, (y * C) / 13) - 0.5) * 5 : -2.5) < 0 ? 1 : 0
  }
  const [small, ctx] = canvas(gw, gh)
  const image = ctx.createImageData(gw, gh)
  const land = (i, j) => i < 0 || j < 0 || i >= gw || j >= gh || mask[j * gw + i] > 0
  const road = (i, j) => i >= 0 && j >= 0 && i < gw && j < gh && paved[j * gw + i] === 1
  const ring = (i, j, r, f) => f(i + r, j) || f(i - r, j) || f(i, j + r) || f(i, j - r)
  const sea = (i, j) => !land(i, j)
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const q = j * gw + i,
        h = hash(i, j),
        x = i * C,
        y = j * C
      let c
      if (mask[q]) {
        if (paved[q]) c = TONE.road[!road(i, j + 1) ? 3 : h < 0.22 ? 0 : h > 0.8 ? 2 : 1]
        else if (ring(i, j, 1, sea)) c = TONE.sand[h < 0.5 ? 0 : 1]
        else {
          const n = noise(x / 58, y / 44) * 3.2 + (h < 0.2 ? -0.9 : h > 0.82 ? 0.9 : 0)
          c = TONE[mask[q]][Math.max(0, Math.min(3, Math.round(n - 0.1)))]
        }
      } else if (paved[q]) {
        const inner = road(i - 1, j) && road(i + 1, j) && road(i, j - 1) && road(i, j + 1)
        c = inner ? TONE.plank[(i + j) & 1] : TONE.plank[2]
      } else if (road(i, j - 1)) c = TONE.sea[3]
      else if (land(i, j - 1)) c = TONE.cliff[h < 0.5 ? 0 : 1]
      else if (ring(i, j, 1, land) || land(i, j - 2)) c = TONE.sea[0]
      else if (ring(i, j, 2, land) || ring(i, j, 3, land)) c = TONE.sea[1]
      else c = TONE.sea[noise(x / 40, y / 16) > 0.62 ? 3 : 2]
      image.data.set([...c, 255], q * 4)
    }
  ctx.putImageData(image, 0, 0)
  const near = (x, y) => field[Math.min(gh - 1, Math.max(0, (y / C) | 0)) * gw + Math.min(gw - 1, Math.max(0, (x / C) | 0))]
  const free = (x, y, gap) =>
    [[0, 0], [gap, 0], [-gap, 0], [0, gap], [0, -gap]].every(([a, b]) => dry(mask, x + a, y + b)) &&
    near(x, y) > 5

  const [day, pen] = canvas(W, H)
  pen.drawImage(small, 0, 0, W, H)
  const dot = (x, y, w, h, color) => ((pen.fillStyle = color), pen.fillRect(x, y, w, h))
  // The square is wide enough for whatever stands on it.
  const wide = hub && Math.max(92, Math.round(hub.box.w / 4 + 12) * 2),
    deep = Math.round(wide * 0.24) * 2
  if (hub) square(dot, hub, wide, deep)
  for (let i = 0; i < 1700; i++) {
    const x = ((hash(i, 11) * gw) | 0) * C,
      y = ((hash(i, 23) * gh) | 0) * C,
      q = hash(i, 37)
    if (!free(x, y, 8) || (hub && Math.hypot((x - hub.x) / (wide + 18), (y - hub.y) / (deep + 14)) < 1)) continue
    if (q < 0.74) dot(x, y - 2, 2, 4, '#58793a'), dot(x + 4, y - 2, 2, 4, '#58793a'), dot(x + 2, y, 2, 2, '#58793a')
    else if (noise(x / 30, y / 30 + 9) > 0.52) {
      const c = ['#c3aeea', '#fbf8ea', '#f6be5e', '#f08a78'][((x / 40 + y / 40) | 0) & 3]
      dot(x, y, 6, 2, c), dot(x + 2, y - 2, 2, 6, c), dot(x + 2, y, 2, 2, '#e8a030')
    } else if (q > 0.97) dot(x, y, 8, 4, '#a9aa9c'), dot(x + 2, y - 2, 4, 2, '#cfcfc2'), dot(x, y + 4, 8, 2, '#5d7c3c')
  }
  let dim
  return { day, get night() { return (dim ??= nightOf(day)) }, near, free }
}
function square(dot, hub, wide, deep) {
  const X = hub.x & ~1,
    Y = (hub.y - 4) & ~1
  for (let j = -deep; j < deep; j += 2)
    for (let i = -wide; i < wide; i += 2) {
      const a = (i + 1) / (wide - 1),
        b = (j + 1) / (deep - 2),
        r = Math.hypot(a, b)
      if (r > 1) continue
      const wedge = Math.floor((Math.atan2(b, a) / Math.PI / 2 + 1) * 40),
        band = Math.floor(r * 9),
        h = hash(wedge + (band & 1), band * 7)
      dot(X + i, Y + j, 2, 2, r > 0.95 ? '#a89c80' : r > 0.7 && r < 0.8 ? (wedge & 1 ? '#2f8a88' : '#45a8a0') : h < 0.3 ? '#efe8d6' : h > 0.74 ? '#cdc2a8' : '#dfd6c0')
    }
}
// Woods keep clear of roads, water and buildings, and close up again after a move.
let stock, pots
export function woods(mask, places, hub, ground) {
  stock ??= trees()
  const out = []
  for (let i = 0; i < 2600 && out.length < 230; i++) {
    const x = Math.round((hash(i, 41) * (W - 40) + 20) / 2) * 2,
      y = Math.round((hash(i, 53) * (H - 50) + 44) / 2) * 2
    if (noise(x / 52 + 7, y / 44 + 3) < 0.48 || !ground.free(x, y, 10) || ground.near(x, y) < 10) continue
    if (hub && Math.hypot((x - hub.x) / 112, (y - 16 - hub.y) / 74) < 1) continue
    // Never in front of a facade.
    if (places.some((p) => Math.abs(x - p.x) < p.box.w / 2 + 24 && y > p.y - p.box.body * 0.5 && y < p.y + 48)) continue
    if (out.some((t) => Math.hypot(t.x - x, (t.y - y) * 1.6) < 17)) continue
    out.push({ x, y, art: stock[(hash(i, 67) * stock.length) | 0] })
  }
  return out
}
export const pot = (n) => (pots ??= flowers())[n % 4]
export const ramps = GREENS
