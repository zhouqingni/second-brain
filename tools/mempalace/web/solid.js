// A pen for solid shapes seen from a corner, after dark.
// u runs down-right, v down-left and z up, so x = u - v and y = (u + v) / 2 - z on the page.
// Everything is lit from inside: `glow` collects the light a drawing gives off, drawn on a second sheet.
import { hash, mix } from './pixel.js'

const TAU = Math.PI * 2
export const shade = (c, t) => mix(c, '#1d1840', t)
export const tint = (c, t) => mix(c, '#fff4e0', t)
export const dusk = (c) => mix(c, '#6d62a8', 0.2)
export const LIT = '#fff1c9'
const UNLIT = '#555c8c'
export const ROUND = "'Hiragino Maru Gothic ProN','Yuanti SC','PingFang SC','Microsoft YaHei UI','Noto Sans CJK SC',sans-serif"

export function sheet(w, h) {
  const node = document.createElement('canvas')
  node.width = Math.max(1, Math.ceil(w))
  node.height = Math.max(1, Math.ceil(h))
  return [node, node.getContext('2d')]
}

export class Solid {
  constructor(ctx, x, y, scale = 1) {
    this.ctx = ctx
    this.x = x
    this.y = y
    this.scale = scale
    this.lights = []
  }
  at(u, v, z = 0) {
    return [this.x + u - v, this.y + (u + v) / 2 - z]
  }
  glow([x, y], r, power = 1, color = '255,200,128') {
    this.lights.push({ x, y, r, power, color })
    return this
  }

