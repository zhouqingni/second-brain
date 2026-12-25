// Turns the same plans that pixel.js draws from the front into buildings seen from a corner.
// A plan says nothing about depth, so the front goes on the left wall and the right wall repeats its windows.
import { hash, layout, mix, modelOf } from './pixel.js'
import { LIT, dusk, render, shade, sheet, tint } from './solid.js'

// Plan units to map units. Width and depth together stay inside the strip land.js keeps free.
const S = 0.66
export const MARGIN = 34
const TAU = Math.PI * 2
const between = (low, n, high) => Math.max(low, Math.min(high, n))
export const crewOf = (plan) => (plan.models || []).filter(modelOf).slice(0, 8)

// `dy` is how far the front corner stands in front of the place on the map.
export function measure(plan) {
  if (plan.scene === 'hub') {
    const r = crewOf(plan).length > 4 ? 114 : 96
    return { round: true, w: r, d: r, h: 118, dy: 26 }
  }
  if (plan.scene === 'fountain') return { round: true, w: 36, d: 36, h: 40, dy: 4 }
  const box = layout(plan),
    s = plan.bare ? 0.8 : S
  const w = box.w * s,
    d = plan.bare ? 12 : between(28, w * 0.72, 46)
  return { w, d, h: (box.body + Math.max(box.crown, 12)) * s, dy: 5, box, s }
}
export function draw(b, plan) {
  if (plan.scene === 'hub') hub(b, plan)
  else if (plan.scene === 'fountain') fountain(b)
  else house(b, plan)
}

