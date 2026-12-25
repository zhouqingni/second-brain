// The pixel brush. Everything in the town is drawn here from data, there are no images.
// One unit is one pixel at 1x. Ground cells are 4 units, buildings, trees and people 2 units.

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const rgb = channels
export function mix(a, b, t) {
  const to = channels(b)
  return (
    '#' +
    channels(a)
      .map((v, i) =>
        Math.round(v + (to[i] - v) * t)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  )
}
export const dark = (c, t = 0.34) => mix(c, '#29284a', t)
export const light = (c, t = 0.3) => mix(c, '#fff7dc', t)

// Fixed noise. The same town looks the same every time it is opened.
export function hash(x, y) {
  let n = (x * 374761393 + y * 668265263) | 0
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
export function noise(x, y) {
  const X = Math.floor(x),
    Y = Math.floor(y)
  const ease = (t) => t * t * (3 - 2 * t)
  const f = ease(x - X),
    g = ease(y - Y)
  const a = hash(X, Y),
    b = hash(X + 1, Y),
    c = hash(X, Y + 1),
    d = hash(X + 1, Y + 1)
  return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g
}

export function canvas(w, h, reads = false) {
  const node = document.createElement('canvas')
  node.width = w
  node.height = h
  const ctx = node.getContext('2d', { willReadFrequently: reads })
  ctx.imageSmoothingEnabled = false
  return [node, ctx]
}
export function nightOf(day, glow) {
  const [node, ctx] = canvas(day.width, day.height)
  ctx.drawImage(day, 0, 0)
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = '#5a68a6'
  ctx.fillRect(0, 0, node.width, node.height)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(day, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  if (glow) ctx.drawImage(glow, 0, 0)
  return node
}

const SHADE = 'rgba(30,34,60,.26)'
// Light comes from the upper left. `glow` holds what stays lit at night.
export class Pen {
  constructor(ctx, glow) {
    this.ctx = ctx
    this.glow = glow
  }
  rect(x, y, w, h, color) {
    this.ctx.fillStyle = color
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
    return this
  }
  lit(x, y, w, h, color = '#ffd47a') {
    if (!this.glow) return this
    this.glow.fillStyle = color
    this.glow.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
    return this
  }
  frame(x, y, w, h, color, t = 2) {
    this.rect(x, y, w, t, color).rect(x, y + h - t, w, t, color)
    return this.rect(x, y, t, h, color).rect(x + w - t, y, t, h, color)
  }
  poly(points, color) {
    this.ctx.fillStyle = color
    const ys = points.map((p) => p[1])
    for (let y = Math.ceil(Math.min(...ys) - 0.5); y <= Math.max(...ys) - 0.5; y++) {
      const at = y + 0.5
      const cuts = []
      points.forEach((p, i) => {
        const q = points[(i + 1) % points.length]
        if (p[1] <= at !== q[1] <= at) cuts.push(p[0] + ((at - p[1]) / (q[1] - p[1])) * (q[0] - p[0]))
      })
      cuts.sort((a, b) => a - b)
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const from = Math.round(cuts[i]),
          to = Math.round(cuts[i + 1])
        if (to > from) this.ctx.fillRect(from, y, to - from, 1)
      }
    }
    return this
  }
  line(x0, y0, x1, y1, color, t = 2) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    for (let i = 0; i <= n; i++) this.rect(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, t, t, color)
    return this
  }
  bitmap(x, y, rows, colors, scale = 2, lit = false) {
    rows.forEach((row, j) =>
      [...row].forEach((key, i) => {
        if (!colors[key]) return
        this.rect(x + i * scale, y + j * scale, scale, scale, colors[key])
        if (lit) this.lit(x + i * scale, y + j * scale, scale, scale, colors[key])
      })
    )
    return this
  }
  wall(x, y, w, h, color, texture) {
    this.rect(x, y, w, h, color)
    const seam = dark(color, 0.11)
    if (texture === 'siding') for (let j = 6; j < h; j += 6) this.rect(x, y + j, w, 2, seam)
    if (texture === 'panel') for (let i = 8; i < w; i += 8) this.rect(x + i, y, 2, h, seam)
    if (texture === 'glass')
      for (let j = 0; j < h; j += 10)
        for (let i = 0; i < w; i += 10) this.rect(x + i, y + j, Math.min(8, w - i), Math.min(8, h - j), light(color, hash(i, j) * 0.4))
    if (texture === 'brick')
      for (let j = 0; j < h; j += 6) {
        this.rect(x, y + j + 4, w, 2, seam)
        for (let i = (j / 6) % 2 ? 4 : 10; i < w; i += 12) this.rect(x + i, y + j, 2, 4, seam)
      }
    this.rect(x, y, 2, h, light(color, 0.4)).rect(x + w - 2, y, 2, h, dark(color, 0.2))
    return this.rect(x, y + h - 4, w, 4, dark(color, 0.38))
  }
  window(x, y, w, h, { glass = '#7fb2bd', frame = '#eef1ec', panes = 0, arch = false } = {}) {
    this.rect(x - 2, y - 2, w + 4, h + 4, frame).rect(x, y, w, h, glass)
    this.rect(x, y, w, 2, dark(glass, 0.3)).rect(x, y + h - 4, 2, 2, light(glass, 0.55))
    this.rect(x + 2, y + h - 6, 2, 2, light(glass, 0.55)).lit(x, y, w, h)
    const n = panes || (w > 18 ? Math.round(w / 10) : 1)
    for (let i = 1; i < n; i++) {
      const at = x + (Math.round((w * i) / n / 2) * 2 - 1)
      this.rect(at, y, 2, h, frame).lit(at, y, 2, h, '#7d6f6a')
    }
    if (arch) this.rect(x + 2, y - 6, w - 4, 4, frame).rect(x + 2, y - 4, w - 4, 4, glass).lit(x + 2, y - 4, w - 4, 4)
    return this.rect(x - 2, y + h + 2, w + 4, 2, SHADE)
  }
  door(x, y, w, h, color = '#7a5439', type = 'wood') {
    if (type === 'shutter') {
      this.rect(x - 2, y - 4, w + 4, h + 4, dark(color, 0.4)).rect(x, y, w, h, color)
      for (let j = 4; j < h; j += 6) this.rect(x, y + j, w, 2, dark(color, 0.17))
      return this.rect(x, y, 2, h, light(color, 0.4))
    }
    this.rect(x - 2, y - 2, w + 4, h + 2, type === 'glass' ? '#e6ebe6' : light(color, 0.55))
    if (type === 'arch') this.rect(x, y - 6, w, 4, light(color, 0.55)).rect(x + 2, y - 4, w - 4, 4, color)
    this.rect(x, y, w, h, color)
    if (type === 'glass') {
      this.rect(x + 2, y + 2, w - 4, h - 2, '#8fc0c8').rect(x + 2, y + 2, 2, h - 6, '#c8e2e2')
      this.lit(x + 2, y + 2, w - 4, h - 2, '#ffdf94')
      return this.rect(x + (w >> 1) - 1, y, 2, h, color).lit(x + (w >> 1) - 1, y, 2, h, '#7d6f6a')
    }
    return this.rect(x, y, 2, h, light(color)).rect(x + w - 4, y + (h >> 1), 2, 2, '#e8d28a')
  }
  slope(x, y, w, h, color, inset = 0) {
    for (let j = 0; j < h; j += 2) {
      const cut = Math.round((inset * (1 - j / h)) / 2) * 2
      const tone = j < 2 ? light(color, 0.35) : j >= h - 2 ? dark(color, 0.34) : j % 8 === 6 ? dark(color, 0.15) : color
      this.rect(x + cut, y + j, w - cut * 2, 2, tone)
    }
    return this.rect(x, y + h, w, 2, SHADE)
  }
  gable(x, y, w, h, wall, roof) {
    const m = x + w / 2,
      rise = h / (w / 2),
      out = 6,
      t = 6
    this.poly([[x, y + h], [x + w, y + h], [m, y]], wall)
    const eave = y + h + out * rise
    this.poly([[x - out, eave], [m, y], [m, y - t], [x - out, eave - t]], light(roof, 0.16))
    return this.poly([[x + w + out, eave], [m, y], [m, y - t], [x + w + out, eave - t]], dark(roof, 0.16))
  }
  flat(x, y, w, h, color) {
    this.rect(x, y, w, h, color).rect(x, y, w, 2, light(color, 0.45))
    return this.rect(x, y + h - 2, w, 2, dark(color, 0.35)).rect(x, y + h, w, 2, SHADE)
  }
  bush(x, y, w, color = '#6f9558') {
    for (let i = 0; i < w; i += 4) {
      const t = (i >> 2) % 2 ? 6 : 8
      this.rect(x + i, y - t, 4, t, color).rect(x + i, y - t, 4, 2, light(color, 0.3))
      this.rect(x + i, y - 2, 4, 2, dark(color, 0.3))
    }
    return this
  }
}

// Snap a drawing to 2-unit blocks. Every block has one color and the silhouette one dark edge.
export function chunk(source, edge = true) {
  const { width: w, height: h } = source
  const from = source.getContext('2d').getImageData(0, 0, w, h).data
  const [node, ctx] = canvas(w, h, true)
  const image = ctx.createImageData(w, h)
  const bw = w >> 1,
    bh = h >> 1
  const cells = new Array(bw * bh).fill(null)
  for (let j = 0; j < bh; j++)
    for (let i = 0; i < bw; i++) {
      const votes = new Map()
      let solid = 0
      for (let k = 0; k < 4; k++) {
        const q = ((j * 2 + (k >> 1)) * w + i * 2 + (k & 1)) * 4
        if (from[q + 3] < 128) continue
        solid++
        const color = (from[q] << 16) | (from[q + 1] << 8) | from[q + 2]
        votes.set(color, (votes.get(color) || 0) + 1)
      }
      if (solid > 1) cells[j * bw + i] = [...votes].sort((a, b) => b[1] - a[1])[0][0]
    }
  const at = (i, j) => (i < 0 || j < 0 || i >= bw || j >= bh ? null : cells[j * bw + i])
  for (let j = 0; j < bh; j++)
    for (let i = 0; i < bw; i++) {
      let color = at(i, j)
      const rim = color === null
      if (rim && edge) color = at(i - 1, j) ?? at(i + 1, j) ?? at(i, j - 1) ?? at(i, j + 1)
      if (color === null) continue
      const tone = [color >> 16, (color >> 8) & 255, color & 255]
      const out = rim ? tone.map((v, n) => Math.round(v * 0.28 + [38, 34, 52][n] * 0.72)) : tone
      for (let k = 0; k < 4; k++) {
        const q = ((j * 2 + (k >> 1)) * w + i * 2 + (k & 1)) * 4
        image.data[q] = out[0]
        image.data[q + 1] = out[1]
        image.data[q + 2] = out[2]
        image.data[q + 3] = 255
      }
    }
  ctx.putImageData(image, 0, 0)
  return node
}
export function sprite(w, h, draw, { edge = true, after } = {}) {
  const [day, ctx] = canvas(w, h, true),
    [glow, lit] = canvas(w, h, true)
  draw(new Pen(ctx, lit))
  const blocks = chunk(day, edge)
  const lights = chunk(glow, false)
  if (after) after(new Pen(blocks.getContext('2d'), lights.getContext('2d')))
  let night
  return {
    w,
    h,
    day: blocks,
    get night() {
      return (night ??= nightOf(blocks, lights))
    },
  }
}

// System lettering, cut to hard pixels so that signs need no bundled font.
const letters = new Map()
const FACE = "'Fusion Pixel 12px Proportional SC','Microsoft YaHei UI','PingFang SC','Noto Sans CJK SC',sans-serif"
export function lettering(text, size = 12) {
  const key = size + text
  if (letters.has(key)) return letters.get(key)
  const [probe, measure] = canvas(1, 1)
  measure.font = `600 ${size}px ${FACE}`
  const w = Math.max(1, Math.ceil(measure.measureText(text).width) + 2)
  probe.width = w
  probe.height = size + 4
  const ctx = probe.getContext('2d', { willReadFrequently: true })
  ctx.font = `600 ${size}px ${FACE}`
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 1, size / 2 + 2)
  const { data } = ctx.getImageData(0, 0, w, probe.height)
  const dots = []
  let top = 99,
    bottom = 0
  for (let y = 0; y < probe.height; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 118) {
        dots.push([x, y])
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
  const result = { w, h: dots.length ? bottom - top + 1 : 0, dots: dots.map(([x, y]) => [x, y - top]) }
  if (letters.size > 300) letters.clear()
  letters.set(key, result)
  return result
}
export function write(pen, text, x, y, color, size = 12) {
  const { dots } = lettering(text, size)
  for (const [i, j] of dots) pen.rect(x + i, y + j, 1, 1, color).lit(x + i, y + j, 1, 1, light(color, 0.2))
}

/* Buildings: a plan is data, never code */
const EXTRA = {
  chimney: { top: 14 },
  flag: { top: 26 },
  antenna: { top: 24 },
  cross: { top: 22 },
  clock: {},
  awning: {},
  lamp: { side: 14 },
  tree: { side: 30 },
  bush: {},
  boxes: { side: 24 },
  bench: { side: 24 },
  bike: { side: 28 },
  letterbox: { side: 16 },
  books: { side: 22 },
  papers: { side: 20 },
  reeds: { side: 20 },
  car: { side: 48 },
}
const even = (n) => Math.round(n / 2) * 2

// The hub is where the chosen models stand together: up to four in front, four on the steps behind.
let models = {}
export const useModels = (list) => (models = list || {})
export const modelOf = (id) => (Object.hasOwn(models, id) ? models[id] : undefined)
export const mascot = (id) => {
  const { rows, colors } = models[id]
  return sprite(32, rows.length * 2 + 4, (p) => p.bitmap(2, 2, rows, colors))
}
const BOOTH = 34,
  CORE = 80
const crew = (plan) => (plan.models || []).filter((id) => models[id]).slice(0, 8)
const wings = (plan) => Math.max(1, Math.ceil(Math.min(4, crew(plan).length) / 2))
function drum(p, x, y, w, h, color) {
  for (let i = 0; i < w; i += 2) {
    const f = i / w
    const drop = even(Math.sqrt(1 - ((i + 1 - w / 2) / (w / 2)) ** 2) * w * 0.07)
    const tone = f < 0.12 ? dark(color, 0.08) : f < 0.36 ? light(color, 0.45) : f < 0.66 ? color : f < 0.86 ? dark(color, 0.12) : dark(color, 0.26)
    p.rect(x + i, y, 2, h + drop - 4, tone).rect(x + i, y + h + drop - 4, 2, 4, dark(tone, 0.3))
  }
}
function hub(p, plan, box) {
  const X = box.w / 2,
    Y = box.body,
    stone = plan.wall || '#eae5d6',
    roof = plan.roof?.color || '#2f8a88',
    cap = '#d97a4c'
  const list = crew(plan),
    cols = wings(plan)
  const spot = (n) => {
    const side = n % 2 ? 1 : -1,
      col = Math.floor((n % 4) / 2)
    return { x: X + side * (CORE / 2 + BOOTH * (col + 0.5)), back: n > 3 }
  }
  const stand = (id, { x, back }) => {
    const { rows, colors, color } = models[id]
    const high = back ? 42 : 8
    p.rect(x - 16, Y - high, 32, high, stone).rect(x - 16, Y - high, 32, 2, light(stone, 0.5))
    p.rect(x - 16, Y - high + 2, 32, 4, color).rect(x + 14, Y - high, 2, high, dark(stone, 0.22))
    if (!back) p.rect(x - 16, Y - 2, 32, 2, dark(stone, 0.34))
    p.bitmap(x - 14, Y - high - rows.length * 2, rows, colors, 2, true)
    if (back) p.lit(x - 16, Y - high + 2, 32, 4, light(color, 0.3))
  }
  list.forEach((id, n) => n > 3 && stand(id, spot(n)))

  // A round clock tower in three steps.
  const windows = (x, y, w, n, h) => {
    for (let i = 0; i < n; i++) p.rect(even(x + (w * (i + 0.5)) / n) - 2, y, 4, h, '#6fa7ae').rect(even(x + (w * (i + 0.5)) / n) - 2, y, 4, 2, '#4d7f88').lit(even(x + (w * (i + 0.5)) / n) - 2, y, 4, h)
  }
  p.rect(X - 14, Y - 112, 28, 38, stone).rect(X + 8, Y - 112, 6, 38, dark(stone, 0.18)).rect(X - 14, Y - 112, 2, 38, light(stone, 0.5))
  p.rect(X - 16, Y - 114, 32, 4, cap).rect(X - 16, Y - 114, 32, 2, light(cap, 0.35))
  p.poly([[X - 16, Y - 114], [X, Y - 114], [X, Y - 132]], light(cap, 0.1)).poly([[X, Y - 114], [X + 16, Y - 114], [X, Y - 132]], dark(cap, 0.2))
  p.rect(X - 1, Y - 140, 2, 10, '#5a6670').rect(X + 1, Y - 140, 10, 6, roof)
  p.rect(X - 8, Y - 104, 16, 20, '#2c3338').rect(X - 10, Y - 102, 20, 16, '#2c3338')
  p.rect(X - 6, Y - 102, 12, 16, '#fffbe9').rect(X - 8, Y - 100, 16, 12, '#fffbe9').lit(X - 6, Y - 102, 12, 16, '#fff0b8').lit(X - 8, Y - 100, 16, 12, '#fff0b8')
  p.rect(X - 2, Y - 100, 2, 8, '#2c3338').rect(X - 2, Y - 94, 6, 2, '#2c3338').lit(X - 2, Y - 100, 2, 8, '#2c3338').lit(X - 2, Y - 94, 6, 2, '#2c3338')
  drum(p, X - 26, Y - 78, 52, 32, stone)
  windows(X - 22, Y - 68, 44, 5, 14)
  p.rect(X - 28, Y - 80, 56, 4, roof).rect(X - 28, Y - 80, 56, 2, light(roof, 0.35)).rect(X - 24, Y - 84, 48, 4, dark(roof, 0.12))
  drum(p, X - 38, Y - 48, 76, 44, stone)
  p.rect(X - 40, Y - 50, 80, 4, roof).rect(X - 40, Y - 50, 80, 2, light(roof, 0.35)).rect(X - 34, Y - 54, 68, 4, dark(roof, 0.12))
  windows(X - 34, Y - 22, 22, 2, 14)
  windows(X + 12, Y - 22, 22, 2, 14)
  p.door(X - 10, Y - 20, 20, 20, '#4a5f6a', 'glass')
  p.rect(X - 16, Y, 32, 2, dark(stone, 0.2))

  list.forEach((id, n) => n < 4 && stand(id, spot(n)))
  for (let n = list.length; n < cols * 2; n++) p.bush(spot(n).x - 12, Y, 24)
}
function fountain(p, box) {
  const X = box.w / 2,
    Y = box.body
  const stone = '#dcd6c4'
  const oval = (cy, rx, ry, color) => {
    for (let j = -ry; j < ry; j += 2) {
      const half = even(rx * Math.sqrt(1 - ((j + 1) / ry) ** 2))
      p.rect(X - half, cy + j, half * 2, 2, color)
    }
  }
  oval(Y - 10, 34, 12, dark(stone, 0.32))
  oval(Y - 14, 34, 12, stone)
  oval(Y - 14, 30, 10, dark(stone, 0.22))
  oval(Y - 13, 28, 8, '#4fa0ac')
  for (const [x, y, w] of [[-20, -14, 8], [8, -18, 10], [-6, -8, 12], [14, -10, 6]]) p.rect(X + x, Y + y, w, 2, '#a7dbde')
  p.rect(X - 4, Y - 34, 8, 22, stone).rect(X + 2, Y - 34, 2, 22, dark(stone, 0.25)).rect(X - 8, Y - 14, 16, 4, dark(stone, 0.14))
  p.rect(X - 14, Y - 36, 28, 4, stone).rect(X - 14, Y - 38, 28, 2, light(stone, 0.5)).rect(X - 10, Y - 32, 20, 2, dark(stone, 0.25)).rect(X - 12, Y - 38, 24, 2, '#7cc4cb')
}
// The water is drawn live over the basin. `rise` is 1 at rest and higher for a splash.
export function spray(ctx, x, y, t, rise = 1) {
  const jet = 12 * rise
  for (let n = 0; n < 34; n++) {
    const f = (t * 0.85 + hash(n, 3)) % 1
    const lean = (n % 2 ? 1 : -1) * (3 + hash(n, 5) * 21) * Math.min(1.25, rise)
    const px = Math.round((x + lean * f) / 2) * 2,
      py = Math.round((y - 38 - Math.sin(Math.min(1, f * 1.7) * Math.PI) * jet + Math.max(0, f - 0.35) * 42) / 2) * 2
    if (py > y - 8) continue
    ctx.fillStyle = f < 0.4 ? '#f2fcfb' : n % 3 ? '#bfe8e8' : '#8fd0d6'
    ctx.fillRect(px, py, 2, f > 0.35 ? 4 : 2)
  }
  ctx.fillStyle = '#e4f7f5'
  ctx.fillRect(x - 1, y - 38 - Math.round(jet * 0.6), 2, Math.round(jet * 0.6))
}
const SCENES = {
  hub: { size: (plan) => ({ w: CORE + BOOTH * 2 * wings(plan), h: 114, crown: 28 }), draw: hub },
  fountain: { size: () => ({ w: 68, h: 40, crown: 14 }), draw: (p, plan, box) => fountain(p, box) },
}

// Measure first. The drawing, the click area and the ground all use this box.
export function layout(plan) {
  const scene = SCENES[plan.scene]
  if (scene) {
    const { w, h, crown } = scene.size(plan)
    return { w, floors: 1, storey: 0, roof: {}, rise: 0, sign: null, band: 0, extras: [], crown, body: h, left: 6, right: 6, h: h + crown }
  }
  const w = even(plan.w || 96)
  const floors = plan.floors ?? 1
  const storey = even(plan.storey || 28)
  const roof = { type: 'flat', color: '#5a6670', ...plan.roof }
  const roofH =
    { none: 0, flat: 6, tent: 26, saw: 20, dome: even(w * 0.32), slope: 26, hip: 26, gable: even(w * 0.3) }[roof.type] ?? 6
  const rise = roof.type === 'none' ? 0 : even(roof.h || roofH)
  const sign = plan.sign?.text ? { at: 'wall', bg: '#fffbe9', fg: '#1f2a2a', ...plan.sign } : null
  const band = sign?.at === 'wall' ? 20 : 0
  const extras = (plan.extras || []).filter((e) => EXTRA[e])
  const crown = Math.max(0, ...extras.map((e) => EXTRA[e].top || 0), sign?.at === 'roof' ? 22 : 0, plan.headroom || 0)
  const parts = (plan.parts || []).length
  const body = plan.bare ? even(plan.h || 60) : rise + floors * storey + band
  let left = roof.type === 'gable' || roof.type === 'tent' ? 8 : 4,
    right = left
  extras
    .filter((e) => EXTRA[e].side)
    .forEach((e, n) => (n % 2 ? (left += EXTRA[e].side) : (right += EXTRA[e].side)))
  if (sign?.at === 'blade') left = Math.max(left, 24)
  if (parts) (left = Math.max(left, 8)), (right = Math.max(right, 8))
  return { w, floors, storey, roof, rise, sign, band, extras, crown, body, left, right, h: body + crown }
}

function roofing(p, box, wall) {
  const { w, rise, roof } = box,
    c = roof.color
  if (roof.type === 'gable') p.gable(0, 6, w, rise - 6, wall, c)
  else if (roof.type === 'slope') p.slope(-4, 0, w + 8, rise, c, 0)
  else if (roof.type === 'hip') p.slope(-4, 0, w + 8, rise, c, Math.min(w * 0.3, rise))
  else if (roof.type === 'flat') p.flat(-2, 0, w + 4, rise, c)
  else if (roof.type === 'dome')
    for (let j = 0; j < rise; j += 2) {
      const half = even((w / 2) * Math.sqrt(1 - (1 - (j + 1) / rise) ** 2))
      p.rect(w / 2 - half, j, half * 2, 2, j < 4 ? light(c, 0.35) : c)
      p.rect(w / 2 + even(half * 0.4), j, half - even(half * 0.4), 2, dark(c, 0.16))
    }
  else if (roof.type === 'saw') {
    const n = Math.max(2, Math.round(w / 32)),
      step = w / n
    for (let i = 0; i < n; i++) {
      const x = i * step
      p.poly([[x, rise], [x + step, rise], [x + step, 0]], c)
      p.line(x, rise - 2, x + step - 2, 0, light(c, 0.3))
      p.rect(x + step - 4, 4, 4, rise - 4, '#9fc6cc').lit(x + step - 4, 4, 4, rise - 4)
    }
  } else if (roof.type === 'tent') {
    p.poly([[-6, rise], [w * 0.22, 0], [w * 0.78, 0], [w + 6, rise]], c)
    p.poly([[w * 0.7, 0], [w * 0.78, 0], [w + 6, rise], [w * 0.86, rise]], dark(c, 0.14))
    for (let i = 1; i < 5; i++) p.line(-6 + ((w + 12) * i) / 5, rise - 2, w * 0.22 + (w * 0.56 * i) / 5, 0, dark(c, 0.1))
    p.rect(-6, rise, w + 12, 2, SHADE)
  }
}
function facade(p, plan, box) {
  const { w, floors, storey, rise, band } = box
  const wall = plan.wall || '#ecdcb8'
  const doors = { type: 'wood', n: 1, at: 0.5, ...plan.door }
  const win = { shape: 'square', n: 0, glass: '#7fb2bd', frame: '#eef1ec', ...plan.windows }
  const top = rise,
    ground = rise + floors * storey + band
  if (floors) p.wall(0, top, w, ground - top, wall, plan.texture)
  if (plan.base && floors) p.wall(0, ground - storey, w, storey, plan.base, plan.base_texture)
  roofing(p, box, plan.gable || wall)
  const wide = doors.type === 'shutter' ? 30 : doors.type === 'glass' ? 20 : 14
  const dw = Math.min(even(doors.w || wide), w - 8),
    dh = Math.min(even(doors.h || (doors.type === 'shutter' ? 24 : 20)), storey - 4)
  const spots = []
  if (doors.type !== 'none' && floors)
    for (let i = 0; i < doors.n; i++) {
      const center = doors.n > 1 ? (w * (i + 0.5)) / doors.n : 4 + dw / 2 + (w - 8 - dw) * doors.at
      const x = Math.max(4, Math.min(w - dw - 4, even(center - dw / 2)))
      spots.push([x - 6, x + dw + 6])
      p.door(x, ground - dh, dw, dh, doors.color || { wood: '#7a5439', arch: '#7a5439', glass: '#4a5f6a', shutter: '#c9d1ce' }[doors.type], doors.type)
    }
  if (win.shape !== 'none')
    for (let f = 0; f < floors; f++) {
      const base = f === floors - 1
      const y = top + f * storey + (base ? band : 0) + 6
      const h = win.shape === 'tall' || win.shape === 'arch' ? storey - 14 : win.shape === 'band' ? storey - 18 : Math.min(12, storey - 14)
      if (win.shape === 'band' && !base) {
        p.window(6, y + 2, w - 12, h, { ...win, panes: Math.round(w / 14) })
        continue
      }
      const size = win.shape === 'wide' ? 22 : win.shape === 'tall' || win.shape === 'arch' ? 8 : 12
      const n = win.n || Math.max(1, Math.floor(w / (size + 12)))
      for (let i = 0; i < n; i++) {
        const x = even((w * (i + 0.5)) / n - size / 2)
        if (base && spots.some(([a, b]) => x + size > a && x < b)) continue
        p.window(x, y + (win.shape === 'arch' ? 4 : 0), size, h, { ...win, arch: win.shape === 'arch' })
      }
    }
  return { ground, wall }
}
function dressing(p, box, ground) {
  const { w, rise, storey, floors } = box
  let l = -6,
    r = w + 6
  const ink = '#2c3338'
  box.extras.forEach((name) => {
    if (name === 'chimney') p.rect(w * 0.72, -12, 10, 18, '#a8644c').rect(w * 0.72 - 2, -14, 14, 4, '#7c4636')
    if (name === 'flag')
      p.rect(w / 2, -26, 2, 30, '#cfd5d2').rect(w / 2 + 2, -26, 18, 10, '#d9683a').rect(w / 2 + 2, -18, 18, 2, '#a94a26')
    if (name === 'antenna')
      p.rect(w * 0.3, -24, 2, 26, '#5a6670').rect(w * 0.3 - 6, -20, 14, 2, '#5a6670').rect(w * 0.3 - 4, -14, 10, 2, '#5a6670').rect(w * 0.3, -26, 2, 2, '#e2764a').lit(w * 0.3, -26, 2, 2, '#ff7a5a')
    if (name === 'cross') p.rect(w / 2 - 2, -22, 4, 22, '#f7f3e4').rect(w / 2 - 8, -16, 16, 4, '#f7f3e4').lit(w / 2 - 2, -22, 4, 22, '#fff0b8').lit(w / 2 - 8, -16, 16, 4, '#fff0b8')
    if (name === 'clock') {
      const y = floors > 1 ? rise + 4 : rise > 22 ? rise - 20 : -20
      p.rect(w / 2 - 10, y, 20, 18, ink).rect(w / 2 - 8, y + 2, 16, 14, '#fffbe9').lit(w / 2 - 8, y + 2, 16, 14, '#fff0b8')
      p.rect(w / 2 - 2, y + 4, 2, 6, ink).rect(w / 2 - 2, y + 8, 6, 2, ink).lit(w / 2 - 2, y + 4, 2, 6, ink).lit(w / 2 - 2, y + 8, 6, 2, ink)
    }
    if (name === 'awning') {
      const y = ground - Math.min(storey - 2, 26)
      for (let i = 0; i < w; i += 8) p.rect(i, y, 8, 8, (i / 8) % 2 ? '#fffbe9' : '#d9683a').rect(i, y + 6, 8, 2, (i / 8) % 2 ? '#d5cdb4' : '#a94a26')
    }
    if (name === 'bush') p.bush(2, ground, 16).bush(w - 18, ground, 16)
    if (!EXTRA[name].side) return
    const size = EXTRA[name].side
    const onRight = r - w <= -l
    const x = onRight ? r : l - size + 2
    if (onRight) r += size
    else l -= size
    const y = ground
    if (name === 'lamp') p.rect(x + 4, y - 34, 2, 34, '#4a5560').rect(x, y - 38, 10, 6, ink).rect(x + 2, y - 34, 6, 4, '#ffe9b0').lit(x + 2, y - 34, 6, 4, '#fff0b8')
    if (name === 'letterbox') p.rect(x + 2, y - 20, 12, 20, '#c4453a').rect(x + 2, y - 20, 12, 2, '#e88a7c').rect(x + 4, y - 14, 8, 2, ink).rect(x + 6, y - 10, 4, 4, '#fffbe9')
    if (name === 'boxes') for (const [i, j] of [[0, 0], [12, 0], [6, 10]]) p.rect(x + i, y - 10 - j, 10, 10, '#c4925a').rect(x + i, y - 10 - j, 10, 2, '#e0b57e').rect(x + i + 4, y - 10 - j, 2, 10, '#f0dfba')
    if (name === 'bench') p.rect(x, y - 10, 22, 4, '#a0724a').rect(x, y - 16, 22, 4, '#b98a5e').rect(x + 2, y - 6, 2, 6, '#5a4634').rect(x + 18, y - 6, 2, 6, '#5a4634')
    if (name === 'papers') for (let i = 0; i < 3; i++) p.rect(x, y - 8 - i * 6, 16, 6, i % 2 ? '#e4dcc4' : '#fffbe9').rect(x + 2, y - 6 - i * 6, 10, 2, '#7d8a90')
    if (name === 'books') ['#b4573f', '#43609a', '#dca63b', '#5d8250'].forEach((c, i) => p.rect(x + i * 4, y - 14 - (i % 2) * 2, 4, 14 + (i % 2) * 2, c))
    if (name === 'reeds') for (let i = 0; i < 5; i++) p.rect(x + i * 4, y - 16 - (i % 3) * 4, 2, 16 + (i % 3) * 4, '#7f9a4a').rect(x + i * 4, y - 20 - (i % 3) * 4, 2, 6, '#a0724a')
    if (name === 'bike') p.frame(x, y - 10, 10, 10, '#7d8a90').frame(x + 16, y - 10, 10, 10, '#7d8a90').line(x + 4, y - 6, x + 10, y - 14, '#2f8380').line(x + 10, y - 14, x + 20, y - 6, '#2f8380').rect(x + 18, y - 18, 6, 2, ink)
    if (name === 'car') p.rect(x, y - 14, 44, 10, '#43609a').rect(x + 8, y - 24, 26, 10, '#43609a').rect(x + 10, y - 22, 10, 8, '#9fc6cc').rect(x + 22, y - 22, 10, 8, '#9fc6cc').rect(x, y - 14, 44, 2, '#7f97c4').rect(x + 6, y - 6, 8, 6, ink).rect(x + 30, y - 6, 8, 6, ink).rect(x + 40, y - 12, 4, 4, '#ffe9b0').lit(x + 40, y - 12, 4, 4)
    if (name === 'tree') tree(p, x + 14, y, GREENS[0], 1, 2)
  })
}
const PARTS = {
  rect: (p, q) => p.rect(q.x, q.y, q.w, q.h, q.color),
  light: (p, q) => p.rect(q.x, q.y, q.w, q.h, q.color).lit(q.x, q.y, q.w, q.h, light(q.color, 0.2)),
  poly: (p, q) => p.poly(q.points, q.color),
  line: (p, q) => p.line(q.x, q.y, q.x2, q.y2, q.color),
  wall: (p, q) => p.wall(q.x, q.y, q.w, q.h, q.color, q.texture),
  window: (p, q) => p.window(q.x, q.y, q.w, q.h, { glass: q.color, frame: q.frame, panes: q.panes }),
  door: (p, q) => p.door(q.x, q.y, q.w, q.h, q.color, q.kind),
  gable: (p, q) => p.gable(q.x, q.y, q.w, q.h, q.color, q.roof || dark(q.color)),
  slope: (p, q) => p.slope(q.x, q.y, q.w, q.h, q.color, q.inset),
  flat: (p, q) => p.flat(q.x, q.y, q.w, q.h, q.color),
  bush: (p, q) => p.bush(q.x, q.y, q.w, q.color),
  bitmap: (p, q) => p.bitmap(q.x, q.y, q.rows, q.colors, q.scale || 2, q.lit),
}
export function resolve(plan = {}, templates = {}) {
  const { template, ...own } = plan
  const base = templates[template]?.plan || {}
  const merged = { ...base, ...own }
  for (const key of ['roof', 'door', 'windows', 'sign'])
    if (base[key] && own[key]) merged[key] = { ...base[key], ...own[key] }
  return merged
}
export function build(plan) {
  const box = layout(plan)
  const w = box.left + box.w + box.right + 4,
    h = box.h + 4
  const shift = (p) => [p.ctx, p.glow].forEach((c) => c.setTransform(1, 0, 0, 1, box.left + 2, box.crown + 2))
  let ground = box.body
  const result = sprite(
    w,
    h,
    (p) => {
      shift(p)
      if (SCENES[plan.scene]) return SCENES[plan.scene].draw(p, plan, box)
      if (!plan.bare) ({ ground } = facade(p, plan, box))
      for (const part of plan.parts || []) PARTS[part.type]?.(p, part)
      dressing(p, box, ground)
    },
    { after: (p) => (shift(p), signboard(p, plan, box)) }
  )
  return Object.assign(result, { box, ox: box.left + 2 + box.w / 2, oy: box.crown + 2 + box.body })
}
function signboard(p, plan, box) {
  for (const part of plan.parts || []) if (part.type === 'text') write(p, part.text, part.x, part.y, part.color, part.size)
  const { sign, w, rise, floors, storey } = box
  if (!sign) return
  const plate = (x, y, wide, high) =>
    p.rect(x - 2, y - 2, wide + 4, high + 4, '#2c3338').rect(x, y, wide, high, sign.bg).lit(x, y, wide, high, mix(sign.bg, '#4b4f86', 0.35))
  if (sign.at === 'blade') {
    const chars = [...sign.text].slice(0, 5)
    const y = rise + 2
    plate(-20, y, 14, chars.length * 13 + 3)
    chars.forEach((ch, i) => write(p, ch, -20 + ((14 - lettering(ch).w) >> 1), y + 2 + i * 13, sign.fg))
    return
  }
  let size = 12,
    text = sign.text
  if (lettering(text, size).w > w + 8) size = 10
  while (text.length > 2 && lettering(text, size).w > w + 12) text = text.slice(0, -1)
  const word = lettering(text, size)
  const wide = even(Math.max(word.w + 8, 24)),
    x = even((w - wide) / 2)
  const y = sign.at === 'roof' ? -18 : rise + (floors - 1) * storey + 3
  plate(x, y, wide, 14)
  write(p, text, x + ((wide - word.w) >> 1), y + ((14 - word.h) >> 1), sign.fg, size)
}

/* Trees, flowers and people */
export const GREENS = [
  ['#a9cc58', '#6f9f3c', '#4d7c33', '#35592c'],
  ['#fbd06a', '#eda63c', '#d17f2c', '#a65f2a'],
  ['#8fb277', '#5f8f5c', '#437350', '#335c48'],
]
const HEADS = [
  [3, 5, 7, 7, 7, 5],
  [3, 5, 5, 3],
  [1, 3, 3, 5, 5, 7, 5],
]
function tree(p, x, y, ramp, head, kind = 0) {
  const rows = HEADS[head],
    n = rows.length
  p.rect(x, y - 12, 4, 12, '#7a563c').rect(x + 2, y - 12, 2, 12, '#573d33')
  rows.forEach((w, j) => {
    for (let i = 0; i < w; i++) {
      const f = ((i + 0.5) / w) * 0.55 + ((j + 0.5) / n) * 0.6 + (hash(i + kind * 7, j + head * 5) - 0.5) * 0.34
      p.rect(x - (w >> 1) * 4 + i * 4, y - 8 - (n - j) * 4, 4, 4, ramp[f < 0.3 ? 0 : f < 0.58 ? 1 : f < 0.88 ? 2 : 3])
    }
  })
}
export const trees = () =>
  [
    [0, 0, 0],
    [0, 1, 0],
    [0, 2, 1],
    [1, 1, 1],
    [0, 0, 2],
    [2, 2, 3],
    [1, 0, 1],
  ].map(([ramp, head, kind]) => sprite(32, 44, (p) => tree(p, 14, 42, GREENS[ramp], head, kind)))
export const flowers = () =>
  ['#f08a78', '#fbf8ea', '#c3aeea', '#f6be5e'].map((c) =>
    sprite(14, 20, (p) => {
      p.rect(2, 12, 10, 6, '#b4673f').rect(2, 12, 10, 2, '#d98f62').rect(6, 6, 2, 6, '#58793a')
      p.rect(4, 2, 6, 2, c).rect(6, 0, 2, 6, c).rect(6, 2, 2, 2, '#e8a030').rect(4, 8, 2, 2, '#6f9f3c').rect(8, 8, 2, 2, '#6f9f3c')
    }, { edge: false })
  )
const FOLK = ['  hhhhhh  ', ' hhhhhhhh ', ' ffffffff ', ' fkffffkf ', ' ffffffff ', ' cccccccc ', 'fccccccccf', ' cccccccc ', '  pp  pp  ', '  pp  pp  ']
export const folk = () =>
  [
    { h: '#d9683a', c: '#2f8380' },
    { h: '#43609a', c: '#dca63b' },
    { h: '#5d8250', c: '#8a5273' },
  ].map((look) => sprite(24, 22, (p) => p.bitmap(2, 0, FOLK, { f: '#f3cfa4', k: '#2c2422', p: '#4a4a5c', ...look })))
