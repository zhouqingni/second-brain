import { safe as h, pageLink, route, obsidian } from './reading.js'
import { lines } from './lines.js'
export { h, pageLink, route, obsidian }

export const $ = (selector, node = document) => node.querySelector(selector)
export const all = (selector, node = document) => [...node.querySelectorAll(selector)]
export const main = $('#content')
export const host = (value) => window.webkit?.messageHandlers?.desk?.postMessage(value)
export const panel = $('#panel')
export const composer = $('#composer')
export const S = {
  home: null,
  desk: null,
  items: [],
  cards: new Map(),
  route: {},
  article: null,
  cover: 0,
  epoch: 0,
  locked: false,
  focus: false,
  back: false,
}
const embedded = $('meta[name=library-key]').content
export const launched = !!embedded && /^#desk=[\w-]{43}$/.test(location.hash)
if (launched) {
  sessionStorage.setItem('desk-window', embedded + '.' + location.hash.slice(6))
  history.replaceState(null, '', location.pathname + '#home')
}
const [owner, inboxKey] = (sessionStorage.getItem('desk-window') || '').split('.')
export const personal = !!(embedded && owner === embedded && inboxKey)
if (location.hash.startsWith('#key=')) {
  if (!embedded) {
    sessionStorage.setItem('local-key', location.hash.slice(5))
    sessionStorage.removeItem('local-until')
  }
  history.replaceState(null, '', location.pathname + (embedded ? '#home' : '#library?role=diary'))
}
const lastDeadline = !embedded && Number(sessionStorage.getItem('local-until'))
if (!embedded && lastDeadline && lastDeadline <= Date.now()) sessionStorage.removeItem('local-key')
let key = embedded || sessionStorage.getItem('local-key') || ''
export const unlocked = () => !!(embedded || (key && sessionStorage.getItem('local-key') === key))
export function lock() {
  key = ''
  sessionStorage.removeItem('local-key')
  sessionStorage.removeItem('local-until')
  S.locked = true
  document.body.replaceChildren()
  location.replace(location.pathname + '?locked')
}

