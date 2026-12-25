// The town page: a map to walk around in, a build mode, and doors into the rest of the desk.
import {
  $,
  all,
  S,
  h,
  main,
  api,
  post,
  icon,
  go,
  route,
  pageLink,
  linkFor,
  stateOf,
  clip,
  when,
  option,
  toast,
  problem,
  personal,
} from './ui.js'
import { build, canvas, folk, hash, layout, mascot, resolve, spray, useModels } from './pixel.js'
import { adder, card as projectCard, dock, openJobs, row as jobRow, whereOf } from './board.js'
import * as land from './land.js'
import * as lamp from './lamp.js'
import { wearing } from './lamp.js'

const { W, H } = land
const STEPS = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8]
const VIEW_NAMES = { home: '书桌', inbox: '汇总', review: '日报', library: '知识库', notes: '手记', timeline: '时间线', life: '看板' }
const SIDE = 'lamp tree boxes bench bike letterbox books papers reeds car'.split(' ')
const cam = { x: 0, y: 0, k: 0 }
let world = null,
  worldKey = '',
  view = null,
  building = false,
  chosen = '',
  panel = '',
  drag = null,
  hover = '',
  walkers = [],
  settled = {},
  splash = {},
  frame = 0,
  painted = 0,
  busy = false
const still = matchMedia('(prefers-reduced-motion: reduce)')
const night = () => document.documentElement.dataset.theme === 'night'

/* Data */
export async function load() {
  S.town = await api('town').catch(() => null)
  useModels(S.town?.models)
}
const places = () => S.town?.town.places || []
const find = (id) => places().find((p) => p.id === id)
const standing = () => places().filter((p) => !p.stored)
const planOf = (p) => resolve(p.plan, S.town.templates)
export const homeOf = (project) => project && places().find((p) => p.projects?.includes(project))
const doorOf = (name) => places().find((p) => p.opens === name && !p.stored)
const projectsOf = (p) =>
  (p.projects || []).map((id) => S.home.projects.find((item) => item.project === id)).filter(Boolean)
const unhoused = () => S.home.projects.filter((p) => !homeOf(p.project))
const tasksOf = (p, done) => S.desk.notes.filter((n) => n.kind === '待办' && n.done === done && whereOf(n) === p)
// "图书馆" finds 城南图书馆, and the other way round.
export function placeNamed(who = '') {
  if (who.length < 2) return
  return places()
    .filter((p) => !p.opens && (p.name.includes(who) || (p.name.length > 1 && who.includes(p.name))))
    .sort((a, b) => b.name.length - a.name.length)[0]
}
const sceneOf = (p) => planOf(p).scene
const hubPlace = () => standing().find((p) => p.opens === 'home' && sceneOf(p) === 'hub') || standing().find((p) => sceneOf(p) === 'hub')

const art = new Map()
function artOf(p) {
  const plan = planOf(p)
  const key = JSON.stringify(plan)
  if (!art.has(key)) {
    if (art.size > 160) art.clear()
    art.set(key, build(plan))
  }
  return art.get(key)
}
async function send(data) {
  busy = true
  try {
    const result = await post('town', { revision: S.town.revision, ...data })
    Object.assign(S.town, result)
    return true
  } catch (error) {
    if (error.status === 409) await load()
    problem(error)
    return false
  } finally {
    busy = false
  }
}

/* World */
function survey() {
  const key = S.town.revision + JSON.stringify(standing().map((p) => [p.id, p.x, p.y]))
  if (world && worldKey === key) return world
  const mask = world?.seed === S.town.town.seed ? world.mask : land.terrain(S.town.town.seed)
  const list = [],
    moved = {}
  const waiting = []
  for (const p of standing()) {
    const plan = planOf(p)
    const item = { id: p.id, place: p, x: p.x, y: p.y, plan, art: artOf(p), box: layout(plan) }
    if (p.x == null) waiting.push(item)
    else list.push(item)
  }
  const hub = list.find((p) => p.place.opens === 'home') || list[0]
  for (const item of waiting) {
    const spot = land.findSpot(mask, item.box, list, hub)
    if (!spot) continue
    Object.assign(item, spot)
    moved[item.id] = [spot.x, spot.y]
    list.push(item)
  }
  const square = hub || list[0]
  const { paths } = land.roads(mask, list, square)
  const ground = land.paint(mask, list, square, paths)
  const trees = land.woods(mask, list, square, ground)
  world = { seed: S.town.town.seed, mask, list, hub: square, paths, ground, trees }
  world.still = [...trees, ...list].sort((a, b) => a.y - b.y)
  worldKey = key
  if (Object.keys(moved).length && !S.desk.readOnly && !busy) send({ op: 'settle', spots: moved }).then(() => (worldKey = ''))
  return world
}

