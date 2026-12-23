// Work in hand, project cards and progress trees. A to-do is one of the user's own notes.
// A tick means "worked on it today". Finishing is a separate step.
import {
  $,
  all,
  S,
  h,
  main,
  panel,
  icon,
  route,
  pageLink,
  go,
  heading,
  empty,
  option,
  clip,
  when,
  short,
  dateOffset,
  update,
  toast,
  problem,
  firstLine,
  progress,
  lastDay,
  stateOf,
} from './ui.js'
import { arrange, fromEvents, grow } from './tree.js'
import { homeOf, placeLink, placeNamed, plate, townLink } from './town.js'
import { show } from './panels.js'

let changed
const today = () => S.desk.today
const STATES = { doing: '正在弄', '': '还没动', waiting: '等别人' }
const STEP_NAMES = { done: '做完', here: '你在这里', todo: '还没做', unknown: '查不到', dropped: '没走这条' }
const jobs = () => S.desk.notes.filter((n) => n.kind === '待办')
const find = (id) => jobs().find((n) => n.id === id)
const project = (id) => S.home.projects.find((p) => p.project === id)
const over = (item) => ['archived', 'superseded'].includes(item.status)
const entry = (n, day) => n.log.find((r) => r.day === day)
export const ticked = (n) => !!entry(n, today())?.worked
export const nameOf = (n) => [n.who, firstLine(n.text)].filter(Boolean).join('　')
// A job hangs on the building of whoever it is for, else on the building its project lives in.
export const whereOf = (n) => placeNamed(n.who) || homeOf(n.project)
const latest = (a, b) => lastDay(b).localeCompare(lastDay(a)) || b.created.localeCompare(a.created)
export const openJobs = () => jobs().filter((n) => !n.done).sort(latest)
const jobsOf = (id) => jobs().filter((n) => n.project === id)

/* Rows and lists */
const locked = () => (S.desk.readOnly ? 'disabled' : '')
function detail(n, withProject = true) {
  const day = lastDay(n)
  return [
    progress(n) && '➡ ' + progress(n),
    n.done ? '做完了' : day && when(day) + '做过',
    withProject && project(n.project)?.title,
  ]
    .filter(Boolean)
    .map((s) => `<span>${h(clip(s, 60))}</span>`)
    .join('')
}
export function row(n, withProject = true) {
  const state = stateOf(n),
    name = nameOf(n)
  return `<li class="job ${n.done ? 'over' : ''}">
    ${n.done ? `<i class="tick on">${icon('check', 18)}</i>` : `<button class="tick ${ticked(n) ? 'on' : ''}" data-act="job-tick" data-id="${h(n.id)}" aria-pressed="${ticked(n)}" aria-label="${h(name)}，今天做过" title="今天做过" ${locked()}>${ticked(n) ? icon('check', 18) : ''}</button>`}
    <button class="job-open" data-act="job-open" data-id="${h(n.id)}"><strong>${h(clip(name, 80))}</strong><small>${detail(n, withProject)}</small></button>
    ${n.done ? '' : `<button class="job-state" data-state="${state}" data-act="job-state" data-id="${h(n.id)}" title="点一下换：正在弄、等别人、还没动" aria-label="${h(name)}，${STATES[state]}，点一下换" ${locked()}>${STATES[state]}</button>`}
  </li>`
}
const names = () => [...new Set([...jobs().map((n) => n.who), ...(S.town?.town.places || []).filter((p) => !p.opens).map((p) => p.name)].filter(Boolean))].slice(0, 60)
export function adder(projectId = '', who = '') {
  if (S.desk.readOnly) return ''
  return `<form class="job-add" data-project="${h(projectId)}">
    <input name="who" value="${h(who)}" placeholder="谁" aria-label="谁的" maxlength="40" autocomplete="off" list="job-names">
    <input name="text" placeholder="加一件活" aria-label="加一件活" maxlength="300" autocomplete="off" required>
    <button class="primary" type="submit" aria-label="加进去" title="加进去">${icon('plus', 18)}</button>
    <datalist id="job-names">${names().map((n) => `<option value="${h(n)}"></option>`).join('')}</datalist></form>`
}
const group = (title, list) =>
  list.length ? `<section class="job-group"><h3>${title}<small>${list.length}</small></h3><ul>${list.map((n) => row(n)).join('')}</ul></section>` : ''
