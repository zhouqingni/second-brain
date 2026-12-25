// Pixel charts. Colors come from classes so every look can restyle them, and the page policy needs no inline styles.
import { wearing } from './lamp.js'
import { safe as h } from './reading.js'

const snap = (v) => Math.round(v / 3) * 3
const box = (cls, x, y, w, height, extra = '') =>
  `<rect class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${Math.max(0, height).toFixed(1)}" ${extra}/>`

/* points: [{ name, short, values: [..] }]. One value draws a line or bars, two draw pairs of bars on one scale. */
export function shape(points, { kind = 'line', limit = null, width, height }) {
  const base = height - 22,
    top = limit == null ? 10 : 22,
    step = width / Math.max(1, points.length),
    all = points.flatMap((p) => p.values).filter((v) => v != null)
  if (!all.length) return { marks: [], base, step, y: () => base }
  let low = kind === 'bars' ? 0 : Math.min(...all, limit ?? Infinity),
    high = Math.max(...all, limit ?? -Infinity)
  if (kind === 'line') {
    const room = (high - low || Math.abs(high) || 1) * 0.15
    low -= room
    high += room
  }
  if (high === low) high = low + 1
  const y = (v) => snap(top + (base - top) * (1 - (v - low) / (high - low)))
  const marks = points.flatMap((p, i) =>
    p.values.map((v, series) => (v == null ? null : { i, series, value: v, x: step * (i + 0.5), y: y(v) })).filter(Boolean)
  )
  return { marks, base, step, y }
}

export function draw(svg, points, options) {
  const width = svg.clientWidth,
    height = svg.clientHeight
  if (!width || !height) return
  const { kind = 'line', limit = null, limitText = '', read } = options
  const { marks, base, step, y } = shape(points, { kind, limit, width, height })
  const series = points[0]?.values.length || 1
  // The lamp-lit looks get round bars and one smooth line, the pixel look gets blocks.
  const round = wearing()
  let out = box('axis', 0, base, width, round ? 1 : 2)
  if (kind === 'bars') {
    const w = Math.max(1.5, Math.min(step > 9 ? step - 4 : step - 1, 44) / series - (series > 1 ? 1 : 0))
    for (const m of marks) {
      const x = m.x + (m.series - series / 2) * (w + (series > 1 ? 2 : 0))
      out += box(`mark s${m.series}`, x, m.y, w, Math.max(m.value ? 2 : 0, base - m.y), `data-i="${m.i}" ${round ? `rx="${Math.min(4, w / 2).toFixed(1)}"` : ''}`)
    }
  } else {
    let last = null,
      path = ''
    for (const m of marks) {
      if (round) path += `${last && m.i - last.i <= Math.max(1, options.bridge || 1) ? 'L' : 'M'}${m.x.toFixed(1)} ${m.y.toFixed(1)}`
      else if (last && m.i - last.i <= Math.max(1, options.bridge || 1)) {
        const n = Math.max(1, Math.round(Math.hypot(m.x - last.x, m.y - last.y) / 5))
        for (let j = 1; j < n; j++)
          out += box('step s0', last.x + ((m.x - last.x) * j) / n - 1.5, last.y + ((m.y - last.y) * j) / n - 1.5, 3, 3)
      }
      last = m
    }
    const d = marks.length > 40 ? 5 : 9
    if (round) out += `<path class="trace" d="${path}"/>`
    for (const m of marks) out += round ? `<circle class="mark s0" cx="${m.x.toFixed(1)}" cy="${m.y.toFixed(1)}" r="${d / 2}" data-i="${m.i}"/>` : box('mark s0', m.x - d / 2, m.y - d / 2, d, d, `data-i="${m.i}"`)
  }
  if (limit != null && marks.length)
    out += `<path class="limit" d="M0 ${y(limit)}H${width}"/><text x="${width}" y="13" text-anchor="end">${h(limitText)}</text>`
  const every = Math.ceil(points.length / Math.max(2, Math.floor(width / 62)))
  points.forEach((p, i) => {
    if (i % every || step * (i + 0.5) > width - 16) return
    const start = step * (i + 0.5) < 22
    out += `<text x="${start ? 0 : step * (i + 0.5)}" y="${height - 4}" text-anchor="${start ? 'start' : 'middle'}">${h(p.short)}</text>`
  })
  svg.innerHTML = out
  const point = (i) => {
    svg.classList.toggle('reading', i != null)
    svg.querySelectorAll('.mark').forEach((m) => m.classList.toggle('on', Number(m.dataset.i) === i))
    read?.(i == null ? null : points[i])
  }
  const locate = (e) => {
    const r = svg.getBoundingClientRect()
    point(Math.max(0, Math.min(points.length - 1, Math.floor((e.clientX - r.left) / step))))
  }
  svg.onpointermove = svg.onpointerdown = locate
  svg.onpointerleave = () => point(null)
  let at = points.length
  svg.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    at = Math.max(0, Math.min(points.length - 1, at + (e.key === 'ArrowLeft' ? -1 : 1)))
    point(at)
  }
  svg.onblur = () => point(null)
}