/* Drawing. The page and the cover on the desk share it. */
let halo
function lamps() {
  if (halo) return halo
  const [node, ctx] = canvas(160, 80)
  for (let j = 0; j < 80; j += 4)
    for (let i = 0; i < 160; i += 4) {
      const d = Math.hypot((i - 78) / 80, (j - 38) / 40)
      const level = Math.floor((1 - d) * 4 + hash(i, j) * 0.7)
      if (level > 0) (ctx.fillStyle = `rgba(255,184,92,${level * 0.045})`), ctx.fillRect(i, j, 4, 4)
    }
  return (halo = node)
}
// The chosen models do the walking. Without a hub it is three townsfolk.
const cast = new Map()
function workers() {
  settled = Object.fromEntries(world.list.map(({ id, place }) => [id, projectsOf(place).map((p) => ({ id: p.project, name: p.title }))]))
  const team = hubPlace() ? planOf(hubPlace()).models.filter((id) => S.town.models[id]) : []
  for (const id of team) if (!cast.has(id)) cast.set(id, mascot(id))
  if (!team.length && !cast.has('folk')) cast.set('folk', folk())
  walkers = team.length ? team.map((id) => cast.get(id)) : cast.get('folk')
  return world.list
    .filter((p) => p !== world.hub && world.paths.has(p.id) && tasksOf(p.place, false).some((n) => stateOf(n) === 'doing'))
    .slice(0, 6)
    .map((p, n) => {
      const path = world.paths.get(p.id)
      return { path, n, long: land.length(path) }
    })
}
function stride(walker, t) {
  const speed = 26,
    trip = walker.long / speed,
    turn = trip * 2 + 14
  const at = (t + walker.n * 5) % turn
  let x,
    y,
    bob = 0,
    work = false
  if (at < trip) [x, y] = land.along(walker.path, walker.long - at * speed)
  else if (at < trip + 10) ([x, y] = walker.path[0]), (work = true)
  else if (at < trip * 2 + 10) [x, y] = land.along(walker.path, (at - trip - 10) * speed)
  else [x, y] = walker.path.at(-1)
  bob = Math.sin(t * (work ? 6 : 11)) > 0.2 ? 2 : 0
  return { x, y, bob, work }
}
function drawFolk(ctx, walker, t, mode) {
  const { x, y, bob, work } = stride(walker, t)
  return {
    y: y + 1,
    draw() {
      const look = walkers[walker.n % walkers.length]
      ctx.fillStyle = 'rgba(30,36,60,.25)'
      ctx.fillRect(Math.round(x) - 8, Math.round(y) - 2, 16, 4)
      ctx.drawImage(look[mode], Math.round(x) - look.w / 2, Math.round(y) - look.h + 2 - bob)
      if (!work) return
      ctx.fillStyle = '#ffe28a'
      const rise = Math.floor((t * 1.6) % 1 * 5) * 2
      for (const n of [-1, 0, 1]) ctx.fillRect(Math.round(x) + n * 8, Math.round(y) - 26 - rise + Math.abs(n) * 2, 2, 2)
    },
  }
}
const potsOf = (item) => Math.min(6, tasksOf(item.place, true).length)
const splashOf = (item, t) => 1 + 1.8 * Math.max(0, 1 - (t - (splash[item.id] ?? -9)) / 1.6)
function paint(ctx, eye, cw, ch, t, options = {}) {
  if (wearing()) {
    const team = hubPlace() ? lamp.crewOf(planOf(hubPlace())) : []
    return lamp.paint(ctx, world, eye, cw, ch, t, {
      ...options,
      drag,
      dpr: dpr(),
      look: wearing(),
      residents: settled,
      walkers: (options.folk || []).map((w) => ({ ...stride(w, t), n: w.n, model: team[w.n % team.length] })),
      pots: potsOf,
      splash: (item) => splashOf(item, t),
    })
  }
  const { k } = eye
  const mode = night() ? 'night' : 'day'
  const ox = Math.round(eye.x * k - cw / 2),
    oy = Math.round(eye.y * k - ch / 2)
  ctx.setTransform(k, 0, 0, k, -ox, -oy)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(world.ground[mode], 0, 0)
  if (t) {
    ctx.fillStyle = mode === 'night' ? '#9fc4d8' : '#d5efe6'
    for (let i = 0; i < 130; i++) {
      const x = Math.floor(hash(i, 7) * (W / 4)) * 4,
        y = Math.floor(hash(i, 9) * (H / 4)) * 4
      const cell = (a, b) => world.mask[Math.floor((y + b) / 4) * (W / 4) + Math.floor((x + a) / 4)]
      if (Math.sin(t * 1.3 + i * 1.9) > 0.62 && !cell(0, 0) && !cell(8, 0) && !cell(-8, 0) && !cell(0, 8)) ctx.fillRect(x, y, 6, 2)
    }
  }
  if (options.grid) {
    ctx.fillStyle = mode === 'night' ? 'rgba(255,255,255,.13)' : 'rgba(255,255,255,.3)'
    for (let y = 16; y < H; y += 32) for (let x = 16; x < W; x += 32) ctx.fillRect(x, y, 2, 2)
  }
  const moving = (options.folk || []).map((w) => drawFolk(ctx, w, t, mode)).sort((a, b) => a.y - b.y)
  let next = 0
  for (const item of world.still) {
    while (next < moving.length && moving[next].y <= item.y) moving[next++].draw()
    if (!item.place) {
      ctx.drawImage(item.art[mode], item.x - 16, item.y - 42)
      continue
    }
    if (drag?.item === item && drag.moved) continue
    if (options.chosen === item.id) ring(ctx, item.art, item.x, item.y)
    ctx.drawImage(item.art[mode], item.x - item.art.ox, item.y - item.art.oy)
    if (sceneOf(item.place) === 'fountain') spray(ctx, item.x, item.y, t || 3.2, splashOf(item, t))
    const pots = potsOf(item)
    for (let i = 0; i < pots; i++)
      ctx.drawImage(land.pot(i)[mode], item.x - item.box.w / 2 + 2 + i * 12, item.y - 10)
  }
  while (next < moving.length) moving[next++].draw()
  if (mode === 'night') {
    ctx.globalCompositeOperation = 'lighter'
    for (const p of world.list) ctx.drawImage(lamps(), p.x - 80, p.y - 44)
    ctx.globalCompositeOperation = 'source-over'
  }
  if (drag?.item && drag.moved && options.grid) {
    const { item, x, y, ok } = drag
    const f = land.footprint({ x, y }, item.box)
    ctx.fillStyle = ok ? 'rgba(255,243,184,.5)' : 'rgba(196,69,58,.55)'
    ctx.fillRect(f.l, y - 18, f.r - f.l, f.b - y + 18)
    ctx.globalAlpha = ok ? 1 : 0.7
    ctx.drawImage(item.art[mode], x - item.art.ox, y - item.art.oy)
    ctx.globalAlpha = 1
  }
}
function ring(ctx, picture, x, y) {
  if (!picture.ring) {
    const [node, pen] = canvas(picture.w + 8, picture.h + 8)
    for (const [a, b] of [[0, 4], [8, 4], [4, 0], [4, 8], [2, 2], [6, 2], [2, 6], [6, 6]]) pen.drawImage(picture.day, a, b)
    pen.globalCompositeOperation = 'source-in'
    pen.fillStyle = '#fff3b8'
    pen.fillRect(0, 0, node.width, node.height)
    picture.ring = node
  }
  ctx.drawImage(picture.ring, x - picture.ox - 4, y - picture.oy - 4)
}