export function groups() {
  const list = openJobs()
  const finished = jobs().filter((n) => n.done && n.finished === today())
  return `${list.length ? ['doing', '', 'waiting'].map((s) => group(STATES[s], list.filter((n) => stateOf(n) === s))).join('') : `<p class="hint">${S.desk.readOnly ? '手上没有活。' : '手上没有活。上面写一件，按回车就进来。'}</p>`}
    ${group('今天做完的', finished)}`
}

/* What happened each day: the user's own lines and the steps of every project, together. */
export function dayOf(day, projectId = '') {
  const mine = jobs()
    .filter((n) => (!projectId || n.project === projectId) && (entry(n, day) || (n.done && n.finished === day)))
    .map((n) => {
      const step = entry(n, day)?.step
      return `<li><button data-act="job-open" data-id="${h(n.id)}"><strong>${h(clip(nameOf(n), 70))}</strong>${step ? `<span>➡ ${h(clip(step, 80))}</span>` : ''}${n.finished === day && n.done ? '<em>做完了</em>' : ''}</button></li>`
    })
  const steps = S.home.projects
    .filter((p) => !projectId || p.project === projectId)
    .flatMap((p) =>
      p.steps
        .filter((s) => s.day === day && ['done', 'here'].includes(s.state))
        .map((s) => `<li><a href="${pageLink(p.vault_path)}"><strong>${h(s.title)}</strong><span>${h(p.title)}</span></a></li>`)
    )
  return [...mine, ...steps]
}
export const dayList = (day, projectId) => {
  const rows = dayOf(day, projectId)
  return rows.length ? `<ul class="day-rows">${rows.join('')}</ul>` : ''
}
export function days(count = 7) {
  const body = Array.from({ length: count }, (_, n) => dateOffset(-n, today()))
    .map((day) => [day, dayList(day)])
    .filter(([, rows]) => rows)
    .map(([day, rows]) => `<div class="day"><h4><a href="${h(route('timeline', { as_of: day, day: 1 }))}">${when(day)}</a></h4>${rows}</div>`)
    .join('')
  return body && `<section class="job-days"><h3>每天做的</h3>${body}</section>`
}
export const dock = () => `<h2>手上的活<small>${openJobs().length || ''}</small></h2>${adder()}<div class="job-list">${groups()}${days()}</div>`
export const onDesk = () => `<section class="job-desk">${heading('手上的活', '', openJobs().length || '')}${adder()}<div class="job-list">${groups()}</div></section>`

/* Projects */
const eventsOf = (item) => S.home.events.filter((e) => e.project === item.project)
export function stepsOf(item) {
  const steps = item.steps?.length ? item.steps : fromEvents(eventsOf(item), item.next_step)
  if (over(item)) return steps
  const byDay = new Map()
  for (const n of jobsOf(item.project))
    for (const r of n.log) {
      // A day that was only ticked still says how far the job had got.
      const step = r.step || (r === n.log[0] ? progress(n) : '')
      byDay.set(r.day, [...(byDay.get(r.day) || []), nameOf(n) + (step ? ' ➡ ' + step : '')])
    }
  return grow(steps, [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([day, titles]) => ({ day, titles })))
}
function standing(item) {
  const steps = stepsOf(item)
  const here = steps.find((s) => s.state === 'here') || steps.findLast((s) => s.state === 'done')
  const next = item.next_step || steps.find((s) => s.state === 'todo')?.title || ''
  const day = [here?.day, eventsOf(item)[0]?.day, ...jobsOf(item.project).flatMap((n) => [lastDay(n), (n.done && n.finished) || ''])].filter(Boolean).sort().at(-1) || ''
  return { steps, here, next, day }
}
export function card(item, small = false) {
  const { steps, here, next, day } = standing(item)
  const open = jobsOf(item.project).filter((n) => !n.done).length
  const tally = Object.entries(STEP_NAMES)
    .map(([k, name]) => [name, steps.filter((s) => s.state === k).length])
    .filter(([, n]) => n)
    .map(([name, n]) => name + ' ' + n)
  return `<article class="pj ${over(item) ? 'over' : ''}">
    <a href="${pageLink(item.vault_path)}">
      ${small ? '' : plate(item.project)}
      <div><h3>${h(item.title)}</h3>
        <dl><dt>停在</dt><dd>${h(clip(here?.title || item.summary || '还没有记录', small ? 60 : 90))}</dd>
        ${next && !over(item) ? `<dt>下一步</dt><dd>${h(clip(next, small ? 60 : 90))}</dd>` : ''}</dl>
        <div class="dots" title="${h(tally.join('、'))}">${steps.slice(-24).map((s) => `<i class="${s.state}"></i>`).join('')}${day ? `<time>${when(day)}</time>` : ''}</div></div>
    </a>
    ${small ? '' : `<footer>${townLink(item.project)}${open ? `<span>手上 ${open} 件</span>` : ''}</footer>`}
  </article>`
}
const sorted = () =>
  S.home.projects
    .map((item) => [item, standing(item).day])
    .sort((a, b) => b[1].localeCompare(a[1]))
    .map(([item]) => item)