/* Ordinary buildings */
const DOOR = { wood: '#7a5439', arch: '#7a5439', glass: '#4a5f6a', shutter: '#c9d1ce' }
// The same rules as the front view, so a plan keeps its number of windows and doors.
function openings(plan, box) {
  const { w, floors, storey, band, rise, body } = box
  const door = { type: 'wood', n: 1, at: 0.5, ...plan.door }
  const win = { shape: 'square', n: 0, glass: '#7fb2bd', ...plan.windows }
  const wide = { shutter: 30, glass: 20 }[door.type] || 14
  const dw = Math.min(door.w || wide, w - 8),
    dh = Math.min(door.h || (door.type === 'shutter' ? 24 : 20), storey - 4)
  const doors = []
  if (door.type !== 'none' && floors)
    for (let i = 0; i < door.n; i++) {
      const center = door.n > 1 ? (w * (i + 0.5)) / door.n : 4 + dw / 2 + (w - 8 - dw) * door.at
      doors.push({ x: between(4, center - dw / 2, w - dw - 4), w: dw, h: dh, type: door.type, color: door.color || DOOR[door.type] })
    }
  const windows = [],
    every = []
  if (win.shape === 'none') return { doors, windows, every, win }
  const size = { wide: 22, tall: 8, arch: 9 }[win.shape] || 12
  for (let f = 0; f < floors; f++) {
    const ground = f === floors - 1
    const y = rise + f * storey + (ground ? band : 0) + 6
    const h = ['tall', 'arch'].includes(win.shape) ? storey - 12 : win.shape === 'band' ? storey - 14 : Math.min(13, storey - 12)
    if (win.shape === 'band' && !ground) {
      windows.push({ x: 5, y: y + 1, w: w - 10, h, bars: Math.round(w / 14), floor: f })
      continue
    }
    const n = win.n || Math.max(1, Math.floor(w / (size + 12)))
    for (let i = 0; i < n; i++) {
      const x = (w * (i + 0.5)) / n - size / 2
      const pane = { x, y, w: size, h: Math.min(h, body - y - 4), bars: size > 18 ? 2 : 1, arch: win.shape === 'arch', floor: f }
      every.push(pane)
      if (!ground || !doors.some((q) => x + size > q.x - 6 && x < q.x + q.w + 6)) windows.push(pane)
    }
  }
  return { doors, windows, every, win }
}
function doorway(b, q, V, s) {
  const u = q.x * s,
    w = q.w * s,
    h = q.h * s,
    c = dusk(q.color)
  b.face('left', u, V, h, (ctx) => {
    const rect = (x, y, a, d, color) => ((ctx.fillStyle = color), ctx.fillRect(x, y, a, d))
    if (q.type === 'glass') {
      rect(-1, -1, w + 2, h + 1, shade(c, 0.2))
      rect(0, 0, w, h, LIT)
      rect(w / 2 - 0.4, 0, 0.8, h, c)
      rect(0, h * 0.62, w, 0.6, 'rgba(90,70,90,.5)')
    } else if (q.type === 'shutter') {
      rect(-1, -1.6, w + 2, h + 1.6, shade(c, 0.4))
      rect(0, 0, w, h, c)
      for (let y = 2.4; y < h; y += 2.8) rect(0, y, w, 0.7, shade(c, 0.24))
    } else {
      const arch = (m, color) => {
        ctx.beginPath()
        ctx.moveTo(-m, h)
        ctx.lineTo(-m, w / 2)
        ctx.arc(w / 2, w / 2, w / 2 + m, Math.PI, 0)
        ctx.lineTo(w + m, h)
        ctx.closePath()
        ctx.fillStyle = color
        ctx.fill()
      }
      arch(1.1, tint(c, 0.45))
      arch(0, c)
      ctx.beginPath()
      ctx.arc(w * 0.78, h * 0.62, 0.7, 0, TAU)
      ctx.fillStyle = LIT
      ctx.fill()
    }
  })
  b.glow(b.at(u + w / 2, V + 3, h * 0.4), 8 + w * 0.7, q.type === 'shutter' ? 0.4 : 0.85)
}
function house(b, plan) {
  const { w: U, d: V, box, s } = measure(plan)
  const { w, floors, storey, rise, body, roof, sign, extras } = box
  const up = (y) => (body - y) * s
  if (plan.bare) {
    b.ground(0, 0, U, V, 0.4)
    parts(b, plan, V, s, up, true)
    dressing(b, extras, box, U, V, s, up)
    return
  }
  const wall = plan.wall || '#ecdcb8',
    H = up(rise),
    R = rise * s
  b.ground(0, 0, U, V)
  if (floors) {
    b.box(0, 0, U, V, 0, H, wall)
    if (plan.texture) b.texture('left', 0, V, H, U, H, plan.texture, wall).texture('right', U, V, H, V, H, plan.texture, wall)
    if (plan.base) {
      const low = storey * s
      b.left(0, V, low, U, low, dusk(plan.base)).right(U, V, low, V, low, shade(dusk(plan.base), 0.2))
      if (plan.base_texture) b.texture('left', 0, V, low, U, low, plan.base_texture, plan.base).texture('right', U, V, low, V, low, plan.base_texture, plan.base)
    }
  }
  const { doors, windows, every, win } = openings(plan, box)
  const color = win.glass === '#7fb2bd' ? LIT : mix(LIT, win.glass, 0.3)
  // Tall buildings leave some rooms dark.
  const lamp = (i, f) => floors < 3 || hash(i * 7 + 3, f * 13 + w) > 0.26
  for (const [i, q] of windows.entries()) b.pane('left', q.x * s, V, up(q.y), q.w * s, q.h * s, { ...q, color, on: lamp(i, q.floor) })
  for (let f = 0; f < floors; f++) {
    const row = windows.filter((q) => q.floor === f)
    // A door can take the place of every window on the street side. The other wall still has some.
    const like = row[0] || every.find((q) => q.floor === f)
    if (!like) continue
    const { y } = like
    if (like.w > w * 0.7) b.pane('right', U, V - 3, up(y), V - 6, like.h * s, { bars: Math.round(V / 9), color, on: lamp(f, 40) })
    else {
      const n = Math.max(1, Math.min(4, Math.floor(V / (like.w * s + 5))))
      for (let i = 0; i < n; i++) b.pane('right', U, V - (V * (i + 0.5)) / n + (like.w * s) / 2, up(y), like.w * s, like.h * s, { ...like, color, on: lamp(i + 20, f) })
    }
  }
  for (const q of doors) doorway(b, q, V, s)
  roofing(b, roof, U, V, H, R, plan.gable || wall)
  dressing(b, extras, box, U, V, s, up)
  parts(b, plan, V + 0.4, s, up)
  if (!sign) return
  if (sign.at === 'blade') {
    const chars = [...sign.text].slice(0, 5)
    b.box(-9, V - 1, 9, 2, H - chars.length * 8.4 - 3, chars.length * 8.4 + 1, sign.bg)
    chars.forEach((ch, i) => b.plate('left', -8.6, V + 1.2, H - 2.6 - i * 8.4, 8.2, 8.2, { ...sign, text: ch }))
    return
  }
  const wide = between(16, [...sign.text].reduce((sum, ch) => sum + (ch.charCodeAt(0) < 256 ? 4.6 : 7.4), 6), U + 4)
  const u = (U - wide) / 2
  if (sign.at === 'roof') {
    for (const f of [0.2, 0.8]) b.line([b.at(u + wide * f, V, H + R), b.at(u + wide * f, V, H + R + 4)], '#4a4068')
    b.right(u + wide, V, H + R + 14, 2, 11, shade(sign.bg, 0.35))
    b.plate('left', u, V, H + R + 14, wide, 11, sign)
  } else b.plate('left', u, V + 0.6, up(rise + (floors - 1) * storey + 2), wide, 10.6, sign)
}
function roofing(b, roof, U, V, H, R, wall) {
  const { type, color } = roof
  if (type === 'gable') b.gable(0, 0, U, V, H, R * 0.94, color, wall)
  else if (type === 'slope') b.slope(0, 0, U, V, H, R, color, wall)
  else if (type === 'hip') b.hip(0, 0, U, V, H, R, color, Math.min(U * 0.3, V * 0.44), V * 0.46)
  else if (type === 'tent') {
    b.hip(0, 0, U, V, H, R, color, U * 0.22, V * 0.36, 4)
    for (let i = 1; i < 5; i++) b.line([b.at(U * 0.22 + (U * 0.56 * i) / 5, V * 0.64, H + R), b.at(-4 + ((U + 8) * i) / 5, V + 4, H)], shade(dusk(color), 0.18), 0.8)
  } else if (type === 'dome') b.vault(0, 0, U, V, H, R, color)
  else if (type === 'saw') {
    const n = Math.max(2, Math.round(U / 21)),
      step = U / n,
      c = dusk(color)
    for (let i = 0; i < n; i++) {
      const u = i * step,
        z = H + R
      b.poly([b.at(u, 0, H), b.at(u + step, 0, z), b.at(u + step, V, z), b.at(u, V, H)], tint(c, 0.14))
      b.poly([b.at(u, V, H), b.at(u + step, V, H), b.at(u + step, V, z)], shade(c, 0.05))
      b.right(u + step, V, z, V, R, shade(c, 0.3)).pane('right', u + step, V - 3, z - 2, V - 6, R - 5, { bars: 4 })
    }
  } else if (type === 'flat') b.flat(0, 0, U, V, H, color, 1.6, Math.max(2.4, R))
}