/* Camera */
const dpr = () => window.devicePixelRatio || 1
const floorStep = () => {
  const need = Math.max(view.width / W, view.height / H)
  return STEPS.find((s) => s >= need) || STEPS.at(-1)
}
function clampCamera() {
  const a = view.width / cam.k / 2,
    b = view.height / cam.k / 2
  cam.x = Math.max(a, Math.min(W - a, cam.x))
  cam.y = Math.max(b, Math.min(H - b, cam.y))
}
function resize() {
  if (!view) return
  const box = view.parentElement.getBoundingClientRect()
  if (box.width < 10) return
  view.width = Math.round(box.width * dpr())
  view.height = Math.round(box.height * dpr())
  view.style.width = view.width / dpr() + 'px'
  view.style.height = view.height / dpr() + 'px'
  const low = floorStep()
  if (!cam.k) {
    cam.k = Math.max(low, STEPS.findLast((s) => s <= 1.5 * dpr()) || 1)
    cam.x = world.hub?.x ?? W / 2
    cam.y = (world.hub?.y ?? H / 2) - 30
  }
  if (cam.k < low) cam.k = low
  clampCamera()
  redraw()
}
function zoom(by, point) {
  const low = STEPS.indexOf(floorStep())
  const now = STEPS.indexOf(cam.k)
  const next = STEPS[Math.max(low, Math.min(STEPS.length - 1, now + by))]
  if (next === cam.k) return
  if (point) {
    const spot = toWorld(...point)
    cam.x = spot[0] - ((point[0] * dpr() - view.width / 2) / next)
    cam.y = spot[1] - ((point[1] * dpr() - view.height / 2) / next)
  }
  cam.k = next
  clampCamera()
  redraw()
}
const toWorld = (x, y) => [
  cam.x + (x * dpr() - view.width / 2) / cam.k,
  cam.y + (y * dpr() - view.height / 2) / cam.k,
]
function pick(x, y) {
  const [X, Y] = toWorld(x, y)
  if (wearing()) return lamp.pick(world, X, Y, cam.k)
  return world.list
    .slice()
    .sort((a, b) => b.y - a.y)
    .find((p) => X > p.x - p.art.ox + 2 && X < p.x - p.art.ox + p.art.w - 2 && Y > p.y - p.art.oy && Y < p.y + 6)
}
let crowd = []
function tick(now) {
  frame = 0
  if (!view?.isConnected || document.hidden) return
  if (now - painted > 38) {
    painted = now
    paint(view.getContext('2d'), cam, view.width, view.height, still.matches ? 0 : now / 1000, {
      grid: building,
      chosen: chosen || hover,
      folk: still.matches ? [] : crowd,
    })
  }
  if (!still.matches) frame = requestAnimationFrame(tick)
}
function redraw() {
  painted = 0
  if (!frame && view) frame = requestAnimationFrame(tick)
}