export const cards = (count) => {
  const list = sorted().filter((p) => !over(p))
  return list.length ? `<div class="pj-grid">${list.slice(0, count).map((p) => card(p)).join('')}</div>` : empty('没有已登记的项目。')
}
export function projects() {
  const past = sorted().filter(over)
  return `<div class="browse projects-page"><div class="page-heading"><h1>项目</h1></div>${cards()}
    ${past.length ? `<details class="pj-past"><summary>归档的 ${past.length} 个</summary><div class="pj-grid">${past.map((p) => card(p)).join('')}</div></details>` : ''}</div>`
}

/* One project: the tree on the left, where to pick it up on the right */
const GLYPH = { done: 'check', here: 'flag', todo: 'ellipsis', unknown: 'info', dropped: 'close' }
function tree(item, steps) {
  const shape = arrange(steps)
  return `<div class="tree-box" tabindex="0" role="group" aria-label="${h(item.title)}的进度树，最下面是最早做的"><div class="tree" role="list" data-cols="${shape.cols}" data-rows="${shape.rows}">
    <svg aria-hidden="true" shape-rendering="crispEdges"></svg>
    ${steps
      .map((s) => {
        const { row, col } = shape.at(s)
        const tag = s.state === 'done' ? '' : STEP_NAMES[s.state]
        return `<div class="node ${s.state} ${s.mine ? 'mine' : ''}" role="listitem" data-step="${h(s.id)}" data-row="${row}" data-col="${col}">
          <div class="node-top">${icon(GLYPH[s.state], 18)}${s.day ? `<time datetime="${s.day}">${when(s.day)}</time>` : ''}${tag ? `<em>${tag}</em>` : ''}</div>
          <strong>${h(s.title)}</strong>${s.note ? `<p>${h(s.note)}</p>` : ''}${s.mine ? '<small>你写的</small>' : ''}</div>`
      })
      .join('')}
    <div class="soil" data-row="${shape.rows + 1}"></div></div></div>`
}
export function plan(item) {
  const known = project(item.project)
  if (item.role !== 'project' || !known) return ''
  const { steps, here, next, day } = standing(known)
  const open = jobsOf(item.project).filter((n) => !n.done).sort(latest)
  const past = jobsOf(item.project).filter((n) => n.done).slice(0, 6)
  return `<section class="pj-plan" data-project="${h(item.project)}">
    ${steps.length ? tree(known, steps) : ''}
    <div class="pj-side">
      <div class="pj-now">${plate(item.project)}
        <h2>停在这里${day ? `<small>${when(day)}</small>` : ''}</h2><p>${h(here?.title || known.summary || '还没有记录')}</p>${here?.note ? `<p class="quiet">${h(here.note)}</p>` : ''}
        ${next ? `<h2>下一步</h2><p>${h(next)}</p>` : ''}
        ${known.next_step && !S.desk.readOnly && !open.some((n) => firstLine(n.text) === known.next_step) ? `<button class="text-btn" data-act="make-task" data-page="${h(item.vault_path)}">${icon('task', 15)}加进手上的活</button>` : ''}</div>
      <button class="primary" data-act="job-handoff" data-id="${h(item.project)}">${icon('copy', 18)} 复制，拿去接着做</button>
      <div class="pj-jobs"><h2>手上的活${open.length ? `<small>${open.length}</small>` : ''}</h2>${adder(item.project)}
        ${open.length || past.length ? `<ul>${[...open, ...past].map((n) => row(n, false)).join('')}</ul>` : ''}</div>
      <div class="actions"><button class="text-btn" data-act="brief">${icon('source', 15)}项目简报</button>${townLink(item.project)}</div>
    </div></section>`
}
let watcher
export function plant(root = main) {
  watcher?.disconnect()
  const node = $('.tree', root)
  if (!node) return
  const item = project($('.pj-plan', root).dataset.project)
  const steps = stepsOf(item),
    shape = arrange(steps)
  const wide = innerWidth > 760
  node.style.gridTemplateColumns = `repeat(${shape.cols}, minmax(0, 1fr))`
  node.style.minWidth = shape.cols * (wide ? 184 : 172) + 'px'
  for (const el of all('[data-row]', node)) {
    el.style.gridRow = el.dataset.row
    el.style.gridColumn = el.dataset.col || '1 / -1'
  }
  const at = new Map(all('.node', node).map((el) => [el.dataset.step, el]))
  let first = true
  watcher = new ResizeObserver(() => {
    branches(node, steps, shape, at)
    if (!first || !node.offsetHeight) return
    first = false
    const box = node.parentElement,
      here = at.get((steps.find((s) => s.state === 'here') || steps.at(-1)).id)
    box.scrollTop = here.offsetTop - box.clientHeight * 0.4
    box.scrollLeft = here.offsetLeft + here.offsetWidth / 2 - box.clientWidth / 2
  })
  watcher.observe(node)
}
function branches(node, steps, shape, at) {
  const svg = $('svg', node),
    soil = $('.soil', node)
  svg.setAttribute('width', node.scrollWidth)
  svg.setAttribute('height', node.scrollHeight)
  const box = (s) => {
    const el = at.get(s.id)
    return { x: Math.round(el.offsetLeft + el.offsetWidth / 2), top: el.offsetTop, foot: el.offsetTop + el.offsetHeight }
  }
  const lines = []
  for (const s of steps) {
    const b = box(s)
    const parents = shape.parents(s)
    if (!parents.length) lines.push([s.state, [[b.x, soil.offsetTop + 6], [b.x, b.foot]]])
    for (const p of parents) {
      const a = box(p),
        // A row lines up at its foot, so its tallest step marks where the gap above it starts.
        row = Math.min(...steps.filter((k) => shape.level(k) === shape.level(p)).map((k) => at.get(k.id).offsetTop))
      // Branches turn just below the step unless something in the parent's column is in the way.
      const blocked = steps.some((k) => k !== s && k !== p && shape.at(k).col === shape.at(p).col && shape.level(k) > shape.level(p) && shape.level(k) < shape.level(s))
      const y = blocked ? row - 14 : b.foot + 14
      lines.push([s.state, [[a.x, a.top], [a.x, y], [b.x, y], [b.x, b.foot]]])
    }
  }
  const order = ['todo', 'unknown', 'dropped', 'done', 'here']
  svg.innerHTML = lines
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([state, points]) => {
      const path = points.map((p) => p.join()).join(' ')
      const solid = state === 'done' || state === 'here'
      return solid
        ? `<polyline class="wood" fill="none" stroke-width="8" points="${path}"/><polyline class="moss" fill="none" stroke-width="2" points="${points.map(([x, y]) => [x - 3, y - 3].join()).join(' ')}"/>`
        : `<polyline class="twig" fill="none" stroke-width="4" stroke-dasharray="8 6" points="${path}"/>`
    })
    .join('')
}
// Everything another assistant needs to pick the project up.
export function handoff(item) {
  const { here, next } = standing(item)
  const open = jobsOf(item.project).filter((n) => !n.done)
  return [
    `接着做「${item.title}」。`,
    `先读：${item.vault_path}`,
    here && `上次做到：${here.title}${here.note ? '。' + here.note : ''}`,
    next && `下一步：${next}`,
    open.length &&
      `我手上记的活：${open.map((n) => nameOf(n) + (progress(n) ? ' ➡ ' + progress(n) : '') + (stateOf(n) === 'waiting' ? '（等别人）' : '')).join('；')}`,
    '先核对文件现在的样子，再动手。',
    '做完一段，更新这页开头的 steps 和 next_step，把 here 挪到新位置。写法见 docs/board.md。',
  ]
    .filter(Boolean)
    .join('\n')
}