export const roles = {
  project: '项目',
  knowledge: '知识',
  decision: '决策',
  review: '复盘',
  daily: '日报',
  diary: '日记',
  source: '来源',
  evidence: '历史材料',
}
export const fmt = (day) => (day ? day.slice(0, 10).replaceAll('-', '.') : '')
export const short = (day) => fmt(day).slice(5)
export const zhDate = (day, year = false) =>
  new Date(day + 'T12:00:00').toLocaleDateString('zh-CN', {
    year: year ? 'numeric' : undefined,
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
export function dateOffset(days, day = S.home.today) {
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
export const dayDiff = (from, to = S.home.today) =>
  Math.round((Date.parse(to) - Date.parse(from.slice(0, 10))) / 86400000)
export function when(day) {
  const n = dayDiff(day)
  return n === 0 ? '今天' : n === 1 ? '昨天' : n > 1 && n < 7 ? n + ' 天前' : fmt(day)
}
export const counter = (n) => String(n).padStart(2, '0')
export const projectName = (id) =>
  id === 'diary' ? '私人日记' : S.home.projects.find((p) => p.project === id)?.title || id
export const clip = (s = '', n = 72) =>
  s.length > n
    ? Array.from(s)
        .slice(0, n)
        .join('')
        .trimEnd()
        .replace(/[。；，、：,.:]+$/u, '') + '…'
    : s
export const unique = (cards) => [...new Map(cards.filter(Boolean).map((c) => [c.vault_path, c])).values()]
export const linkFor = (page, anchor) => (anchor ? route('note', { p: page, at: anchor }) : pageLink(page))
export const saved = (page) => S.desk.saved.find((s) => s.page === page)
export const position = (page) => S.desk.history.find((s) => s.page === page)
export const savedPages = (list) => list.map((row) => S.cards.get(row.page)).filter(Boolean)
export const dueNow = () =>
  S.desk.saved.filter((s) => s.due && s.due <= S.home.today).sort((a, b) => a.due.localeCompare(b.due))
export const openTasks = () => S.desk.notes.filter((n) => n.kind === '待办' && !n.done)
// A to-do carries one line per day it was worked on, newest first.
export const firstLine = (s = '') => s.trim().split('\n')[0]
export const progress = (n) => n.log?.find((r) => r.step)?.step || ''
export const lastDay = (n) => n.log?.[0]?.day || ''
export const stateOf = (n) => n.mark || (n.log?.length ? 'doing' : '')
export const relatedNotes = (item) =>
  S.desk.notes.filter(
    (n) => n.source === item.vault_path || (item.role === 'project' && n.project === item.project)
  )
export const progressLabel = (p) => (p >= 0.995 ? '已读完' : p < 0.01 ? '刚开始' : Math.round(p * 100) + '%')
export const isWeb = (url) => /^https?:\/\/[^/\s]+/i.test(url || '')
// Drawn on a 9 x 9 grid, two pixels to a block like the buildings. lines.js holds the round twin of each.
export const paths = {
  inbox: 'M0 1h9v1h-9zM0 2h2v1h-2zM7 2h2v1h-2zM0 3h1v1h-1zM2 3h1v1h-1zM6 3h1v1h-1zM8 3h1v1h-1zM0 4h1v1h-1zM3 4h1v1h-1zM5 4h1v1h-1zM8 4h1v1h-1zM0 5h1v1h-1zM4 5h1v1h-1zM8 5h1v1h-1zM0 6h1v1h-1zM8 6h1v1h-1zM0 7h9v1h-9z',
  chats: 'M0 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h3v1h-3zM0 3h1v1h-1zM6 3h1v1h-1zM8 3h1v1h-1zM0 4h4v1h-4zM5 4h2v1h-2zM8 4h1v1h-1zM2 5h1v1h-1zM8 5h1v1h-1zM2 6h1v1h-1zM5 6h4v1h-4zM6 7h2v1h-2zM7 8h1v1h-1z',
  search: 'M1 0h4v1h-4zM0 1h1v1h-1zM5 1h1v1h-1zM0 2h1v1h-1zM5 2h1v1h-1zM0 3h1v1h-1zM5 3h1v1h-1zM0 4h1v1h-1zM5 4h1v1h-1zM1 5h4v1h-4zM5 6h2v1h-2zM6 7h2v1h-2zM7 8h2v1h-2z',
  arrow: 'M5 1h1v1h-1zM5 2h2v1h-2zM7 3h1v1h-1zM0 4h9v1h-9zM7 5h1v1h-1zM5 6h2v1h-2zM5 7h1v1h-1z',
  back: 'M3 1h1v1h-1zM2 2h2v1h-2zM1 3h1v1h-1zM0 4h9v1h-9zM1 5h1v1h-1zM2 6h2v1h-2zM3 7h1v1h-1z',
  left: 'M5 1h1v1h-1zM4 2h1v1h-1zM3 3h1v1h-1zM2 4h1v1h-1zM3 5h1v1h-1zM4 6h1v1h-1zM5 7h1v1h-1z',
  down: 'M1 2h1v1h-1zM7 2h1v1h-1zM2 3h1v1h-1zM6 3h1v1h-1zM3 4h1v1h-1zM5 4h1v1h-1zM4 5h1v1h-1z',
  up: 'M4 2h1v1h-1zM3 3h1v1h-1zM5 3h1v1h-1zM2 4h1v1h-1zM6 4h1v1h-1zM1 5h1v1h-1zM7 5h1v1h-1z',
  right: 'M3 1h1v1h-1zM4 2h1v1h-1zM5 3h1v1h-1zM6 4h1v1h-1zM5 5h1v1h-1zM4 6h1v1h-1zM3 7h1v1h-1z',
  external: 'M3 1h5v1h-5zM7 2h1v1h-1zM6 3h2v1h-2zM5 4h1v1h-1zM7 4h1v1h-1zM4 5h1v1h-1zM7 5h1v1h-1zM3 6h1v1h-1zM7 6h1v1h-1zM2 7h1v1h-1zM1 8h1v1h-1z',
  home: 'M4 0h1v1h-1zM3 1h3v1h-3zM2 2h2v1h-2zM5 2h2v1h-2zM1 3h2v1h-2zM6 3h2v1h-2zM0 4h2v1h-2zM7 4h2v1h-2zM1 5h1v1h-1zM7 5h1v1h-1zM1 6h1v1h-1zM3 6h3v1h-3zM7 6h1v1h-1zM1 7h1v1h-1zM3 7h1v1h-1zM5 7h1v1h-1zM7 7h1v1h-1zM1 8h3v1h-3zM5 8h3v1h-3z',
  chart: 'M0 0h1v9h-1zM1 8h8v1h-8zM2 5h1v2h-1zM4 3h1v4h-1zM6 4h1v3h-1zM8 1h1v6h-1z',
  town: 'M5 0h4v1h-4zM5 1h1v1h-1zM8 1h1v1h-1zM2 2h1v1h-1zM5 2h2v1h-2zM8 2h1v1h-1zM1 3h3v1h-3zM5 3h1v1h-1zM8 3h1v1h-1zM0 4h1v1h-1zM4 4h3v1h-3zM8 4h1v1h-1zM0 5h1v1h-1zM2 5h1v1h-1zM5 5h1v1h-1zM8 5h1v1h-1zM0 6h1v1h-1zM5 6h2v1h-2zM8 6h1v1h-1zM0 7h1v1h-1zM2 7h2v1h-2zM5 7h1v1h-1zM8 7h1v1h-1zM0 8h9v1h-9z',
  wear: 'M2 0h2v1h-2zM5 0h2v1h-2zM1 1h7v1h-7zM0 2h9v1h-9zM0 3h1v1h-1zM2 3h5v1h-5zM8 3h1v1h-1zM2 4h5v1h-5zM2 5h5v1h-5zM2 6h5v1h-5zM2 7h5v1h-5zM2 8h5v1h-5z',
  build: 'M2 0h4v1h-4zM1 1h6v1h-6zM1 2h2v1h-2zM4 2h3v1h-3zM4 3h2v1h-2zM7 3h1v1h-1zM3 4h2v1h-2zM2 5h2v1h-2zM1 6h2v1h-2zM0 7h2v1h-2zM0 8h1v1h-1z',
  bookmark: 'M1 0h7v1h-7zM1 1h1v1h-1zM7 1h1v1h-1zM1 2h1v1h-1zM7 2h1v1h-1zM1 3h1v1h-1zM7 3h1v1h-1zM1 4h1v1h-1zM7 4h1v1h-1zM1 5h1v1h-1zM4 5h1v1h-1zM7 5h1v1h-1zM1 6h1v1h-1zM3 6h1v1h-1zM5 6h1v1h-1zM7 6h1v1h-1zM1 7h2v1h-2zM6 7h2v1h-2zM1 8h1v1h-1zM7 8h1v1h-1z',
  plus: 'M4 1h1v1h-1zM4 2h1v1h-1zM4 3h1v1h-1zM1 4h7v1h-7zM4 5h1v1h-1zM4 6h1v1h-1zM4 7h1v1h-1z',
  minus: 'M1 4h7v1h-7z',
  task: 'M0 0h7v1h-7zM0 2h4v1h-4zM6 3h1v1h-1zM0 4h3v1h-3zM6 4h1v1h-1zM4 5h5v1h-5zM6 6h1v1h-1zM0 7h3v1h-3zM6 7h1v1h-1z',
  capture: 'M1 0h4v1h-4zM7 0h2v1h-2zM0 1h1v1h-1zM6 1h3v1h-3zM0 2h1v1h-1zM5 2h3v1h-3zM0 3h1v1h-1zM4 3h3v1h-3zM0 4h1v1h-1zM3 4h3v1h-3zM8 4h1v1h-1zM0 5h1v1h-1zM3 5h2v1h-2zM8 5h1v1h-1zM0 6h1v1h-1zM8 6h1v1h-1zM0 7h1v1h-1zM8 7h1v1h-1zM1 8h7v1h-7z',
  notes: 'M1 0h7v1h-7zM1 1h1v1h-1zM3 1h1v1h-1zM7 1h1v1h-1zM1 2h1v1h-1zM3 2h1v1h-1zM5 2h1v1h-1zM7 2h1v1h-1zM1 3h1v1h-1zM3 3h1v1h-1zM7 3h1v1h-1zM1 4h1v1h-1zM3 4h1v1h-1zM5 4h1v1h-1zM7 4h1v1h-1zM1 5h1v1h-1zM3 5h1v1h-1zM7 5h1v1h-1zM1 6h1v1h-1zM3 6h1v1h-1zM7 6h1v1h-1zM1 7h1v1h-1zM3 7h1v1h-1zM7 7h1v1h-1zM1 8h7v1h-7z',
  library: 'M0 0h2v1h-2zM3 0h2v1h-2zM0 1h2v1h-2zM3 1h2v1h-2zM6 1h2v1h-2zM0 2h2v1h-2zM3 2h2v1h-2zM6 2h2v1h-2zM0 3h2v1h-2zM3 3h2v1h-2zM6 3h2v1h-2zM0 4h2v1h-2zM3 4h2v1h-2zM7 4h2v1h-2zM0 5h2v1h-2zM3 5h2v1h-2zM7 5h2v1h-2zM0 6h2v1h-2zM3 6h2v1h-2zM7 6h2v1h-2zM0 7h2v1h-2zM3 7h2v1h-2zM7 7h2v1h-2z',
  project: 'M0 1h4v1h-4zM0 2h1v1h-1zM4 2h5v1h-5zM0 3h1v1h-1zM8 3h1v1h-1zM0 4h9v1h-9zM0 5h1v1h-1zM8 5h1v1h-1zM0 6h1v1h-1zM8 6h1v1h-1zM0 7h9v1h-9z',
  decision: 'M1 0h1v1h-1zM1 1h1v1h-1zM6 1h1v1h-1zM1 2h1v1h-1zM6 2h1v1h-1zM1 3h6v1h-6zM1 4h1v1h-1zM1 5h6v1h-6zM6 6h1v1h-1zM4 7h5v1h-5zM6 8h1v1h-1z',
  knowledge: 'M0 1h3v1h-3zM6 1h3v1h-3zM0 2h1v1h-1zM3 2h1v1h-1zM5 2h1v1h-1zM8 2h1v1h-1zM0 3h1v1h-1zM4 3h1v1h-1zM8 3h1v1h-1zM0 4h1v1h-1zM4 4h1v1h-1zM8 4h1v1h-1zM0 5h1v1h-1zM4 5h1v1h-1zM8 5h1v1h-1zM0 6h3v1h-3zM4 6h1v1h-1zM6 6h3v1h-3zM3 7h3v1h-3z',
  review: 'M0 0h1v1h-1zM3 0h4v1h-4zM0 1h1v1h-1zM2 1h1v1h-1zM7 1h1v1h-1zM0 2h3v1h-3zM8 2h1v1h-1zM0 3h3v1h-3zM4 3h1v1h-1zM8 3h1v1h-1zM4 4h1v1h-1zM8 4h1v1h-1zM0 5h1v1h-1zM4 5h2v1h-2zM8 5h1v1h-1zM0 6h1v1h-1zM8 6h1v1h-1zM1 7h1v1h-1zM7 7h1v1h-1zM2 8h5v1h-5z',
  daily: 'M0 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h3v1h-3zM0 3h1v1h-1zM6 3h1v1h-1zM8 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM8 5h1v1h-1zM0 6h1v1h-1zM6 6h1v1h-1zM8 6h1v1h-1zM0 7h9v1h-9z',
  diary: 'M1 0h7v1h-7zM1 1h2v1h-2zM7 1h1v1h-1zM1 2h2v1h-2zM4 2h2v1h-2zM7 2h1v1h-1zM1 3h2v1h-2zM7 3h1v1h-1zM1 4h2v1h-2zM7 4h1v1h-1zM1 5h2v1h-2zM7 5h1v1h-1zM1 6h2v1h-2zM7 6h1v1h-1zM1 7h2v1h-2zM7 7h1v1h-1zM1 8h7v1h-7z',
  timeline: 'M1 0h1v1h-1zM0 1h3v1h-3zM4 1h5v1h-5zM1 2h1v1h-1zM1 3h1v1h-1zM0 4h3v1h-3zM4 4h4v1h-4zM1 5h1v1h-1zM1 6h1v1h-1zM0 7h3v1h-3zM4 7h5v1h-5zM1 8h1v1h-1z',
  source: 'M1 0h5v1h-5zM1 1h1v1h-1zM5 1h2v1h-2zM1 2h1v1h-1zM5 2h3v1h-3zM1 3h1v1h-1zM7 3h1v1h-1zM1 4h1v1h-1zM3 4h3v1h-3zM7 4h1v1h-1zM1 5h1v1h-1zM7 5h1v1h-1zM1 6h1v1h-1zM3 6h3v1h-3zM7 6h1v1h-1zM1 7h1v1h-1zM7 7h1v1h-1zM1 8h7v1h-7z',
  clock: 'M2 0h5v1h-5zM1 1h1v1h-1zM7 1h1v1h-1zM0 2h1v1h-1zM4 2h1v1h-1zM8 2h1v1h-1zM0 3h1v1h-1zM4 3h1v1h-1zM8 3h1v1h-1zM0 4h1v1h-1zM4 4h3v1h-3zM8 4h1v1h-1zM0 5h1v1h-1zM8 5h1v1h-1zM0 6h1v1h-1zM8 6h1v1h-1zM1 7h1v1h-1zM7 7h1v1h-1zM2 8h5v1h-5z',
  lock: 'M3 0h3v1h-3zM2 1h1v1h-1zM6 1h1v1h-1zM2 2h1v1h-1zM6 2h1v1h-1zM1 3h7v1h-7zM1 4h1v1h-1zM7 4h1v1h-1zM1 5h1v1h-1zM4 5h1v1h-1zM7 5h1v1h-1zM1 6h1v1h-1zM4 6h1v1h-1zM7 6h1v1h-1zM1 7h1v1h-1zM7 7h1v1h-1zM1 8h7v1h-7z',
  check: 'M8 1h1v1h-1zM7 2h2v1h-2zM6 3h2v1h-2zM0 4h1v1h-1zM5 4h2v1h-2zM0 5h2v1h-2zM4 5h2v1h-2zM1 6h4v1h-4zM2 7h2v1h-2z',
  calendar: 'M2 0h1v1h-1zM6 0h1v1h-1zM0 1h9v1h-9zM0 2h1v1h-1zM8 2h1v1h-1zM0 3h9v1h-9zM0 4h1v1h-1zM8 4h1v1h-1zM0 5h1v1h-1zM2 5h1v1h-1zM4 5h1v1h-1zM6 5h1v1h-1zM8 5h1v1h-1zM0 6h1v1h-1zM8 6h1v1h-1zM0 7h9v1h-9z',
  close: 'M1 1h1v1h-1zM7 1h1v1h-1zM2 2h1v1h-1zM6 2h1v1h-1zM3 3h1v1h-1zM5 3h1v1h-1zM4 4h1v1h-1zM3 5h1v1h-1zM5 5h1v1h-1zM2 6h1v1h-1zM6 6h1v1h-1zM1 7h1v1h-1zM7 7h1v1h-1z',
  copy: 'M0 0h6v1h-6zM0 1h1v1h-1zM5 1h1v1h-1zM0 2h1v1h-1zM3 2h6v1h-6zM0 3h1v1h-1zM3 3h1v1h-1zM8 3h1v1h-1zM0 4h1v1h-1zM3 4h1v1h-1zM8 4h1v1h-1zM0 5h4v1h-4zM8 5h1v1h-1zM3 6h1v1h-1zM8 6h1v1h-1zM3 7h1v1h-1zM8 7h1v1h-1zM3 8h6v1h-6z',
  moon: 'M3 0h3v1h-3zM1 1h3v1h-3zM1 2h2v1h-2zM0 3h3v1h-3zM0 4h3v1h-3zM0 5h3v1h-3zM8 5h1v1h-1zM1 6h3v1h-3zM7 6h2v1h-2zM1 7h7v1h-7zM3 8h3v1h-3z',
  sun: 'M0 0h1v1h-1zM4 0h1v1h-1zM8 0h1v1h-1zM1 1h1v1h-1zM7 1h1v1h-1zM3 2h3v1h-3zM2 3h1v1h-1zM6 3h1v1h-1zM0 4h1v1h-1zM2 4h1v1h-1zM6 4h1v1h-1zM8 4h1v1h-1zM2 5h1v1h-1zM6 5h1v1h-1zM3 6h3v1h-3zM1 7h1v1h-1zM7 7h1v1h-1zM0 8h1v1h-1zM4 8h1v1h-1zM8 8h1v1h-1z',
  tune: 'M2 1h2v1h-2zM0 2h6v1h-6zM7 2h2v1h-2zM2 3h2v1h-2zM5 5h2v1h-2zM0 6h3v1h-3zM4 6h5v1h-5zM5 7h2v1h-2z',
  shuffle: 'M6 0h1v1h-1zM0 1h3v1h-3zM6 1h2v1h-2zM3 2h1v1h-1zM5 2h4v1h-4zM4 3h1v1h-1zM6 3h2v1h-2zM4 4h1v1h-1zM6 4h1v1h-1zM3 5h1v1h-1zM5 5h2v1h-2zM0 6h3v1h-3zM5 6h4v1h-4zM6 7h2v1h-2zM6 8h1v1h-1z',
  quote: 'M0 1h3v1h-3zM5 1h3v1h-3zM0 2h1v1h-1zM2 2h1v1h-1zM5 2h1v1h-1zM7 2h1v1h-1zM0 3h3v1h-3zM5 3h3v1h-3zM2 4h1v1h-1zM7 4h1v1h-1zM2 5h1v1h-1zM7 5h1v1h-1zM1 6h1v1h-1zM6 6h1v1h-1z',
  link: 'M5 0h3v1h-3zM4 1h1v1h-1zM8 1h1v1h-1zM6 2h1v1h-1zM8 2h1v1h-1zM2 3h2v1h-2zM5 3h1v1h-1zM8 3h1v1h-1zM1 4h1v1h-1zM4 4h1v1h-1zM7 4h1v1h-1zM0 5h1v1h-1zM3 5h1v1h-1zM5 5h2v1h-2zM0 6h1v1h-1zM2 6h1v1h-1zM0 7h1v1h-1zM4 7h1v1h-1zM1 8h3v1h-3z',
  focus: 'M0 0h3v1h-3zM6 0h3v1h-3zM0 1h1v1h-1zM8 1h1v1h-1zM0 2h1v1h-1zM8 2h1v1h-1zM0 6h1v1h-1zM8 6h1v1h-1zM0 7h1v1h-1zM8 7h1v1h-1zM0 8h3v1h-3zM6 8h3v1h-3z',
  exit: 'M2 0h1v1h-1zM6 0h1v1h-1zM2 1h1v1h-1zM6 1h1v1h-1zM0 2h3v1h-3zM6 2h3v1h-3zM0 6h3v1h-3zM6 6h3v1h-3zM2 7h1v1h-1zM6 7h1v1h-1zM2 8h1v1h-1zM6 8h1v1h-1z',
  list: 'M0 1h1v1h-1zM2 1h7v1h-7zM0 4h1v1h-1zM2 4h7v1h-7zM0 7h1v1h-1zM2 7h7v1h-7z',
  keyboard: 'M0 1h9v1h-9zM0 2h1v1h-1zM8 2h1v1h-1zM0 3h1v1h-1zM2 3h1v1h-1zM4 3h1v1h-1zM6 3h1v1h-1zM8 3h1v1h-1zM0 4h1v1h-1zM8 4h1v1h-1zM0 5h1v1h-1zM2 5h5v1h-5zM8 5h1v1h-1zM0 6h1v1h-1zM8 6h1v1h-1zM0 7h9v1h-9z',
  edit: 'M6 0h2v1h-2zM5 1h4v1h-4zM4 2h1v1h-1zM6 2h3v1h-3zM3 3h1v1h-1zM7 3h1v1h-1zM2 4h1v1h-1zM6 4h1v1h-1zM1 5h1v1h-1zM5 5h1v1h-1zM1 6h1v1h-1zM4 6h1v1h-1zM1 7h3v1h-3z',
  info: 'M2 0h5v1h-5zM1 1h1v1h-1zM7 1h1v1h-1zM0 2h1v1h-1zM4 2h1v1h-1zM8 2h1v1h-1zM0 3h1v1h-1zM8 3h1v1h-1zM0 4h1v1h-1zM3 4h2v1h-2zM8 4h1v1h-1zM0 5h1v1h-1zM4 5h1v1h-1zM8 5h1v1h-1zM0 6h1v1h-1zM3 6h3v1h-3zM8 6h1v1h-1zM1 7h1v1h-1zM7 7h1v1h-1zM2 8h5v1h-5z',
  reread: 'M1 0h5v1h-5zM0 1h1v1h-1zM6 1h1v1h-1zM0 2h1v1h-1zM3 2h1v1h-1zM6 2h1v1h-1zM0 3h1v1h-1zM3 3h2v1h-2zM6 3h1v1h-1zM0 4h1v1h-1zM6 4h1v1h-1zM1 5h5v1h-5zM7 5h1v1h-1zM7 6h1v1h-1zM5 7h4v1h-4zM7 8h1v1h-1z',
  side: 'M0 1h9v1h-9zM0 2h1v1h-1zM5 2h1v1h-1zM8 2h1v1h-1zM0 3h1v1h-1zM5 3h2v1h-2zM8 3h1v1h-1zM0 4h1v1h-1zM5 4h1v1h-1zM8 4h1v1h-1zM0 5h1v1h-1zM5 5h2v1h-2zM8 5h1v1h-1zM0 6h1v1h-1zM5 6h1v1h-1zM8 6h1v1h-1zM0 7h9v1h-9z',
  flag: 'M1 0h2v1h-2zM1 1h6v1h-6zM1 2h7v1h-7zM1 3h6v1h-6zM1 4h2v1h-2zM1 5h1v1h-1zM1 6h1v1h-1zM1 7h1v1h-1zM0 8h3v1h-3z',
  ellipsis: 'M0 4h1v1h-1zM4 4h1v1h-1zM8 4h1v1h-1z',
}
export const icon = (name, size = 18) =>
  `<svg class="ico i-${h(name)}" width="${size < 14 ? 9 : 18}" height="${size < 14 ? 9 : 18}" viewBox="0 0 9 9" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path class="px" d="${paths[name] || paths.source}"/><path class="ln" transform="scale(.375)" d="${lines[name] || lines.source}"/></svg>`
export const action = (id, label, glyph, extra = '', size = 18, attrs = '') =>
  `<button type="button" class="icon-btn ${extra}" data-act="${id}" aria-label="${h(label)}" title="${h(label)}" ${attrs}>${icon(glyph, size)}</button>`
export const saveButton = (page) => {
  if (S.desk.readOnly || !S.cards.has(page)) return ''
  const on = !!saved(page)
  return action(
    'save',
    on ? '取消收藏' : '收藏',
    'bookmark',
    on ? 'inked' : '',
    18,
    `data-page="${h(page)}" aria-pressed="${on}"`
  )
}
export const go = (url, label, glyph = 'arrow') =>
  `<a class="go" href="${h(url)}">${h(label)}${icon(glyph, 15)}</a>`
export const empty = (text, action = '') => `<div class="empty"><p>${h(text)}</p>${action}</div>`
export const heading = (title, aside = '', count = '') =>
  `<div class="heading"><h2>${h(title)}${count !== '' ? `<small>${h(count)}</small>` : ''}</h2>${aside}</div>`
export const preview = (page, title, extra = '', attrs = '') =>
  `<button type="button" class="preview ${extra}" data-act="preview" data-page="${h(page)}" ${attrs}>${h(title)}${icon('side', 15)}</button>`
export const label = (item) => h(roles[item.role] || item.room || '笔记')
export const tabs = (view, values, params, key) =>
  `<div class="tabs">${values.map(([value, text]) => `<a ${String(params[key] || '') === value ? 'aria-current="page"' : ''} href="${h(route(view, { ...params, [key]: value }))}">${h(text)}</a>`).join('')}</div>`
export const option = (id, name, current) =>
  `<option value="${h(id)}" ${id === current ? 'selected' : ''}>${h(name)}</option>`
export const unquote = (s) => s.trim().replace(/^(?:"(.+)"|“(.+)”|「(.+)」)$/, '$1$2$3')
export const stem = (s, q) => {
  if (!q) return h(s)
  const words = unquote(q)
    .split(/\s+/)
    .slice(0, 8)
    .map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean)
  if (!words.length) return h(s)
  const parts = String(s).split(new RegExp('(' + words.join('|') + ')', 'ig'))
  return parts.map((x, i) => (i % 2 ? '<mark>' + h(x) + '</mark>' : h(x))).join('')
}

async function fetched(path, config = {}) {
  let res
  try {
    res = await fetch('/api/' + path, {
      ...config,
      cache: 'no-store',
      headers: {
        'X-Library-Key': key,
        ...(personal && (/^(personal\/|life)/.test(path) || path === 'desk/settings')
          ? { 'X-Inbox-Key': inboxKey }
          : {}),
        ...(config.body ? { 'Content-Type': 'application/json' } : {}),
        ...config.headers,
      },
    })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw Error('本机服务连接中断，请重新打开第二大脑。')
  }
  if (!res.ok) throw Object.assign(Error(await res.text()), { status: res.status })
  return res
}
const request = async (path, config) => (await fetched(path, config)).json()
// The boards: rows, whole files and spreadsheets.
export const lifePost = (name, data) => request('life/' + name, { method: 'POST', body: JSON.stringify(data) })
export const lifeUpload = (file, book) =>
  request('life/upload', {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name), 'X-Book': book },
  })