/* Page */
const docked = () => localStorage.getItem('town-dock') !== 'off'
// Work changed: redraw the list, the open card and who is walking, but keep the map and the camera.
export function sync() {
  if (!view) return
  const node = $('#town-dock'),
    { scrollTop } = node
  // A half-written job stays in its box.
  const typed = all('.job-add input', node).map((input) => input.value)
  node.innerHTML = dock()
  all('.job-add input', node).forEach((input, i) => (input.value = typed[i] || ''))
  node.scrollTop = scrollTop
  crowd = workers()
  const { scrollTop: at } = $('#town-card')
  render()
  $('#town-card').scrollTop = at
}
export function screen() {
  if (!S.town) return `<div class="browse failure"><h1>小镇</h1><p>暂时读不到 town.json。可运行 ./brain town check 查看原因。</p>${go('#home', '回到书桌')}</div>`
  return `<section class="town ${docked() ? '' : 'no-dock'}" aria-label="小镇"><div class="town-stage">
    <canvas id="town-map" tabindex="0" role="img" aria-label="小镇地图。方向键移动，加减号缩放，楼名单里可以用键盘打开每栋楼。"></canvas>
    <div class="town-name"><h1>${h(S.town.town.name)}</h1><span id="town-hint"></span></div>
    <div class="town-tools" role="toolbar" aria-label="小镇工具">
      ${S.desk.readOnly ? '' : `<button class="secondary" data-town="build" aria-pressed="${building}">${icon('build', 16)}<span>建造</span></button>`}
      <button class="secondary" data-town="dock" aria-pressed="${docked()}">${icon('task', 16)}<span>手上的活</span></button>
      <button class="secondary" data-town="list">${icon('list', 16)}<span>楼名单</span></button>
      <button class="icon-btn" data-town="wear" aria-label="换装" title="换装">${icon('wear', 18)}</button>
      <button class="icon-btn" data-town="in" aria-label="放大" title="放大">${icon('plus', 18)}</button>
      <button class="icon-btn" data-town="out" aria-label="缩小" title="缩小">${icon('minus', 18)}</button>
    </div>
    <aside class="town-card" id="town-card" aria-live="polite" hidden></aside>
    <div class="town-tray" id="town-tray" hidden></div></div>
    <aside class="town-dock" id="town-dock" aria-label="手上的活">${dock()}</aside>
  </section>`
}
export function mount(name, stay, params) {
  if (name !== 'town' || !S.town) return
  survey()
  view = $('#town-map')
  crowd = workers()
  bind()
  resize()
  if (!stay || params.at !== mount.last) {
    const target = find(params.at) || homeOf(params.project)
    mount.last = params.at
    if (target && !target.stored) open(target.id, true)
    else if (target?.stored) toast(target.name + ' 收在仓库里，点「建造」可以摆出来')
    else if (!stay) shut()
  }
  render()
}
export function leave(next) {
  if (frame) cancelAnimationFrame(frame)
  frame = 0
  drag = null
  view = null
  if (next !== 'town') {
    building = false
    chosen = panel = hover = ''
    mount.last = undefined
  }
}
function look(p) {
  const item = world.list.find((q) => q.id === p)
  if (!item) return
  const wide = view.parentElement.clientWidth > 760
  cam.x = item.x + (wide ? (180 * dpr()) / cam.k : 0)
  cam.y = item.y - 30 + (wide ? 0 : (view.height * 0.2) / cam.k)
  clampCamera()
}
function open(id, move = false) {
  chosen = id
  panel = building ? 'edit' : 'place'
  if (move) look(id)
  render()
}
function shut() {
  chosen = panel = ''
  render()
}
function render() {
  if (!view) return
  const card = $('#town-card'),
    tray = $('#town-tray')
  const left = unhoused().length
  $('#town-hint').innerHTML = building
    ? '拖楼搬家，点楼改样子'
    : left
      ? `<button class="text-btn" data-town="unhoused">${left} 个项目还没安家</button>`
      : ''
  const title = $('.town-name h1')
  if (building && !$('input', title))
    title.innerHTML = `<input id="town-title" value="${h(S.town.town.name)}" maxlength="16" aria-label="小镇的名字" autocomplete="off">`
  else if (!building) title.textContent = S.town.town.name
  const button = $('[data-town=build]')
  if (button) {
    button.setAttribute('aria-pressed', building)
    $('span', button).textContent = building ? '完工' : '建造'
  }
  const p = find(chosen)
  const body =
    panel === 'wear' ? closet() : panel === 'list' ? roster() : panel === 'unhoused' ? moving() : p && panel === 'edit' ? editor(p) : p && panel === 'place' && sceneOf(p) !== 'fountain' ? visit(p) : ''
  card.hidden = !body
  card.innerHTML = body && `<button class="icon-btn town-close" data-town="close" aria-label="关闭" title="关闭">${icon('close', 16)}</button>${body}`
  tray.hidden = !building
  if (building) tray.innerHTML = warehouse()
  $('[data-town=wear]').setAttribute('aria-pressed', panel === 'wear')
  decorate(view.parentElement)
  view.parentElement.classList.toggle('with-tray', building)
  const town = view.closest('.town')
  if (town.classList.contains('is-building') !== building) {
    town.classList.toggle('is-building', building)
    resize()
  }
  redraw()
}