/* A share of one whole row, drawn as a bar that needs no inline style. */
export const meter = (share, cls = '') =>
  `<svg class="meter ${cls}" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="rail" width="100" height="10"/><rect class="fill" width="${Math.max(0, Math.min(100, share * 100)).toFixed(1)}" height="10"/></svg>`

const smooth = (w, high, extra, body) => `<svg class="sprite ${extra}" viewBox="0 0 ${w} ${high}" aria-hidden="true">${body}</svg>`
const sprite = (rows, extra = '') =>
  `<svg class="sprite ${extra}" viewBox="0 0 ${Math.max(...rows.map((r) => r.length))} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${rows
    .flatMap((r, y) => [...r].map((c, x) => (c === ' ' ? '' : `<rect class="p-${c}" x="${x}" y="${y}" width="1.02" height="1.02"/>`)))
    .join('')}</svg>`
export const keeper = () =>
  wearing()
    ? smooth(
        48,
        48,
        'keeper',
        `<path fill="#c98238" d="M8 20L10 5q1-3 4-1l8 6zM40 20L38 5q-1-3-4-1l-8 6z"/><path fill="#f0b9a4" d="M12 14l1-6 5 4zM36 14l-1-6-5 4z"/>
        <path fill="#5b6fc0" d="M12 46q0-13 12-13t12 13z"/><ellipse cx="24" cy="22" rx="17.5" ry="14.5" fill="#efae5c"/><ellipse cx="24" cy="27" rx="8" ry="6" fill="#fff1d8"/>
        <circle cx="16.5" cy="21" r="2.3" fill="#35264a"/><circle cx="31.5" cy="21" r="2.3" fill="#35264a"/><circle cx="17.3" cy="20.2" r=".8" fill="#fff"/><circle cx="32.3" cy="20.2" r=".8" fill="#fff"/>
        <path d="M22.5 24.5h3l-1.5 1.7zM24 26.2v1.5M21.5 28.5q2.5 1.5 5 0" fill="#8a4a3a" stroke="#8a4a3a" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="12" cy="26" r="2.2" fill="#f39c86" opacity=".7"/><circle cx="36" cy="26" r="2.2" fill="#f39c86" opacity=".7"/><path d="M14 36q10 5 20 0l-1 4q-9 4-18 0z" fill="#d95f55"/><circle cx="24" cy="41" r="2.6" fill="#ffe08a"/>`
      )
    : sprite(
    [
      '  kk    kk  ',
      ' kaak  kaak ',
      ' kapakkapak ',
      ' kaaaaaaaak ',
      'kaaeaaaaeaak',
      'kaaeaaaaeaak',
      'kapaaeeaapak',
      ' kaaaaaaaak ',
      '  krrkkrrk  ',
      ' kwrrrrrrwk ',
      ' kwwkrrkwwk ',
      '  kkkkkkkk  ',
    ],
    'keeper'
  )