export const lifeSheet = async (kind) => (await fetched('life/sheet?kind=' + kind)).blob()
export function api(name, params = {}, signal) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) qs.set(k, v)
  return request(name + '?' + qs, { signal })
}
export const post = (name, data, keepalive = false) =>
  request('desk/' + name, { method: 'POST', body: JSON.stringify(data), keepalive })
let change = 0
export async function refreshDesk() {
  const version = ++change
  const desk = await api('desk')
  if (change === version) S.desk = desk
}
export async function update(name, data) {
  const result = await post(name, data)
  await refreshDesk()
  return result
}
let hide
export function toast(message, link = '', label = '', button = null) {
  const node = $('#toast')
  clearTimeout(hide)
  node.innerHTML = `<span>${h(message)}</span>${link ? `<a href="${h(link)}">${h(label)}</a>` : ''}${button ? `<button type="button" data-act="${h(button.act)}" data-id="${h(button.id)}">${h(button.label)}</button>` : ''}`
  node.hidden = false
  hide = setTimeout(() => (node.hidden = true), link || button ? 4800 : 3000)
}
export function problem(error) {
  if (error.name === 'AbortError') return
  const active = composer.open ? composer : panel.open ? panel : null
  if (!active) return toast(error.message)
  let box = $('.inline-error', active)
  if (!box) {
    box = document.createElement('p')
    box.className = 'inline-error'
    box.setAttribute('role', 'alert')
    active.append(box)
  }
  box.textContent = error.message
}