/* Cards */
const house = (p, extra = '') => `<canvas class="house ${extra}" data-house="${h(p.id)}" aria-hidden="true"></canvas>`
function closet() {
  return `<header><h2>换装</h2><p>楼、人和路都不变，只换画法。森、冰、月都是夜里。</p></header>
    <div class="town-wear" role="group" aria-label="小镇的画法">${lamp.wardrobe()
      .map(([id, name]) => `<button data-act="wear" data-value="${id}" aria-pressed="${wearing() === id}"><canvas data-swatch="${id}" aria-hidden="true"></canvas>${name}</button>`)
      .join('')}</div>`
}
// Pick which models stand at the hub. They also do the walking.
function crewPicker(p) {
  const team = planOf(p).models
  return `<div class="town-crew" role="group" aria-label="用哪些模型">${Object.entries(S.town.models)
    .map(([id, m]) => `<button data-town="model" data-id="${h(p.id)}" data-model="${h(id)}" aria-pressed="${team.includes(id)}" ${S.desk.readOnly ? 'disabled' : ''}><canvas data-mascot="${h(id)}" aria-hidden="true"></canvas>${h(m.name)}</button>`)
    .join('')}</div>`
}
function visit(p) {
  if (sceneOf(p) === 'hub' && !p.opens) return `<header><h2>${h(p.name)}</h2></header>${crewPicker(p)}`
  if (p.opens) return publicCard(p)
  const list = projectsOf(p),
    jobs = tasksOf(p, false)
  return `<header><h2>${h(p.name)}</h2>${p.note ? `<p>${h(p.note)}</p>` : ''}</header>
    ${adder('', p.name)}
    ${jobs.length ? `<ul class="town-jobs">${jobs.map((n) => jobRow(n)).join('')}</ul>` : ''}
    ${list.length ? list.map((item) => projectCard(item, true)).join('') : jobs.length ? '' : `<p class="hint">这里还没有项目。${S.desk.readOnly ? '' : '点「建造」再点这栋楼，可以让项目搬进来。'}</p>`}
    ${p.page && S.cards.has(p.page) ? go(pageLink(p.page), '看这一家的笔记', 'source') : ''}`
}
function publicCard(p) {
  const row = (link, title, side = '') => `<li><a href="${h(link)}"><strong>${h(clip(title, 46))}</strong>${side ? `<span>${h(side)}</span>` : ''}</a></li>`
  const issue = S.home.latest[0]
  const rows = {
    home: () => [],
    review: () => (issue ? (S.home.headlines.length ? S.home.headlines.slice(0, 3).map((l) => row(pageLink(issue.vault_path), l.title)) : [row(pageLink(issue.vault_path), issue.title, when(issue.date))]) : []),
    library: () => S.desk.history.slice(0, 3).filter((r) => S.cards.has(r.page)).map((r) => row(pageLink(r.page), S.cards.get(r.page).title, '最近读过')),
    notes: () => S.desk.notes.slice(0, 4).map((n) => row(route('notes', { id: n.id }), n.text || n.quote, n.kind + ' · ' + when(n.created))),
    timeline: () => S.home.events.slice(0, 4).map((e) => row(linkFor(e.path), e.summary, when(e.day) + ' · ' + e.kind)),
    inbox: () => [],
    life: () => [],
  }[p.opens]()
  const blank = {
    home: '',
    review: '还没有日报。',
    library: `${S.items.length} 篇笔记都在这里。`,
    notes: '还没有手记。',
    timeline: '还没有登记事件。',
    inbox: personal ? '邮件、群聊和课程的汇总送到这里。' : '从第二大脑启动窗口进入才能看汇总。',
    life: '钱、身体和助手都在这里。',
  }[p.opens]
  return `<header><h2>${h(p.name)}</h2>${p.opens === 'home' && openJobs().length ? `<p>手上 ${openJobs().length} 件活</p>` : ''}</header>${sceneOf(p) === 'hub' ? crewPicker(p) : ''}
    ${rows.length ? `<ul class="town-projects">${rows.join('')}</ul>` : blank && `<p class="hint">${blank}</p>`}
    <a class="primary" href="#${p.opens}">进${h(VIEW_NAMES[p.opens])} ${icon('arrow', 16)}</a>`
}
function roster() {
  const list = standing()
  return `<header><h2>楼名单</h2><p>${list.length} 栋</p></header><ul class="town-roster">${list
    .map((p) => `<li><button data-town="visit" data-id="${h(p.id)}">${house(p, 'tiny')}<span><strong>${h(p.name)}</strong><small>${h(p.opens ? VIEW_NAMES[p.opens] : p.projects?.length ? projectsOf(p).length + ' 个项目' : p.note || '')}</small></span></button></li>`)
    .join('')}</ul>`
}
function moving() {
  const list = unhoused()
  const homes = places().filter((p) => !p.opens)
  return `<header><h2>还没安家的项目</h2><p>选一栋楼，或给它盖一栋。</p></header>
    <ul class="town-projects">${list
      .map(
        (item) => `<li><a href="${pageLink(item.vault_path)}"><strong>${h(item.title)}</strong></a>
      ${S.desk.readOnly ? '' : `<div class="actions"><select data-settle="${h(item.project)}" aria-label="${h(item.title)} 搬进">${option('', '搬进…', '')}${homes.map((p) => option(p.id, p.name, '')).join('')}</select>
        <button class="text-btn" data-town="found" data-project="${h(item.project)}">${icon('plus', 15)}盖一栋</button></div>`}</li>`
      )
      .join('')}</ul>`
}
function warehouse() {
  const stored = places().filter((p) => p.stored)
  return `${stored.length ? `<section><h2>仓库</h2><div>${stored.map((p) => `<span class="town-crate"><button data-town="unpack" data-id="${h(p.id)}" title="摆出来">${house(p, 'tiny')}${h(p.name)}</button><button class="icon-btn" data-town="drop" data-id="${h(p.id)}" aria-label="拆掉 ${h(p.name)}" title="拆掉">${icon('close', 13)}</button></span>`).join('')}</div></section>` : ''}
    <section><h2>盖新楼</h2><div>${Object.entries(S.town.templates)
      .map(([id, t]) => `<button data-town="new" data-template="${h(id)}"><canvas class="house tiny" data-template-art="${h(id)}" aria-hidden="true"></canvas>${h(t.name)}</button>`)
      .join('')}</div></section>`
}
function editor(p) {
  const plan = planOf(p)
  const mine = p.projects || []
  return `<header><h2>${h(p.name)}</h2>${p.look ? `<p>外观 · ${h(p.look)}</p>` : ''}</header>${plan.scene === 'hub' ? crewPicker(p) : ''}
    <form id="town-form" data-id="${h(p.id)}">
      <label>名字<input name="name" value="${h(p.name)}" maxlength="24" required autocomplete="off"></label>
      ${p.opens || plan.scene ? '' : `<label>和我的关系<input name="note" value="${h(p.note || '')}" maxlength="80" placeholder="例如 客户、供应商、常去的地方" autocomplete="off"></label>`}
      ${plan.scene ? '' : `<label>招牌<input name="sign" value="${h(plan.sign?.text || '')}" maxlength="12" autocomplete="off"></label>`}
      <label>样子<select name="template">${p.plan.template ? '' : option('', '专门画的', '')}${Object.entries(S.town.templates).map(([id, t]) => option(id, t.name, p.plan.template || '')).join('')}</select></label>
      ${plan.bare || plan.scene === 'fountain' ? '' : `<div class="town-colors"><label>墙<input type="color" name="wall" value="${h(plan.wall || '#ecdcb8')}"></label><label>屋顶<input type="color" name="roof" value="${h(plan.roof?.color || '#5a6670')}"></label></div>`}
      ${p.opens || plan.scene ? '' : `<fieldset><legend>住在这里的项目</legend>${S.home.projects.map((item) => { const at = homeOf(item.project); return `<label class="check"><input type="checkbox" name="projects" value="${h(item.project)}" ${mine.includes(item.project) ? 'checked' : ''}>${h(item.title)}${at && at !== p ? `<small>在${h(at.name)}</small>` : ''}</label>` }).join('') || '<p class="hint">还没有登记项目。</p>'}</fieldset>`}
      <div class="actions"><button class="primary" type="submit">保存</button><button class="secondary" type="button" data-town="store" data-id="${h(p.id)}">收进仓库</button></div>
    </form>`
}