  /* Flat shapes, in page coordinates */
  poly(points, color) {
    const { ctx } = this
    ctx.beginPath()
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    return this
  }
  oval(x, y, rx, ry, color) {
    const { ctx } = this
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU)
    ctx.fillStyle = color
    ctx.fill()
    return this
  }
  line(points, color, width = 1.4) {
    const { ctx } = this
    ctx.beginPath()
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.stroke()
    return this
  }
  ball(x, y, r, [base, high, low]) {
    const { ctx } = this
    this.oval(x, y, r, r, low)
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.clip()
    this.oval(x - r * 0.1, y - r * 0.13, r * 0.94, r * 0.94, base)
    this.oval(x - r * 0.3, y - r * 0.36, r * 0.5, r * 0.48, high)
    ctx.restore()
    return this
  }
  star(x, y, r, color = '#fff6d6') {
    const points = []
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5,
        q = i % 2 ? r * 0.5 : r
      points.push([x + Math.cos(a) * q, y + Math.sin(a) * q])
    }
    return this.poly(points, color).line([...points, points[0]], color, r * 0.22)
  }

  /* Solids. A wall gets darker towards the ground, the right side is always in shade. */
  falling(y0, y1, from, to) {
    const g = this.ctx.createLinearGradient(0, y0, 0, y1)
    g.addColorStop(0, from)
    g.addColorStop(1, to)
    return g
  }
  left(u, v, z, w, h, color) {
    const p = [this.at(u, v, z), this.at(u + w, v, z), this.at(u + w, v, z - h), this.at(u, v, z - h)]
    return this.poly(p, this.falling(p[0][1], p[2][1], color, shade(color, 0.13)))
  }
  right(u, v, z, w, h, color) {
    const p = [this.at(u, v, z), this.at(u, v - w, z), this.at(u, v - w, z - h), this.at(u, v, z - h)]
    return this.poly(p, this.falling(p[1][1], p[3][1], color, shade(color, 0.16)))
  }
  top(u, v, z, w, d, color) {
    return this.poly([this.at(u, v, z), this.at(u + w, v, z), this.at(u + w, v + d, z), this.at(u, v + d, z)], color)
  }
  box(u, v, w, d, z, h, color, lid) {
    const c = dusk(color)
    this.left(u, v + d, z + h, w, h, c).right(u + w, v + d, z + h, d, h, shade(c, 0.2))
    return this.top(u, v, z + h, w, d, lid ? dusk(lid) : tint(c, 0.18))
  }
  flat(u, v, w, d, z, color, out = 2, h = 3) {
    this.box(u - out, v - out, w + out * 2, d + out * 2, z, h, color)
    return this.top(u + 1, v + 1, z + h, w - 2, d - 2, shade(dusk(color), 0.22))
  }
  // Ridge from front to back: the triangle faces the street.
  gable(u, v, w, d, z, h, color, wall, out = 3.6) {
    const c = dusk(color),
      m = u + w / 2,
      drop = (out * h) / (w / 2),
      t = 2.4
    const l = u - out,
      r = u + w + out,
      f = v + d + out,
      b = v - out
    this.poly([this.at(u, v + d, z), this.at(u + w, v + d, z), this.at(m, v + d, z + h)], dusk(wall))
    this.poly([this.at(m, b, z + h + t), this.at(m, f, z + h + t), this.at(l, f, z - drop + t), this.at(l, b, z - drop + t)], tint(c, 0.2))
    const p = [this.at(m, b, z + h + t), this.at(m, f, z + h + t), this.at(r, f, z - drop + t), this.at(r, b, z - drop + t)]
    this.poly(p, this.falling(p[0][1], p[2][1], c, shade(c, 0.2)))
    this.poly([p[1], p[2], this.at(r, f, z - drop), this.at(m, f, z + h), this.at(l, f, z - drop), this.at(l, f, z - drop + t)], shade(c, 0.16))
    return this.poly([p[2], p[3], this.at(r, b, z - drop), this.at(r, f, z - drop)], shade(c, 0.34))
  }
  // Ridge along the street: the slope faces it.
  slope(u, v, w, d, z, h, color, wall, out = 3.6) {
    const c = dusk(color),
      m = v + d / 2,
      drop = (out * h) / (d / 2),
      t = 2.4
    const l = u - out,
      r = u + w + out,
      f = v + d + out,
      b = v - out
    this.poly([this.at(u + w, v + d, z), this.at(u + w, v, z), this.at(u + w, m, z + h)], shade(dusk(wall), 0.2))
    this.poly([this.at(l, m, z + h + t), this.at(r, m, z + h + t), this.at(r, b, z - drop + t), this.at(l, b, z - drop + t)], shade(c, 0.3))
    const p = [this.at(l, m, z + h + t), this.at(r, m, z + h + t), this.at(r, f, z - drop + t), this.at(l, f, z - drop + t)]
    this.poly(p, this.falling(p[0][1], p[2][1], tint(c, 0.16), shade(c, 0.06)))
    this.poly([p[1], p[2], this.at(r, f, z - drop), this.at(r, m, z + h), this.at(r, b, z - drop), this.at(r, b, z - drop + t)], shade(c, 0.28))
    return this.poly([p[3], p[2], this.at(r, f, z - drop), this.at(l, f, z - drop)], shade(c, 0.2))
  }
  // Four slopes that close in by `iu` and `iv`. Hipped roofs, pyramids and tents.
  hip(u, v, w, d, z, h, color, iu, iv, out = 3) {
    const c = dusk(color)
    const low = [[u - out, v - out], [u + w + out, v - out], [u + w + out, v + d + out], [u - out, v + d + out]].map(([a, b]) => this.at(a, b, z))
    const high = [[u + iu, v + iv], [u + w - iu, v + iv], [u + w - iu, v + d - iv], [u + iu, v + d - iv]].map(([a, b]) => this.at(a, b, z + h))
    const side = (i, j, from, to) => this.poly([high[i], high[j], low[j], low[i]], this.falling(high[i][1], low[i][1], from, to))
    side(3, 0, tint(c, 0.2), tint(c, 0.12))
    side(0, 1, shade(c, 0.16), shade(c, 0.2))
    this.poly(high, tint(c, 0.24))
    side(1, 2, shade(c, 0.12), shade(c, 0.28))
    side(2, 3, tint(c, 0.16), shade(c, 0.05))
    return this.line([low[3], low[2], low[1]], shade(c, 0.4), 1)
  }
  // A round roof, like a tunnel with its mouth to the street.
  vault(u, v, w, d, z, h, color, mouth) {
    const c = dusk(color),
      n = 18
    const rim = (i, y) => {
      const a = Math.PI * (1 - i / n)
      return this.at(u + w / 2 + (Math.cos(a) * w) / 2, y, z + Math.sin(a) * h)
    }
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n
      this.poly([rim(i, v), rim(i + 1.08, v), rim(i + 1.08, v + d), rim(i, v + d)], f < 0.5 ? tint(c, (0.5 - f) * 0.5) : shade(c, (f - 0.5) * 0.7))
    }
    return this.poly(Array.from({ length: n + 1 }, (_, i) => rim(i, v + d)), dusk(mouth || color))
  }
  drum(u, v, z, r, h, color) {
    const c = dusk(color),
      { ctx } = this
    const [x, y] = this.at(u, v, z)
    const g = ctx.createLinearGradient(x - r, 0, x + r, 0)
    g.addColorStop(0, tint(c, 0.1))
    g.addColorStop(0.35, tint(c, 0.3))
    g.addColorStop(0.7, shade(c, 0.12))
    g.addColorStop(1, shade(c, 0.34))
    ctx.beginPath()
    ctx.ellipse(x, y, r, r / 2, 0, 0, Math.PI)
    ctx.lineTo(x - r, y - h)
    ctx.ellipse(x, y - h, r, r / 2, 0, Math.PI, 0, true)
    ctx.closePath()
    ctx.fillStyle = g
    ctx.fill()
    return this.oval(x, y - h, r, r / 2, tint(c, 0.3))
  }
  cone(u, v, z, r, h, color) {
    const c = dusk(color),
      { ctx } = this
    const [x, y] = this.at(u, v, z)
    const g = ctx.createLinearGradient(x - r, 0, x + r, 0)
    g.addColorStop(0, tint(c, 0.28))
    g.addColorStop(0.5, c)
    g.addColorStop(1, shade(c, 0.34))
    ctx.beginPath()
    ctx.ellipse(x, y, r, r / 2, 0, 0, Math.PI)
    ctx.lineTo(x, y - h)
    ctx.closePath()
    ctx.fillStyle = g
    ctx.fill()
    return this
  }
  // A soft shadow under a footprint. The shape itself is drawn out of sight.
  ground(u, v, w, d, strength = 0.56) {
    const { ctx, scale } = this,
      far = 4000
    ctx.save()
    ctx.shadowColor = `rgba(16,10,40,${strength})`
    ctx.shadowBlur = 8 * scale
    ctx.shadowOffsetX = far * scale
    ctx.shadowOffsetY = 2 * scale
    this.poly([this.at(u, v), this.at(u + w, v), this.at(u + w, v + d), this.at(u, v + d)].map(([x, y]) => [x - far, y]), '#000')
    ctx.restore()
    return this
  }

  /* On a wall: x runs along it to the right and y down, from the given corner. */
  face(side, u, v, z, draw) {
    const { ctx } = this,
      [x, y] = this.at(u, v, z)
    ctx.save()
    ctx.transform(1, side === 'left' ? 0.5 : -0.5, 0, 1, x, y)
    draw(ctx)
    ctx.restore()
    return this
  }
  pane(side, u, v, z, w, h, { on = true, color = LIT, arch = false, bars = 1 } = {}) {
    const shape = (ctx, m) => {
      ctx.beginPath()
      if (arch) {
        ctx.moveTo(-m, h + m)
        ctx.lineTo(-m, w / 2)
        ctx.arc(w / 2, w / 2, w / 2 + m, Math.PI, 0)
        ctx.lineTo(w + m, h + m)
        ctx.closePath()
      } else ctx.rect(-m, -m, w + m * 2, h + m * 2)
      ctx.fill()
    }
    this.face(side, u, v, z, (ctx) => {
      ctx.fillStyle = 'rgba(56,44,86,.36)'
      shape(ctx, 0.8)
      ctx.fillStyle = on ? (side === 'left' ? color : mix(color, '#e8a860', 0.22)) : UNLIT
      shape(ctx, 0)
      ctx.fillStyle = 'rgba(86,62,90,.5)'
      for (let i = 1; i < bars; i++) ctx.fillRect((w * i) / bars - 0.35, arch ? 1 : 0, 0.7, h - (arch ? 1 : 0))
    })
    const middle = side === 'left' ? this.at(u + w / 2, v, z - h / 2) : this.at(u, v - w / 2, z - h / 2)
    return on ? this.glow(middle, 6 + Math.max(w, h) * 0.8, 0.75) : this
  }
  // Lettering on a plate. It shrinks before it spills over.
  plate(side, u, v, z, w, h, { text = '', bg = '#fffaf0', fg = '#3a2d55' }) {
    this.face(side, u, v, z, (ctx) => {
      ctx.fillStyle = 'rgba(46,36,78,.8)'
      ctx.fillRect(-0.9, -0.9, w + 1.8, h + 1.8)
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = fg
      ctx.font = `600 ${h * 0.7}px ${ROUND}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, w / 2, h / 2 + 0.3, w - 2)
    })
    return this.glow(this.at(u + w / 2, v, z - h / 2), w * 0.55, 0.3)
  }
  // Boards, ribs, bricks and glazing on a wall that is already there.
  texture(side, u, v, z, w, h, kind, color) {
    const seam = shade(dusk(color), 0.3)
    return this.face(side, u, v, z, (ctx) => {
      ctx.fillStyle = seam
      ctx.globalAlpha = 0.4
      if (kind === 'siding') for (let y = 4; y < h; y += 4) ctx.fillRect(0, y, w, 0.7)
      if (kind === 'panel') for (let x = 4; x < w; x += 4) ctx.fillRect(x, 0, 0.7, h)
      if (kind === 'brick')
        for (let y = 2, n = 0; y < h - 1; y += 3.2, n++)
          for (let x = (n % 2) * 3.4 + 1; x < w - 4; x += 6.8) if (hash(x * 10, y * 10 + w) > 0.35) ctx.fillRect(x, y, 4.6, 0.8)
      if (kind === 'glass')
        for (let y = 1.2, n = 0; y < h - 2; y += 6.6, n++)
          for (let x = 1.2, i = 0; x < w - 2; x += 6.6, i++) {
            const lamp = hash(i * 7 + n, n * 5 + w) > 0.52
            ctx.globalAlpha = lamp ? 0.92 : 0.45
            ctx.fillStyle = lamp ? (side === 'left' ? LIT : '#f6d9a0') : tint(dusk(color), 0.34)
            ctx.fillRect(x, y, Math.min(5.4, w - x - 0.8), Math.min(5.4, h - y - 0.8))
          }
    })
  }
}

// A sprite is the drawing and its light, kept apart so that the light can be added to whatever is behind it.
export function render(w, h, scale, x, y, draw) {
  const [node, ctx] = sheet(w * scale, h * scale)
  ctx.scale(scale, scale)
  const pen = new Solid(ctx, x, y, scale)
  draw(pen)
  if (!pen.lights.length) return { node, w, h, scale, pen }
  const soft = Math.min(1.5, scale)
  const [light, glow] = sheet(w * soft, h * soft)
  glow.scale(soft, soft)
  glow.globalCompositeOperation = 'lighter'
  for (const { x, y, r, power, color } of pen.lights) {
    const g = glow.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(${color},${0.2 * power})`)
    g.addColorStop(0.4, `rgba(${color},${0.075 * power})`)
    g.addColorStop(1, `rgba(${color},0)`)
    glow.fillStyle = g
    glow.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return { node, light, w, h, scale, pen }
}