/* One job, opened. Everything written here can be changed. */
let opened = ''
function open(id) {
  const n = find(id)
  if (!n) return
  opened = id
  show('job-window', nameOf(n), body(n))
}
const field = (n, name, value, label, extra = '') =>
  `<input data-job="${name}" data-id="${h(n.id)}" value="${h(value)}" placeholder="${h(label)}" aria-label="${h(label)}" autocomplete="off" maxlength="${name === 'who' ? 40 : name === 'step' ? 200 : 300}" ${extra} ${locked()}>`
function body(n) {
  const item = project(n.project),
    place = whereOf(n),
    source = S.cards.get(n.source)
  const mine = n.log.map((r) => ({
    day: r.day,
    html: `<strong>你</strong>${field(n, 'step', r.step, '做过，没写做到哪', `data-day="${r.day}"`)}`,
  }))
  const theirs = (item?.steps || [])
    .filter((s) => s.day && ['done', 'here'].includes(s.state))
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 8)
    .map((s) => ({ day: s.day, html: `<strong>项目</strong><span>${h(s.title)}</span>` }))
  const history = [...mine, ...theirs].sort((a, b) => b.day.localeCompare(a.day))
  const day = lastDay(n)
  return `<div class="dialog-head"><div class="job-names">${field(n, 'who', n.who, '谁')}${field(n, 'text', firstLine(n.text), '什么活', n.revision ? '' : 'readonly')}</div>
      <button type="button" class="icon-btn" data-act="dismiss" autofocus aria-label="关闭" title="关闭">${icon('close', 18)}</button></div>
    ${n.quote ? `<blockquote>${h(clip(n.quote, 160))}</blockquote>` : ''}
    <label class="job-step">做到哪${field(n, 'step', progress(n), day ? when(day) + '做过，写一下做到哪' : '还没动过，写一下做到哪')}</label>
    <div class="actions">
      ${n.done ? `<button class="secondary" data-act="job-finish" data-id="${h(n.id)}" ${locked()}>放回手上</button>` : `<button class="secondary" data-act="job-tick" data-id="${h(n.id)}" aria-pressed="${ticked(n)}" ${locked()}>${ticked(n) ? icon('check', 18) : ''}今天做过</button>
      <button class="primary" data-act="job-finish" data-id="${h(n.id)}" ${locked()}>做完了</button>`}
      ${n.revision ? `<button class="text-btn job-drop" data-act="job-drop" data-id="${h(n.id)}" ${locked()}>删掉</button>` : ''}</div>
    <div class="job-facts">
      ${n.done ? '' : `<label>进度<select data-job="mark" data-id="${h(n.id)}" ${locked()}>${Object.entries(STATES).map(([k, v]) => option(k, v, stateOf(n))).join('')}</select></label>`}
      <label>项目<select data-job="project" data-id="${h(n.id)}" ${locked()}>${option('', '不挂项目', n.project)}${S.home.projects.filter((p) => !over(p) || p === item).map((p) => option(p.project, p.title, n.project)).join('')}</select></label>
      ${item || place || source ? `<p>${item ? go(pageLink(item.vault_path), '看这个项目', 'project') : ''}${placeLink(place)}${source && source.vault_path !== item?.vault_path ? go(pageLink(source.vault_path), clip(source.title, 24), 'link') : ''}</p>` : ''}</div>
    <div class="job-history">${history.length ? history.map((r) => `<div><time>${short(r.day)}</time>${r.html}</div>`).join('') : '<p class="hint">还没有记录。</p>'}</div>`
}