const GREEN = ['#4d8a52', '#7fb567', '#2f6040']
const SLOTS = (U, V) => [[U + 6, V - 9], [4, V + 7], [U + 6, V * 0.3], [U - 12, V + 7], [U + 14, V * 0.6], [U * 0.4, V + 13]]
function dressing(b, extras, box, U, V, s, up) {
  const { rise, floors, storey, body } = box
  const peak = up(0),
    slots = SLOTS(U, V)
  const stands = []
  for (const name of extras) {
    if (name === 'chimney') {
      const z = up(rise) + (box.roof.type === 'gable' ? rise * s * 0.3 : rise * s * 0.5)
      b.box(U * 0.72, V * 0.3, 6, 6, z, peak - z + 9, '#a8644c').box(U * 0.72 - 1, V * 0.3 - 1, 8, 8, peak + 8, 2.4, '#7c4636')
    } else if (name === 'flag') {
      const foot = b.at(U / 2, V / 2, peak),
        [x, y] = [foot[0], foot[1] - 20]
      b.line([foot, [x, y]], '#d6d2e8', 1.4).poly([[x, y], [x + 13, y + 3.4], [x, y + 8]], '#ef8a52')
    } else if (name === 'antenna') {
      const [x, y] = b.at(U * 0.4, V * 0.4, peak)
      b.line([[x, y], [x, y - 18]], '#8a86ac', 1.3).line([[x - 5, y - 13], [x + 5, y - 13]], '#8a86ac', 1.1).line([[x - 3.4, y - 8], [x + 3.4, y - 8]], '#8a86ac', 1.1)
      b.oval(x, y - 19, 1.5, 1.5, '#ff8a6a').glow([x, y - 19], 12, 1.1, '255,120,90')
    } else if (name === 'cross') {
      const [x, y] = b.at(U / 2, V + 2, peak)
      const bar = (l, t, w, h) => b.poly([[x + l, y + t], [x + l + w, y + t], [x + l + w, y + t + h], [x + l, y + t + h]], '#fffdf4')
      bar(-1.3, -18, 2.6, 20)
      bar(-6, -13, 12, 2.6)
      b.glow([x, y - 11], 20, 0.9)
    } else if (name === 'clock') {
      const y = floors > 1 ? rise + 13 : rise > 22 ? rise - 10 : -10
      const r = floors > 1 ? 6.2 : 5.6
      b.face('left', U / 2, V + 0.5, up(y), (ctx) => {
        const disc = (q, c) => (ctx.beginPath(), ctx.arc(0, 0, q, 0, TAU), (ctx.fillStyle = c), ctx.fill())
        disc(r + 1.3, '#c9b684')
        disc(r, '#fffaf0')
        ctx.strokeStyle = '#4b3a70'
        ctx.lineWidth = 1.1
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(0, -r * 0.62)
        ctx.lineTo(0, 0)
        ctx.lineTo(r * 0.5, 0)
        ctx.stroke()
      })
      b.glow(b.at(U / 2, V, up(y)), 15, 0.8)
    } else if (name === 'awning') {
      const z = Math.min(storey, 28) * s,
        n = Math.max(4, Math.round(U / 7)),
        q = U / n
      for (let i = 0; i < n; i++) {
        const c = dusk(i % 2 ? '#fffbe9' : '#d9683a')
        b.poly([b.at(i * q, V, z), b.at(i * q + q, V, z), b.at(i * q + q, V + 4.4, z - 2.4), b.at(i * q, V + 4.4, z - 2.4)], tint(c, 0.1))
        b.left(i * q, V + 4.4, z - 2.4, q, 1.6, shade(c, 0.14))
      }
    } else if (name === 'bush') for (const u of [3, U - 5]) stands.push([u, V + 4, 'bush'])
    else if (slots.length) stands.push([...slots.shift(), name])
  }
  for (const [u, v, name] of stands.sort((a, c) => a[0] + a[1] - c[0] - c[1])) STAND[name]?.(b, u, v)
}
const STAND = {
  bush(b, u, v) {
    const [x, y] = b.at(u, v)
    b.oval(x, y + 0.6, 6, 2.6, 'rgba(18,13,42,.3)').ball(x - 2.6, y - 3, 3.8, GREEN).ball(x + 2.6, y - 2.8, 3.4, GREEN)
  },
  tree(b, u, v) {
    const [x, y] = b.at(u, v)
    b.oval(x, y, 10, 4, 'rgba(18,13,42,.36)').line([[x, y], [x, y - 13]], '#4a3340', 3.4).ball(x, y - 20, 9.6, GREEN)
  },
  lamp(b, u, v) {
    const [x, y] = b.at(u, v)
    b.oval(x, y, 4, 1.8, 'rgba(18,13,42,.4)').line([[x, y], [x, y - 22]], '#4b3d6b', 2)
    b.poly([[x - 3.2, y - 22], [x - 4, y - 29], [x + 4, y - 29], [x + 3.2, y - 22]], LIT).poly([[x - 5.6, y - 28.6], [x, y - 34], [x + 5.6, y - 28.6]], '#5a4478')
    b.glow([x, y - 25], 24, 1.5)
  },
  boxes(b, u, v) {
    b.ground(u - 5, v - 5, 14, 10, 0.3)
    for (const [i, j, z] of [[-5, -5, 0], [3, -5, 0], [-1, -5, 7]]) b.box(u + i, v + j, 7.4, 7.4, z, 7, '#c4925a').left(u + i + 2.8, v + j + 7.4, z + 7, 1.8, 7, '#ead9b8')
  },
  bench(b, u, v) {
    b.ground(u - 8, v - 3, 17, 6, 0.3)
    b.box(u - 8, v - 3, 17, 1.6, 4, 6, '#b98a5e').box(u - 8, v - 2, 17, 5, 3.4, 1.6, '#a0724a')
    for (const i of [-7, 7]) b.box(u + i, v + 1, 1.4, 1.4, 0, 3.4, '#5a4634')
  },
  letterbox(b, u, v) {
    b.ground(u - 4, v - 4, 8, 8, 0.3).box(u - 4, v - 4, 8, 8, 0, 14, '#c4453a', '#e88a7c')
    b.left(u - 2.4, v + 4.1, 11, 4.8, 1.2, '#4a2030').left(u - 1.8, v + 4.1, 7.6, 3.6, 2.8, '#fffaf0')
  },
  papers(b, u, v) {
    b.ground(u - 5, v - 4, 11, 8, 0.3)
    for (let i = 0; i < 4; i++) b.box(u - 5 + (i % 2) * 0.8, v - 4, 11, 8, i * 2.6, 2.6, i % 2 ? '#d8d0bc' : '#fffbe9')
    b.top(u - 2.6, v - 2, 10.5, 6, 1, '#8d8aa6').top(u - 2.6, v + 0.4, 10.5, 6, 1, '#8d8aa6')
  },
  books(b, u, v) {
    b.ground(u - 6, v - 4, 14, 8, 0.3)
    for (const [i, c] of ['#b4573f', '#43609a', '#dca63b', '#5d8250'].entries()) b.box(u - 6 + i * 3.4, v - 4, 3.2, 8, 0, 10 + (i % 2) * 2, c, '#f4ecd8')
  },
  reeds(b, u, v) {
    const [x, y] = b.at(u, v)
    for (let i = 0; i < 6; i++) {
      const at = x - 7 + i * 2.8,
        top = y - 13 - (i % 3) * 4
      b.line([[at, y - (i % 2)], [at + 0.8, top]], '#86a45a', 1.1).line([[at + 0.8, top], [at + 0.8, top - 4]], '#b98052', 2.2)
    }
  },
  bike(b, u, v) {
    const { ctx } = b,
      [x, y] = b.at(u, v)
    for (const i of [-6, 6]) {
      ctx.beginPath()
      ctx.ellipse(x + i, y - 4.4 + i / 2, 3.4, 4.2, 0, 0, TAU)
      ctx.strokeStyle = '#c9c6dc'
      ctx.lineWidth = 1
      ctx.stroke()
    }
    b.line([[x - 6, y - 7.4], [x - 2, y - 12], [x + 4.6, y - 9.4], [x + 6, y - 1.4]], '#58b8b0', 1.3).line([[x - 6, y - 7.4], [x + 1, y - 5], [x + 4.6, y - 9.4]], '#58b8b0', 1.3)
    b.line([[x + 3, y - 12.6], [x + 6.4, y - 11.4]], '#3a3358', 1.3).line([[x - 4, y - 13], [x - 0.6, y - 12.2]], '#3a3358', 1.6)
  },
  car(b, u, v) {
    b.ground(u - 8, v - 5, 24, 11, 0.4).box(u - 8, v - 5, 24, 11, 2, 6, '#5a7cc0').box(u - 3, v - 4, 13, 9, 8, 5, '#4a5580', '#7f9ad0')
    for (const i of [-3, 11]) {
      const [x, y] = b.at(u + i, v + 6, 2)
      b.oval(x, y, 2.1, 2.5, '#1d1930').oval(x, y, 0.9, 1.1, '#c9c6dc')
    }
    for (const j of [-2, 4]) {
      const [x, y] = b.at(u + 16, v + j, 5.4)
      b.oval(x, y, 1.1, 1.2, '#fff6cf').glow([x, y], 10, 0.8)
    }
  },
}