/* The jar fills with coins as the dream fund grows. */
export function jar(share) {
  if (wearing()) {
    const full = Math.max(0, Math.min(1, share)),
      top = 78 - full * 54
    const coins = Array.from({ length: Math.round(full * 34) }, (_, i) => {
      const row = Math.floor(i / 5)
      return `<ellipse cx="${24 + (i % 5) * 10 + (row % 2) * 4}" cy="${75 - row * 7.5}" rx="6.5" ry="4.2" fill="${i % 3 ? '#f2c14e' : '#ffdd86'}" stroke="#c98a2e" stroke-width="1"/>`
    }).join('')
    return smooth(
      90,
      90,
      'jar',
      `<ellipse cx="45" cy="85" rx="32" ry="4" fill="#000" opacity=".25"/><rect x="11" y="16" width="68" height="68" rx="17" fill="#dcecff" opacity=".22"/>${full ? `<ellipse cx="45" cy="${Math.max(30, top)}" rx="34" ry="16" fill="#ffd98a" opacity=".16"/>` : ''}${coins}
      <rect x="11" y="16" width="68" height="68" rx="17" fill="none" stroke="#e8f2ff" stroke-width="2.5" opacity=".85"/><path d="M20 32v28" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".6"/><rect x="18" y="6" width="54" height="12" rx="5" fill="#b9805a"/><rect x="18" y="6" width="54" height="5" rx="2.5" fill="#d49d74"/>`
    )
  }
  const wide = 10,
    tall = 9,
    coins = Math.round(Math.max(0, Math.min(1, share)) * wide * tall)
  const rows = ['  kkkkkkkkkk  ', '  kttttttttk  ', '  kkkkkkkkkk  ']
  for (let y = 0; y < tall; y++) {
    const fromBottom = tall - 1 - y
    rows.push('gk' + Array.from({ length: wide }, (_, x) => (fromBottom * wide + x < coins ? ((x + y) % 3 ? 'o' : 'y') : 'g')).join('') + 'kg')
  }
  rows.push('  kkkkkkkkkk  ')
  return sprite(rows.map((r) => r.replace(/^g|g$/g, ' ')), 'jar')
}
export const bottle = (kind) =>
  wearing()
    ? smooth(
        48,
        56,
        'bottle',
        kind === '保健品'
          ? '<rect x="7" y="16" width="34" height="38" rx="9" fill="#f2b458"/><rect x="7" y="16" width="11" height="38" rx="5.5" fill="#ffd38c" opacity=".7"/><rect x="11" y="3" width="26" height="14" rx="4" fill="#fff4de"/><path d="M17 5v10M24 5v10M31 5v10" stroke="#dcc7a4" stroke-width="1.5"/><rect x="7" y="27" width="34" height="17" fill="#fffaf0"/><path d="M24 40.5q-8-5-5-8.5 3-2.5 5 .8 2-3.3 5-.8 3 3.5-5 8.5z" fill="#e2705f"/>'
          : '<path d="M17 14h14v6q7 3 7 10v18q0 6-6 6H16q-6 0-6-6V30q0-7 7-10z" fill="#a9683c"/><path d="M14 30q0-5 5-8v30q-5 0-5-5z" fill="#d79a66" opacity=".7"/><rect x="15" y="3" width="18" height="12" rx="4" fill="#fff4de"/><rect x="10" y="31" width="28" height="15" fill="#fffaf0"/><path d="M24 34v9M19.5 38.5h9" stroke="#5a8fd0" stroke-width="3" stroke-linecap="round"/>'
      )
    : sprite(
    kind === '保健品'
      ? ['  tttttt  ', '  tttttt  ', '   kkkk   ', ' kkkkkkkk ', ' kooooook ', ' kwwwwwwk ', ' kwrrrrwk ', ' kwwwwwwk ', ' kooooook ', ' kkkkkkkk ']
      : ['   tttt   ', '   tttt   ', '   kkkk   ', '  kbbbbk  ', '  kwwwwk  ', '  kwrrwk  ', '  kwrrwk  ', '  kwwwwk  ', '  kbbbbk  ', '  kkkkkk  '],
    'bottle'
  )