/* Writing */
const mark = (el) => el?.matches?.('[data-act],[data-job]') && [el.dataset.act, el.dataset.job, el.dataset.id, el.dataset.day].join('|')
function restore(key) {
  if (!key || (document.activeElement !== document.body && document.activeElement?.isConnected && document.activeElement !== main && document.activeElement !== panel)) return
  all('[data-act],[data-job]', panel.open ? panel : document)
    .find((el) => mark(el) === key)
    ?.focus({ preventScroll: true })
}
async function save(command, data) {
  const key = mark(document.activeElement)
  await update(command, data)
  if (panel.open && panel.classList.contains('job-window')) {
    const n = find(opened)
    if (n) panel.innerHTML = body(n)
  }
  await changed('note')
  restore(key)
}
async function finish(n) {
  const done = !n.done
  panel.open && panel.close()
  await save('done', { id: n.id, done })
  toast(done ? '做完了' : '放回手上了', '', '', { act: 'job-finish', id: n.id, label: '撤销' })
}
export async function handle(btn) {
  const { act, id } = btn.dataset
  if (act === 'job-handoff') {
    try {
      await navigator.clipboard.writeText(handoff(project(id)))
      toast('复制好了，贴给你的 AI 就能接着做')
    } catch {
      throw Error('当前窗口无法访问剪贴板。')
    }
    return
  }
  if (act === 'job-undo') {
    await save('remove', { id, removed: false })
    return toast('放回来了')
  }
  const n = find(id)
  if (!n) return
  if (act === 'job-open') return open(id)
  if (btn.disabled) return
  if (act === 'job-tick') return save('work', { id, worked: !ticked(n) })
  if (act === 'job-state') {
    const state = stateOf(n)
    return save('task', { id, mark: state === 'doing' ? 'waiting' : state === 'waiting' ? '' : 'doing' })
  }
  if (act === 'job-finish') return finish(n)
  if (act === 'job-drop') {
    panel.close()
    await save('remove', { id, removed: true })
    toast('删掉了', '', '', { act: 'job-undo', id, label: '撤销' })
  }
}
async function edit(input) {
  const { job, id, day } = input.dataset
  const n = find(id),
    value = input.value.trim()
  if (!n) return
  if (job === 'text') {
    if (!value) return void (input.value = firstLine(n.text))
    const text = [value, ...n.text.split('\n').slice(1)].join('\n')
    return save('edit', { id, revision: n.revision, text })
  }
  if (job === 'step') return save('work', { id, step: value, ...(day ? { day } : {}) })
  return save('task', { id, [job]: value })
}
async function add(form) {
  const data = new FormData(form),
    text = data.get('text').trim()
  if (!text) return
  const item = project(form.dataset.project)
  const button = $('button', form)
  if (button.disabled) return
  button.disabled = true
  try {
    await update('capture', {
      id: crypto.randomUUID().replaceAll('-', ''),
      kind: '待办',
      text,
      who: data.get('who').trim(),
      project: item?.project || '',
      source: item?.vault_path || '',
    })
    form.reset()
    await changed('note')
    const where = form.closest('[id]')?.id
    all('.job-add').find((f) => f.closest('[id]')?.id === where)?.elements.text.focus({ preventScroll: true })
  } finally {
    button.disabled = false
  }
}
export function setup(integration) {
  ;({ changed } = integration)
  document.addEventListener('submit', (e) => {
    if (!e.target.matches('.job-add')) return
    e.preventDefault()
    add(e.target).catch(problem)
  })
  document.addEventListener('change', (e) => {
    if (!e.target.dataset?.job) return
    edit(e.target).catch((error) => {
      problem(error)
      const n = find(e.target.dataset.id)
      if (n && panel.open) panel.innerHTML = body(n)
    })
  })
}