// Hand-drawn parts are flat, so they are laid on the front. On a free-standing plan the outer pieces get some depth.
function parts(b, plan, V, s, up, free = false) {
  const list = plan.parts || []
  const inside = (q, i) => list.slice(0, i).some((o) => o.w && q.x >= o.x - 1 && q.y >= o.y - 1 && q.x + (q.w || 0) <= o.x + o.w + 1 && q.y + (q.h || 0) <= o.y + o.h + 1)
  const board = (q, color, deep = 5) => {
    const [u, w, h] = [q.x * s, q.w * s, q.h * s]
    if (free && !inside(q, list.indexOf(q))) b.box(u, V - 3 - deep, w, deep, up(q.y) - h, h, color)
    else b.left(u, free ? V - 2.8 : V, up(q.y), w, h, dusk(color))
  }
  const v = free ? V - 2.8 : V
  const spot = ([x, y]) => b.at(x * s, v, up(y))
  const draw = {
    rect: (q) => board(q, q.color),
    light(q) {
      board(q, q.color)
      b.left(q.x * s, v, up(q.y), q.w * s, q.h * s, tint(q.color, 0.3)).glow(spot([q.x + q.w / 2, q.y + q.h / 2]), 6 + Math.max(q.w, q.h) * s * 0.7)
    },
    poly: (q) => b.poly(q.points.map(spot), dusk(q.color)),
    line: (q) => b.line([spot([q.x, q.y]), spot([q.x2, q.y2])], dusk(q.color)),
    wall(q) {
      board(q, q.color)
      if (q.texture) b.texture('left', q.x * s, v, up(q.y), q.w * s, q.h * s, q.texture, q.color)
    },
    window: (q) => b.pane('left', q.x * s, v, up(q.y), q.w * s, q.h * s, { bars: q.panes || (q.w > 18 ? Math.round(q.w / 10) : 1), color: q.color ? mix(LIT, q.color, 0.3) : LIT }),
    door: (q) => doorway(lifted(b, up(q.y + q.h)), { ...q, type: q.kind || 'wood', color: q.color || '#7a5439' }, v, s),
    gable(q) {
      const [l, r, m] = [spot([q.x, q.y + q.h]), spot([q.x + q.w, q.y + q.h]), spot([q.x + q.w / 2, q.y])]
      b.poly([l, r, m], dusk(q.color)).line([l, m, r], dusk(q.roof || shade(q.color, 0.34)), 3)
    },
    slope: (q) => board(q, q.color, 11),
    flat: (q) => board(q, q.color, 8),
    bush(q) {
      for (let x = q.x + 3; x < q.x + q.w; x += 6) b.ball(...spot([x, q.y - 3]), 3.4, q.color ? [dusk(q.color), tint(q.color, 0.3), shade(q.color, 0.3)] : GREEN)
    },
    bitmap(q) {
      const cell = (q.scale || 2) * s
      b.face('left', q.x * s, v, up(q.y), (ctx) =>
        q.rows.forEach((row, j) =>
          [...row].forEach((key, i) => {
            if (!q.colors[key]) return
            ctx.fillStyle = q.lit ? tint(q.colors[key], 0.2) : dusk(q.colors[key])
            ctx.fillRect(i * cell, j * cell, cell + 0.15, cell + 0.15)
          })
        )
      )
      if (q.lit) b.glow(spot([q.x + q.rows[0].length * (q.scale || 2) * 0.5, q.y + q.rows.length]), 16, 0.7)
    },
    text: (q) => b.face('left', q.x * s, v + 0.2, up(q.y), (ctx) => {
      ctx.fillStyle = tint(q.color || '#3a2d55', 0.1)
      ctx.font = `600 ${(q.size || 12) * s}px sans-serif`
      ctx.textBaseline = 'top'
      ctx.fillText(q.text, 0, 0)
    }),
  }
  for (const q of list) draw[q.type]?.(q)
}
// The same pen, standing higher.
const lifted = (b, z) => Object.assign(Object.create(b), { y: b.y - z, lights: b.lights })