/* Actions */
async function change(data, message) {
  if (busy || !(await send(data))) return render(), false
  survey()
  crowd = workers()
  if (message) toast(message)
  render()
  return true
}
const freshId = (base) => {
  let n = 2,
    id = base
  while (find(id)) id = base + '-' + n++
  return id
}
function clearSpot(place) {
  const box = layout(planOf(place))
  return land.findSpot(world.mask, box, world.list, { x: Math.round(cam.x), y: Math.round(cam.y) })
}
async function raise(place, message) {
  const spot = clearSpot(place)
  if (!spot) return toast('这附近没有空地了，先挪开几栋')
  building = true
  if (await change({ op: 'save', place: { ...place, ...spot, stored: false } }, message)) open(place.id, true)
}
async function press(btn) {
  const { town, id, template, project } = btn.dataset
  if (town === 'in') return zoom(1)
  if (town === 'out') return zoom(-1)
  if (town === 'close') return shut()
  if (town === 'dock') {
    const off = docked()
    localStorage.setItem('town-dock', off ? 'off' : 'on')
    btn.setAttribute('aria-pressed', !off)
    view.closest('.town').classList.toggle('no-dock', off)
    return resize()
  }
  if (town === 'model') {
    const p = find(id),
      team = planOf(p).models,
      { model } = btn.dataset
    const models = team.includes(model) ? team.filter((m) => m !== model) : [...team, model]
    if (models.length > 8) return toast('中台最多站 8 个')
    const plan = { ...p.plan, models }
    const next = { ...p, plan }
    const box = layout(resolve(plan, S.town.templates)),
      others = world.list.filter((q) => q.id !== p.id)
    if (!land.fits(world.mask, p, box, others)) {
      const spot = land.findSpot(world.mask, box, others, p)
      if (!spot) return toast('中台旁边站不下了，先挪开旁边的楼')
      Object.assign(next, spot)
    }
    const { scrollTop } = $('#town-card')
    if (!(await change({ op: 'save', place: next }))) return
    $('#town-card').scrollTop = scrollTop
    return $(`[data-model="${model}"]`)?.focus({ preventScroll: true })
  }
  if (town === 'wear') return (panel = panel === 'wear' ? '' : 'wear'), (chosen = ''), render()
  if (town === 'list') return (panel = panel === 'list' ? '' : 'list'), (chosen = ''), render()
  if (town === 'unhoused') return (panel = 'unhoused'), (chosen = ''), render()
  if (town === 'visit') return open(id, true)
  if (town === 'build') {
    building = !building
    return (chosen = panel = ''), render()
  }
  if (town === 'store') {
    if (await change({ op: 'store', id }, find(id).name + ' 收进仓库了，项目都还在')) shut()
    return
  }
  if (town === 'unpack') return raise(find(id), find(id).name + ' 摆出来了')
  if (town === 'drop') {
    if (!btn.classList.contains('sure')) {
      btn.classList.add('sure')
      btn.innerHTML = '拆？'
      return
    }
    return change({ op: 'drop', id }, '拆掉了，里面的项目回到「没安家」')
  }
  if (town === 'new') {
    const { name, plan } = S.town.templates[template]
    return raise({ id: freshId(template), name, plan: { template, ...(plan.sign ? { sign: { text: plan.sign.text } } : {}) } }, name + ' 盖好了')
  }
  if (town === 'found') {
    const item = S.home.projects.find((p) => p.project === project)
    return raise({ id: freshId('home'), name: clip(item.title, 22), plan: { template: 'home' }, projects: [project] }, '给它盖了一栋')
  }
}
async function submit(form) {
  const p = find(form.dataset.id)
  const data = new FormData(form)
  const was = planOf(p)
  const template = data.get('template')
  let plan = { ...p.plan }
  if (template && template !== p.plan.template) plan = { template }
  else {
    if (data.has('wall') && data.get('wall') !== was.wall) plan.wall = data.get('wall')
    if (data.has('roof') && data.get('roof') !== was.roof?.color) plan.roof = { ...plan.roof, color: data.get('roof') }
  }
  const sign = (data.get('sign') || '').trim()
  if (sign || was.sign) plan.sign = { ...plan.sign, text: sign }
  const next = { ...p, name: data.get('name'), plan }
  if (data.has('note')) {
    next.note = data.get('note')
    next.projects = data.getAll('projects')
  }
  if (template && template !== p.plan.template) {
    delete next.look
    const box = layout(resolve(plan, S.town.templates))
    if (!land.fits(world.mask, p, box, world.list.filter((q) => q.id !== p.id))) {
      const spot = land.findSpot(world.mask, box, world.list.filter((q) => q.id !== p.id), p)
      if (!spot) return toast('换这个样子放不下，先挪开旁边的楼')
      Object.assign(next, spot)
    }
  }
  await change({ op: 'save', place: next }, '改好了')
}
async function settle(item, x, y) {
  if (await change({ op: 'settle', spots: { [item.id]: [x, y] } })) open(item.id)
}