/* The hub: a round clock tower, with the chosen models standing around the square. */
function hub(b, plan) {
  const { w: r } = measure(plan),
    m = r / 2
  const stone = plan.wall || '#eae5d6',
    roof = plan.roof?.color || '#2f8a88',
    team = crewOf(plan)
  const [x, y] = b.at(m, m),
    rx = r - 4,
    ry = rx / 2
  const paving = mix('#b9b1d6', stone, 0.25)
  b.oval(x, y + 2, r, r / 2, 'rgba(18,13,42,.35)')
  b.oval(x, y - 1, rx, ry, shade(paving, 0.42)).oval(x, y - 4, rx, ry, shade(paving, 0.12)).oval(x, y - 4, rx * 0.89, ry * 0.89, tint(roof, 0.24)).oval(x, y - 4, rx * 0.8, ry * 0.8, paving)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU
    b.line([[x + Math.cos(a) * 40, y - 4 + Math.sin(a) * 20], [x + Math.cos(a) * rx * 0.79, y - 4 + Math.sin(a) * ry * 0.79]], 'rgba(92,80,140,.2)', 0.8)
  }
  const spots = team
    .map((id, i) => {
      const n = team.length
      // In pairs from the outside in: left, right, left, right.
      const turn = n < 3 ? 0.05 : ((i >> 1) / Math.max(1, n - 1)) * 0.94 + 0.03
      const a = (i % 2 ? turn : 1 - turn) * Math.PI,
        reach = n < 3 ? 0.74 : 0.83
      return { id, x: x + Math.cos(a) * rx * reach, y: y - 2 + Math.sin(a) * ry * reach }
    })
    .sort((p, q) => p.y - q.y)
  if (team.length < 3)
    for (const q of spots) {
      const { ctx } = b
      ctx.beginPath()
      ctx.moveTo(q.x - 19, q.y)
      ctx.lineTo(q.x - 19, q.y - 27)
      ctx.ellipse(q.x, q.y - 27, 19, 21, 0, Math.PI, 0)
      ctx.lineTo(q.x + 19, q.y)
      ctx.strokeStyle = '#cfc9e4'
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      ctx.stroke()
      b.star(q.x, q.y - 49, 5.6, tint(modelOf(q.id).color, 0.5)).glow([q.x, q.y - 49], 20)
    }
  const t = m - 6,
    high = t
  const lights = (n, radius, z, spread, a, c) => {
    for (let i = 0; i < n; i++) {
      const turn = spread + (i / (n - 1)) * (Math.PI - spread * 2)
      const q = [b.x + Math.cos(turn) * radius, b.y + high - z + (Math.sin(turn) * radius) / 2]
      b.oval(...q, a, c, LIT).glow(q, 11, 0.8)
    }
  }
  b.drum(t, t, 4, 34, 17, stone)
  lights(9, 34, 13, 0.18, 2.6, 4.4)
  b.drum(t, t, 21, 26, 14, tint(stone, 0.2))
  lights(7, 26, 28, 0.25, 2.1, 3.6)
  b.drum(t, t, 35, 15, 28, tint(stone, 0.35))
  const clock = [b.x, b.y + high - 45]
  b.oval(...clock, 8.6, 8.6, '#cbb98a').oval(...clock, 7.4, 7.4, '#fffaf0').glow(clock, 18, 0.7)
  b.clock = clock
  b.cone(t, t, 62, 19, 25, roof).star(b.x, b.y + high - 92, 8.5).glow([b.x, b.y + high - 92], 44, 1.3)
  const cell = team.length < 3 ? 2.35 : team.length < 5 ? 2.1 : 1.85
  for (const q of spots) {
    b.oval(q.x, q.y, cell * 6.4, cell * 2.3, 'rgba(18,13,42,.35)')
    figure(b.ctx, q.id, q.x, q.y + 0.6, cell)
  }
}
function fountain(b) {
  const [x, y] = b.at(18, 18)
  const stone = dusk('#e4dfd0')
  b.oval(x, y + 3, 36, 17, 'rgba(18,13,42,.35)')
  b.oval(x, y + 1, 34, 17, shade(stone, 0.34)).oval(x, y - 5, 34, 17, tint(stone, 0.2)).oval(x, y - 5, 30, 14.6, shade(stone, 0.3)).oval(x, y - 3.6, 29, 13.4, '#3f8fd0')
  b.oval(x - 6, y - 6, 15, 5, '#6fb8ea').glow([x, y - 6], 34, 1.1, '120,190,255')
  b.drum(18, 18, 3, 4, 18, '#e4dfd0')
  b.oval(x, y - 20, 13, 6, shade(stone, 0.2)).oval(x, y - 23, 13, 6, tint(stone, 0.2)).oval(x, y - 22.6, 10.6, 4.6, '#7cc4f0')
}
export function spray(ctx, x, y, t, rise = 1) {
  for (let n = 0; n < 40; n++) {
    const f = (t * 0.8 + hash(n, 3)) % 1
    const lean = (n % 2 ? 1 : -1) * (4 + hash(n, 5) * 19) * Math.min(1.25, rise)
    const top = y - 23 - Math.sin(Math.min(1, f * 1.7) * Math.PI) * 12 * rise + Math.max(0, f - 0.35) * 32
    if (top > y - 3) continue
    ctx.fillStyle = `rgba(${n % 3 ? '214,238,255' : '255,255,255'},${0.95 - f * 0.5})`
    ctx.beginPath()
    ctx.ellipse(x + lean * f, top, 0.9, f > 0.35 ? 1.8 : 1, 0, 0, TAU)
    ctx.fill()
  }
}

/* Models are drawn as 14-wide bitmaps. Here the same bitmap gets round edges. */
const smooth = new Map()
function rounded(id) {
  if (smooth.has(id)) return smooth.get(id)
  const { rows, colors } = modelOf(id)
  const n = 14,
    wide = rows[0].length,
    tall = rows.length,
    pad = 1
  const [node, ctx] = sheet((wide + pad * 2) * n, (tall + pad * 2) * n)
  const image = ctx.createImageData(node.width, node.height)
  const keys = [...new Set(rows.join(''))].filter((k) => colors[k])
  const paint = Object.fromEntries(keys.map((k) => [k, [1, 3, 5].map((i) => parseInt(colors[k].slice(i, i + 2), 16))]))
  for (let j = 0; j < node.height; j++)
    for (let i = 0; i < node.width; i++) {
      const x = (i + 0.5) / n - pad,
        y = (j + 0.5) / n - pad
      // Each block pulls on its surroundings. A wide pull rounds the outline, a tight one keeps the eyes.
      const pull = {}
      let solid = 0,
        whole = 0
      for (let b = Math.floor(y) - 2; b <= Math.floor(y) + 2; b++)
        for (let a = Math.floor(x) - 2; a <= Math.floor(x) + 2; a++) {
          const far = (x - a - 0.5) ** 2 + (y - b - 0.5) ** 2,
            key = rows[b]?.[a]
          whole += Math.exp(-far / 0.92)
          if (!paint[key]) continue
          solid += Math.exp(-far / 0.92)
          pull[key] = (pull[key] || 0) + Math.exp(-far / 0.42)
        }
      if (solid < whole * 0.5) continue
      let best = ''
      for (const key in pull) if (!best || pull[key] > pull[best]) best = key
      image.data.set([...paint[best], 255], (j * node.width + i) * 4)
    }
  ctx.putImageData(image, 0, 0)
  ctx.globalCompositeOperation = 'source-atop'
  const g = ctx.createLinearGradient(0, 0, 0, node.height)
  g.addColorStop(0, 'rgba(255,244,224,.2)')
  g.addColorStop(0.45, 'rgba(255,244,224,0)')
  g.addColorStop(1, 'rgba(29,24,64,.24)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, node.width, node.height)
  const picture = { node, w: wide + pad * 2, h: tall + pad * 2, pad }
  smooth.set(id, picture)
  return picture
}
// Feet at x, y. `cell` is the size of one block.
export function figure(ctx, id, x, y, cell) {
  const p = rounded(id)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(p.node, x - (p.w * cell) / 2, y - (p.h - p.pad) * cell, p.w * cell, p.h * cell)
}

export function sprite(plan, scale) {
  const { w, d, h } = measure(plan)
  return render(w + d + MARGIN * 2, (w + d) / 2 + h + MARGIN * 2, scale, d + MARGIN, h + MARGIN, (b) => draw(b, plan))
}