function bind() {
  const root = view.parentElement
  const at = (e) => {
    const box = view.getBoundingClientRect()
    return [e.clientX - box.left, e.clientY - box.top]
  }
  const touches = new Map()
  let pinch = 0
  const aim = () => {
    drag.x = Math.round((drag.item.x + (drag.px - drag.sx)) / 8) * 8
    drag.y = Math.round((drag.item.y + (drag.py - drag.sy)) / 8) * 8
    drag.ok = land.fits(world.mask, drag, drag.item.box, world.list.filter((p) => p !== drag.item))
  }
  view.addEventListener('pointerdown', (e) => {
    if (e.button) return
    view.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, at(e))
    if (touches.size === 2) {
      const [a, b] = [...touches.values()]
      pinch = Math.hypot(a[0] - b[0], a[1] - b[1])
      drag = null
      return
    }
    const [x, y] = at(e)
    const [sx, sy] = toWorld(x, y)
    drag = { x0: x, y0: y, cx: cam.x, cy: cam.y, sx, sy, px: sx, py: sy, moved: false, item: building && !busy ? pick(x, y) : null }
  })
  view.addEventListener('pointermove', (e) => {
    const [x, y] = at(e)
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [x, y])
    if (touches.size === 2) {
      const [a, b] = [...touches.values()]
      const now = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (now > pinch * 1.35 || now < pinch / 1.35) {
        zoom(now > pinch ? 1 : -1, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
        pinch = now
      }
      return
    }
    if (!drag) {
      const id = e.pointerType === 'touch' ? '' : pick(x, y)?.id || ''
      view.style.cursor = id ? (building ? 'move' : 'pointer') : 'grab'
      if (id !== hover) (hover = id), redraw()
      return
    }
    if (Math.hypot(x - drag.x0, y - drag.y0) > 5) drag.moved = true
    if (!drag.moved) return
    if (drag.item) {
      ;[drag.px, drag.py] = toWorld(x, y)
      aim()
    } else {
      view.style.cursor = 'grabbing'
      cam.x = drag.cx - ((x - drag.x0) * dpr()) / cam.k
      cam.y = drag.cy - ((y - drag.y0) * dpr()) / cam.k
      clampCamera()
    }
    redraw()
  })
  const up = (e) => {
    touches.delete(e.pointerId)
    const was = drag
    drag = null
    if (!was || e.type !== 'pointerup') return redraw()
    if (!was.moved) {
      const hit = pick(...at(e))
      if (hit && !building && sceneOf(hit.place) === 'fountain') (splash[hit.id] = performance.now() / 1000), panel && shut()
      else if (hit) open(hit.id)
      else if (panel) shut()
    } else if (was.item) {
      if (was.ok) {
        // Keep the building where it was dropped while the desk saves it.
        find(was.item.id).x = was.x
        find(was.item.id).y = was.y
        settle(was.item, was.x, was.y).catch(problem)
      } else toast('这里放不下：不能压着水或别的楼')
    }
    redraw()
  }
  view.addEventListener('pointerup', up)
  view.addEventListener('pointercancel', up)
  view.addEventListener('pointerleave', () => hover && ((hover = ''), redraw()))
  let turned = 0
  view.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      turned += e.deltaY * (e.deltaMode ? 30 : 1)
      if (Math.abs(turned) < 60) return
      zoom(turned < 0 ? 1 : -1, at(e))
      turned = 0
    },
    { passive: false }
  )
  let later
  view.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (e.key === '+' || e.key === '=') zoom(1)
    else if (e.key === '-') zoom(-1)
    else if (e.key === 'Escape' && panel) shut()
    else if (step) {
      const item = building && world.list.find((p) => p.id === chosen)
      if (item) {
        const next = { x: item.x + step[0] * 8, y: item.y + step[1] * 8 }
        if (!land.fits(world.mask, next, item.box, world.list.filter((p) => p !== item))) return e.preventDefault()
        Object.assign(item, next)
        world.still.sort((a, b) => a.y - b.y)
        clearTimeout(later)
        later = setTimeout(() => settle(item, item.x, item.y).catch(problem), 500)
      } else {
        cam.x += step[0] * 48
        cam.y += step[1] * 48
        clampCamera()
      }
      redraw()
    } else return
    e.preventDefault()
  })
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-town]')
    if (btn) press(btn).catch(problem)
  })
  root.addEventListener('submit', (e) => {
    if (e.target.id !== 'town-form') return
    e.preventDefault()
    e.stopPropagation()
    submit(e.target).catch(problem)
  })
  root.addEventListener('change', (e) => {
    if (e.target.id === 'town-title' && e.target.value.trim())
      return change({ op: 'rename', name: e.target.value.trim() }, '镇子改名了').catch(problem)
    const project = e.target.dataset.settle
    if (!project || !e.target.value) return
    const to = find(e.target.value)
    change({ op: 'house', project, id: to.id }, '搬进 ' + to.name).then(() => !unhoused().length && shut())
  })
}
new ResizeObserver(() => view && resize()).observe(main)
// Painting stops while the page is hidden, so start it again when it comes back.
document.addEventListener('visibilitychange', () => !document.hidden && redraw())

/* Doors back into town from every other page */
export const townLink = (project) => placeLink(homeOf(project))
export const placeLink = (p) =>
  p && !p.stored ? `<a class="town-link" href="${h(route('town', { at: p.id }))}" title="在小镇里看">${icon('town', 14)}${h(p.name)}</a>` : ''
export const plate = (project) => {
  const p = homeOf(project)
  return p ? house(p) : `<canvas class="house" data-template-art="cottage" aria-hidden="true"></canvas>`
}
// Shown at 1x or exactly half, so that blocks never smear. Lettering is left out at half size.
function draw(node, pictures, scale = 1) {
  node.width = Math.round(pictures.reduce((sum, p) => sum + p.w, 0) * scale)
  node.height = Math.round(Math.max(...pictures.map((p) => p.h)) * scale)
  const ctx = node.getContext('2d')
  ctx.imageSmoothingEnabled = false
  let x = 0
  for (const p of pictures) {
    ctx.drawImage(night() ? p.night : p.day, x, node.height - p.h * scale, p.w * scale, p.h * scale)
    x += p.w * scale
  }
}
function fit(node, plan) {
  const tiny = node.classList.contains('tiny')
  const [wide, high] = tiny ? [64, 48] : node.closest('.door-plate') ? [180, 92] : [148, 104]
  if (wearing()) return lamp.portrait(node, plan, wide, high)
  node.style.width = node.style.height = ''
  if (tiny && plan.scene === 'hub') {
    const team = plan.models.slice(0, 2)
    for (const id of team) if (!cast.has(id)) cast.set(id, mascot(id))
    if (team.length) return draw(node, team.map((id) => cast.get(id)))
  }
  const lean = { ...plan, extras: (plan.extras || []).filter((e) => !SIDE.includes(e)) }
  const whole = [plan, lean].map((p) => artOf({ plan: p })).find((p) => p.w <= wide && p.h <= high)
  const picture = whole || artOf({ plan: { ...lean, sign: { text: '' }, floors: Math.min(lean.floors ?? 1, tiny ? 3 : 6) } })
  draw(node, [picture], whole ? 1 : 0.5)
}
function pixelSwatch(node, plan) {
  node.width = 116
  node.height = 74
  const ctx = node.getContext('2d')
  survey()
  ctx.drawImage(world.ground.day, world.hub?.x - 280 || 480, world.hub?.y - 40 || 400, 116, 74, 0, 0, 116, 74)
  const [house, tree] = [artOf({ plan }), world.trees[0]?.art]
  ctx.drawImage(house.day, 2, 73 - house.h)
  if (tree) ctx.drawImage(tree.day, 86, 26)
}
export function decorate(root = main) {
  if (!S.town) return
  for (const node of all('canvas[data-house]', root)) {
    const p = find(node.dataset.house)
    if (p) fit(node, planOf(p))
  }
  for (const node of all('canvas[data-template-art]', root)) fit(node, planOf({ plan: { template: node.dataset.templateArt } }))
  for (const node of all('canvas[data-swatch]', root)) {
    const plan = planOf({ plan: { template: 'home', floors: 1 } })
    node.dataset.swatch ? lamp.swatch(node, node.dataset.swatch, plan) : pixelSwatch(node, plan)
  }
  for (const node of all('canvas[data-mascot]', root)) {
    if (wearing()) {
      lamp.headshot(node, [node.dataset.mascot])
      continue
    }
    node.style.width = node.style.height = ''
    const picture = cast.get(node.dataset.mascot) || mascot(node.dataset.mascot)
    cast.set(node.dataset.mascot, picture)
    draw(node, [picture])
  }
  const cover = $('canvas.landscape', root)
  if (cover) panorama(cover)
}
function panorama(node) {
  survey()
  const box = node.getBoundingClientRect()
  if (box.width < 10) return
  node.width = Math.round(box.width * dpr())
  node.height = Math.round(box.height * dpr())
  const k = Math.max(STEPS.find((s) => s >= Math.max(node.width / W, node.height / H)), STEPS.findLast((s) => s <= 1.5 * dpr()) || 1)
  const half = [node.width / k / 2, node.height / k / 2]
  const focus = { x: (world.hub?.x ?? W / 2) - (box.width > 760 ? half[0] * 0.42 : 0), y: (world.hub?.y ?? H / 2) - half[1] * 0.42 }
  const eye = {
    k,
    x: Math.max(half[0], Math.min(W - half[0], focus.x)),
    y: Math.max(half[1], Math.min(H - half[1], focus.y)),
  }
  paint(node.getContext('2d'), eye, node.width, node.height, 0)
}
// Each page stands in its own public building.
export function signpost(name) {
  const at = { chats: 'inbox', search: 'library' }[name] || name
  const p = S.town && at !== 'home' && VIEW_NAMES[at] && doorOf(at)
  const title = p && ($('.page-heading h1', main) || $('.dispatch-heading h1', main) || $('.shelf h1', main) || $('h1', main))
  if (!title) return
  const link = document.createElement('a')
  link.className = 'door-plate'
  link.href = route('town', { at: p.id })
  link.title = '回到小镇的' + p.name
  link.innerHTML = house(p)
  const masthead = title.closest('.dispatch-heading')
  masthead ? masthead.prepend(link) : title.before(link)
}
export const themed = () => (render(), redraw(), decorate(), horizon())
// The strip of town under every page. The pixel look keeps its plain footer.
export const horizon = () => wearing() && lamp.vista($('#vista'), wearing(), planOf)
