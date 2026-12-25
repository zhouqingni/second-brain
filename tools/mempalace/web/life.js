// Money and health boards with their assistant. The server computes, this file draws and collects.
import {
  $,
  all,
  S,
  h,
  main,
  panel,
  icon,
  action,
  api,
  personal,
  lifePost,
  lifeUpload,
  lifeSheet,
  route,
  pageLink,
  toast,
  problem,
  option,
} from './ui.js'
import { bottle, draw, jar, keeper, meter } from './chart.js'
import { show } from './panels.js'

let L = null,
  waiting = null, // An import the user has not accepted yet.
  busy = false,
  chosenCheck = '',
  watcher = null,
  undo = null
const chat = [] // Kept in memory only. Closing the window forgets it.
const remembered = (key, fallback) => localStorage.getItem('life-' + key) || fallback
const inApp = !!window.webkit?.messageHandlers?.desk

const amount = (n) => Number(n || 0).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
const yuan = (n) => (n < 0 ? '-¥' : '¥') + amount(Math.abs(n))
const monthName = (m) => `${m.slice(0, 4)} 年 ${Number(m.slice(5))} 月`
const dayName = (d) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日`
const shortMonth = (m) => (m.endsWith('-01') ? m.slice(0, 4) : Number(m.slice(5)) + '月')
const tab = () => (S.route.params.tab === 'health' ? 'health' : 'money')
const filling = () => (L.tables[S.route.params.fill]?.book === tab() ? S.route.params.fill : '')
const booksOf = (book) => Object.entries(L.tables).filter(([, t]) => t.book === book)
const write = () => !S.desk.readOnly
const ready = () => L.assistant.ready && write()

/* Page */
export async function screen() {
  if (!personal)
    return '<div class="browse failure"><h1>看板</h1><p>钱和身体的数据只在启动窗口里显示。请从第二大脑应用或「打开第二大脑.command」进入。</p><a href="#home">回到书桌</a></div>'
  L = await api('life')
  const book = tab()
  const tabs = [
    ['money', '钱'],
    ['health', '身体'],
  ]
  return `<div class="life">
    <header class="life-top"><h1>看板</h1>
      <nav class="life-seg" aria-label="看哪一块">${tabs.map(([id, name]) => `<a href="${h(route('life', { tab: id }))}" ${id === book ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav>
      <div class="life-do">${write() ? `<a class="${filling() ? 'secondary' : 'primary'}" href="${h(route('life', { tab: book, ...(filling() ? {} : { fill: booksOf(book)[0][0] }) }))}">${icon(filling() ? 'chart' : 'edit', 16)}${filling() ? '看图' : '填表'}</a>
        <button class="secondary" data-act="life-import">${icon('plus', 16)}导入</button>` : ''}
        <a class="secondary life-jump" href="#life-keeper" data-act="life-jump">${icon('chats', 16)}${h(L.assistant.name)}</a></div>
    </header>
    <div class="life-body"><div class="life-main">${filling() ? fill() : book === 'money' ? money() : health()}</div>
      <aside class="life-side" id="life-keeper" aria-label="${h(L.assistant.name)}">${side()}</aside></div></div>`
}
export function mount(view) {
  watcher?.disconnect()
  watcher = null,
  undo = null
  if (view !== 'life' || !personal) return
  watcher = new ResizeObserver(charts)
  $('.life-main') && watcher.observe($('.life-main'))
  charts()
  scrollChat()
}
const redraw = () => {
  const at = $('.life-main')
  if (!at) return
  const open = all('details[open]', at).map((d) => d.id)
  at.innerHTML = filling() ? fill() : tab() === 'money' ? money() : health()
  open.forEach((id) => id && document.getElementById(id)?.setAttribute('open', ''))
  $('.life-side').innerHTML = side()
  charts()
  scrollChat()
}
export const themed = () => L && $('.life') && redraw()
const card = (title, big, foot, chart = '', cls = '') =>
  `<article class="life-card ${cls}"><h2>${title}</h2>${big ? `<p class="life-big">${big}</p>` : ''}${foot ? `<p class="life-foot" ${chart ? `id="${chart}-read"` : ''}>${foot}</p>` : chart ? `<p class="life-foot" id="${chart}-read"></p>` : ''}${chart ? `<svg class="life-chart" id="${chart}" tabindex="0" role="img"></svg>` : ''}</article>`
const start = (title, text, book) =>
  `<section class="life-empty">${book === 'money' ? jar(0.35) : bottle('保健品')}<div><h2>${title}</h2><p>${text}</p>${write() ? `<div class="life-row"><a class="primary" href="${h(route('life', { tab: book, fill: booksOf(book)[0][0] }))}">${icon('edit', 16)}在这里填</a><button class="secondary" data-act="life-sheet" data-kind="blank">下载空白表格</button><button class="secondary" data-act="life-import">导入已有的</button></div>` : ''}</div></section>`

/* Money */
function money() {
  const m = L.money,
    rows = L.rows
  if (!rows.accounts.length && !rows.flows.length && !rows.fixed.length && !rows.dreams.length)
    return start('先填几个账户', '写上每张卡、每个基金现在有多少钱，净资产、每月能剩多少、梦想哪个月能实现，会自动算出来。只用人民币。', 'money')
  const most = Math.max(...m.groups.map((g) => Math.abs(g.amount)), 1)
  const spent = pickedMonth()
  const parts = m.spending[spent] || [],
    sum = parts.reduce((a, p) => a + p[1], 0)
  const fund = m.fund,
    todo = m.dreams.filter((d) => !d.got)
  return `<div class="life-cards">
      ${card('净资产', yuan(m.net), '', 'c-net', 'wide')}
      ${card('还掉欠款后能动的', yuan(m.free), '活钱加备用金，减去要还的')}
      ${card('每个月能剩', yuan(m.fixed.left), `固定进账 ${yuan(m.fixed.in)}，固定出账 ${yuan(m.fixed.out)}`)}</div>
    <section class="life-block"><h2>钱在哪里</h2><div class="life-groups">${m.groups
      .map((g, n) => {
        const list = rows.accounts.filter((a) => g.of.includes(a.group)).sort((a, b) => b.amount - a.amount)
        return `<details id="g-${n}"><summary><span>${g.name}</span>${meter(Math.abs(g.amount) / most, g.amount < 0 ? 'owed' : '')}<strong>${yuan(g.amount)}</strong></summary>${list.length ? `<ul>${list.map((a) => `<li><span>${h(a.name)}${a.note ? `<small>${h(a.note)}</small>` : ''}</span><span>${yuan(a.amount)}${a.cost != null ? gain(a.amount - a.cost, a.cost) : ''}</span></li>`).join('')}</ul>` : '<p class="hint">这一类还没有账户。</p>'}</details>`
      })
      .join('')}</div>
      ${m.invest ? `<p class="life-foot">填了本金的投资一共 ${yuan(m.invest.value)}，本金 ${yuan(m.invest.cost)}，${m.invest.gain < 0 ? '亏' : '赚'} ${yuan(Math.abs(m.invest.gain))}。</p>` : ''}</section>
    <div class="life-pair">
      <article class="life-card"><h2>每月进出</h2><p class="life-key"><i class="s0"></i>进账<i class="s1"></i>出账</p><p class="life-foot" id="c-flow-read"></p><svg class="life-chart" id="c-flow" tabindex="0" role="img"></svg></article>
      <article class="life-card"><h2>花在哪里</h2><label class="life-month"><select id="life-month" aria-label="看哪个月">${[...m.months].reverse().map((x) => option(x.month, monthName(x.month), spent)).join('')}</select><span>一共 ${yuan(sum)}</span></label>
        ${parts.length ? `<ul class="life-parts">${foldParts(parts).map(([name, value]) => `<li><span>${h(name)}</span>${meter(value / parts[0][1])}<strong>${yuan(value)}</strong></li>`).join('')}</ul>` : '<p class="hint">这个月还没有记出账。</p>'}</article></div>
    <section class="life-block life-dreams">${jar(fund.want ? Math.min(1, fund.saved / fund.want) : 0)}<div><h2>梦想基金</h2>
      <p>${todo.length ? `攒了 ${yuan(fund.saved)}，清单上还要 ${yuan(fund.want)}。${fund.monthly ? `每月存 ${yuan(fund.monthly)}。` : '填上每月存多少，就能算出哪个月实现。'}` : '还没有等着实现的梦想。'}</p>
      ${m.dreams.length ? `<ul class="life-parts">${m.dreams.map((d) => `<li class="${d.got ? 'over' : ''}"><span>${h(d.name)}<small>${d.got ? '实现了' : d.when === 'now' ? '钱够了' : d.when ? monthName(d.when) + '能实现' : ''}</small></span>${meter(d.price ? d.has / d.price : 1)}<strong>${yuan(d.price)}</strong></li>`).join('')}</ul>` : ''}</div></section>
    ${rows.fixed.length ? `<details class="life-block" id="life-fixed"><summary><h2>按时来的钱</h2></summary><ul class="life-lines">${rows.fixed.map((f) => `<li><span>${h(f.name)}</span><span>${f.kind} ${yuan(f.amount)}，${f.every}</span></li>`).join('')}</ul></details>` : ''}
    <details class="life-block" id="life-table"><summary><h2>看数字</h2></summary><div class="life-scroll"><table><thead><tr><th>月份</th><th>进账</th><th>出账</th><th>剩下</th></tr></thead><tbody>${[...m.months].reverse().map((x) => `<tr><th>${monthName(x.month)}</th><td>${yuan(x.in)}</td><td>${yuan(x.out)}</td><td>${yuan(x.in - x.out)}</td></tr>`).join('')}</tbody></table></div></details>`
}
const gain = (n, cost) => `<small>${n < 0 ? '亏' : '赚'} ${yuan(Math.abs(n))}${cost > 0 ? `，${Math.abs((n / cost) * 100).toFixed(1)}%` : ''}</small>`
const pickedMonth = () => {
  const list = L.money.months.map((m) => m.month),
    saved = remembered('month', '')
  if (list.includes(saved)) return saved
  return [...L.money.months].reverse().find((m) => m.out)?.month || list.at(-1)
}
const foldParts = (parts) => (parts.length <= 7 ? parts : [...parts.slice(0, 6), ['剩下几类', parts.slice(6).reduce((a, p) => a + p[1], 0)]])

/* Health */
const hours = (v) => {
  const m = Math.round(v * 60)
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分`
}
const METRICS = {
  sleep: { at: 2, name: '睡眠', big: hours, kind: 'bars', limit: 7, limitText: '虚线是 7 小时' },
  steps: { at: 1, name: '步数', big: (v) => amount(Math.round(v)) + ' 步', kind: 'bars' },
  rhr: { at: 3, name: '静息心率', big: (v) => Math.round(v) + ' 次/分', kind: 'line' },
  weight: { at: 4, name: '体重', big: (v) => v.toFixed(1) + ' 公斤', kind: 'line', bridge: 31 },
  exercise: { at: 5, name: '运动', big: (v) => Math.round(v) + ' 分钟', kind: 'bars' },
}
const byDay = () => remembered('range', 'day') === 'day'
function health() {
  const b = L.health
  if (!b.days.length && !b.checks.length && !b.meds.length && !b.events.length)
    return start('先放进一份数据', '苹果、华为、小米这些健康应用导出的数据都能导入。体检报告和用药记录贴成文字，AI 会帮你分好类。', 'health')
  const shown = Object.entries(METRICS).filter(([id]) => b.recent[id])
  const names = b.checks.map((c) => c.name)
  if (!names.includes(chosenCheck)) chosenCheck = names[0] || ''
  return `${shown.length ? `<div class="life-bar"><p>大数字是最近 30 天的平均</p><div class="life-seg" role="group" aria-label="图上看每天还是每月"><button data-act="life-range" data-value="day" aria-pressed="${byDay()}">近 60 天</button><button data-act="life-range" data-value="month" aria-pressed="${!byDay()}">每个月</button></div></div>
    <div class="life-cards">${shown.map(([id, m], n) => card(m.name, m.big(b.recent[id].mean), '', 'c-' + id, n ? '' : 'wide')).join('')}</div>` : ''}
    ${b.checks.length ? `<section class="life-block"><h2>体检和化验</h2><div class="life-checks"><div class="life-pick" id="life-pick">${pickCheck()}</div>
      <div class="life-scroll"><table><thead><tr><th>项目</th><th>最近一次</th><th>上一次</th><th></th></tr></thead><tbody>${b.checks
        .map((c) => {
          const last = c.rows.at(-1),
            before = c.rows.at(-2)
          return `<tr class="${c.name === chosenCheck ? 'on' : ''}"><th><button data-act="life-check" data-name="${h(c.name)}">${h(c.name)}</button></th><td>${h(last.value)}<small>${h(last.unit || '')}</small></td><td>${h(before?.value || '')}</td><td>${badge(last.state)}</td></tr>`
        })
        .join('')}</tbody></table></div></div></section>` : ''}
    ${b.meds.length ? `<section class="life-block"><h2>药和保健品</h2><ul class="life-shelf">${b.meds.map((m) => `<li class="${m.on ? '' : 'off'}">${bottle(m.kind)}<strong>${h(m.name)}</strong><span>${m.on ? h(m.dose || m.kind) : '停了'}</span></li>`).join('')}</ul></section>` : ''}
    ${b.events.length ? `<section class="life-block"><h2>就诊和症状</h2><ul class="life-lines">${b.events.slice(0, 30).map((e) => `<li><time>${h(e.day.replaceAll('-', '.'))}</time><span><b>${h(e.kind)}</b>${h(e.text)}</span></li>`).join('')}</ul></section>` : ''}
    ${b.months.length ? `<details class="life-block" id="life-table"><summary><h2>看数字</h2></summary><div class="life-scroll"><table><thead><tr><th>月份</th>${shown.map(([, m]) => `<th>${m.name}</th>`).join('')}</tr></thead><tbody>${[...b.months].reverse().slice(0, 36).map((r) => `<tr><th>${monthName(r[0])}</th>${shown.map(([, m]) => `<td>${r[m.at] == null ? '' : m.big(r[m.at])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : ''}
    <p class="life-foot">这里的提醒只按你填的参考范围判断，不能代替医生。</p>`
}
const badge = (state) => (state ? `<span class="life-badge ${state === '正常' ? 'fine' : 'off'}">${state === '偏高' ? icon('up', 9) : state === '偏低' ? icon('down', 9) : icon('check', 9)}${state}</span>` : '')
function pickCheck() {
  const item = L.health.checks.find((c) => c.name === chosenCheck)
  if (!item) return ''
  const last = item.rows.at(-1),
    span = last.low != null && last.high != null ? `${last.low} 到 ${last.high}` : last.high != null ? `不超过 ${last.high}` : last.low != null ? `不低于 ${last.low}` : ''
  return `<h3>${h(item.name)}</h3><p class="life-big">${h(last.value)}<small>${h(last.unit || '')}</small></p><p class="life-foot" id="c-check-read"></p><svg class="life-chart" id="c-check" tabindex="0" role="img"></svg>
    <p>${span ? `参考范围 ${h(span)}。` : ''}${h(last.note || '')}</p>${ready() ? `<button class="secondary" data-act="life-ask" data-q="${h(`我的${item.name}这几次有什么变化，要注意什么？`)}">问问这一项</button>` : ''}`
}

/* Every chart reads its idle line first, then the pointed value. */
function charts() {
  if (!L) return
  const put = (id, points, options, idle, say) => {
    const svg = document.getElementById(id),
      line = document.getElementById(id + '-read')
    if (!svg || !points.length) return
    line.textContent = idle
    svg.setAttribute('aria-label', idle + '，左右方向键看每一格')
    draw(svg, points, { ...options, read: (p) => (line.textContent = p ? say(p) : idle) })
  }
  const m = L.money,
    first = m.worth[0]
  put(
    'c-net',
    m.worth.map((w) => ({ name: w.day, short: `${Number(w.day.slice(5, 7))}/${Number(w.day.slice(8))}`, values: [w.net] })),
    { kind: 'line' },
    m.worth.length > 1 ? `${dayName(first.day)}以来${m.net >= first.net ? '多了' : '少了'} ${yuan(Math.abs(m.net - first.net))}` : '以后每次改账户，会记下当天的数',
    (p) => `${p.name.replaceAll('-', '.')}　${yuan(p.values[0])}`
  )
  const filled = m.months.filter((x) => x.in || x.out).slice(0, -1)
  put(
    'c-flow',
    m.months.map((x) => ({ name: monthName(x.month), short: shortMonth(x.month), values: [x.in, x.out] })),
    { kind: 'bars' },
    filled.length ? `平均每月花 ${yuan(Math.round(filled.reduce((a, x) => a + x.out, 0) / filled.length))}` : '近 12 个月',
    (p) => `${p.name}　进 ${yuan(p.values[0])}，出 ${yuan(p.values[1])}`
  )
  const b = L.health
  for (const [id, metric] of Object.entries(METRICS)) {
    if (!b.recent[id]) continue
    const rows = byDay() ? b.days.slice(-60) : b.months.slice(-36)
    put(
      'c-' + id,
      rows.map((r) => ({ name: byDay() ? r[0].replaceAll('-', '.') : monthName(r[0]), short: byDay() ? `${Number(r[0].slice(5, 7))}/${Number(r[0].slice(8))}` : shortMonth(r[0]), values: [r[metric.at]] })),
      metric,
      `到 ${dayName(b.recent[id].last)}`,
      (p) => `${p.name}　${p.values[0] == null ? '没有记录' : metric.big(p.values[0])}`
    )
  }
  const item = b.checks.find((c) => c.name === chosenCheck)
  const points = (item?.rows || []).filter((r) => /^-?\d+(\.\d+)?$/.test(r.value)).map((r) => ({ name: r.day.replaceAll('-', '.'), short: r.day.slice(0, 4), values: [Number(r.value)] }))
  const last = item?.rows.at(-1)
  put('c-check', points, { kind: 'line', bridge: 9, limit: last?.high ?? last?.low ?? null, limitText: last?.high != null ? '参考上限' : '参考下限' }, last ? last.day.replaceAll('-', '.') : '', (p) => `${p.name}　${p.values[0]} ${last.unit || ''}`)
}

/* The form. A row saves when it is complete and the cursor leaves it. */
const DEFAULT = { flows: { kind: '出账' }, fixed: { kind: '出账', every: '每月' }, meds: { kind: '保健品' }, events: { kind: '症状' } }
const KEYS = ['day', 'steps', 'sleep', 'rhr', 'weight', 'exercise']
function rowsOf(name) {
  if (name === 'days') return [...L.health.days].reverse().slice(0, 62).map((r) => ({ id: r[0], ...Object.fromEntries(KEYS.map((k, n) => [k, r[n]])) }))
  const rows = L.rows[name]
  if (name === 'flows') return rows.filter((r) => r.day.startsWith(formMonth())).sort((a, b) => b.day.localeCompare(a.day))
  return ['worth', 'checks', 'events'].includes(name) ? [...rows].sort((a, b) => b.day.localeCompare(a.day)) : rows
}
const formMonths = () => [...new Set([L.today.slice(0, 7), ...L.rows.flows.map((r) => r.day.slice(0, 7))])].sort().reverse()
const formMonth = () => {
  const saved = remembered('form', ''),
    list = formMonths()
  return list.includes(saved) ? saved : list[0]
}
function input(spec, value, name, fresh) {
  const base = `name="${spec.key}" aria-label="${h(spec.label)}" ${spec.need ? 'data-need' : ''}`
  if (spec.kind === 'choice')
    return `<select ${base}>${value ? '' : '<option value="">选一个</option>'}${spec.options.map((o) => option(o, o, value)).join('')}</select>`
  if (spec.kind === 'flag') return `<input type="checkbox" ${base} ${value ? 'checked' : ''}>`
  if (spec.kind === 'day') return `<input type="date" ${base} value="${h(value || '')}">`
  const digits = ['money', 'number'].includes(spec.kind)
  return `<input type="text" ${base} value="${h(value ?? '')}" placeholder="${h(fresh && spec.eg ? (spec.eg.length > 4 && !/^\d/.test(spec.eg) ? spec.eg : '例如 ' + spec.eg) : '')}" autocomplete="off" ${digits ? 'inputmode="decimal"' : `maxlength="${spec.limit}"`} ${spec.options ? `list="list-${name}"` : ''}>`
}
function line(name, row) {
  const table = L.tables[name],
    values = row || { ...DEFAULT[name], ...(table.fields[0].key === 'day' && name !== 'checks' ? { day: L.today } : {}) }
  const tools = table.single
    ? ''
    : row
      ? `${name === 'dreams' ? action('life-up', '往前排', 'up', '', 16) : ''}${action('life-drop', '删掉这一行', 'close', '', 16)}`
      : `<button class="primary" type="submit" aria-label="加进去" title="加进去">${icon('plus', 18)}</button>`
  return `<form class="life-line ${row ? '' : 'fresh'}" data-table="${name}" data-id="${h(row?.id || '')}">${table.fields
    .map((f) => `<label class="k-${f.kind}"><span>${h(f.label)}</span>${input(f, values[f.key], name, !row)}</label>`)
    .join('')}<div class="life-tools">${tools}</div></form>`
}
function fill() {
  const name = filling(),
    table = L.tables[name],
    rows = rowsOf(name)
  const list = table.fields.find((f) => f.kind === 'text' && f.options)
  return `<nav class="tabs life-tabs">${booksOf(tab()).map(([id, t]) => `<a href="${h(route('life', { tab: tab(), fill: id }))}" ${id === name ? 'aria-current="page"' : ''}>${h(t.title)}</a>`).join('')}</nav>
    <p class="life-sum" id="life-sum" aria-live="polite">${sumLine()}</p>
    <p class="life-foot">${h(table.hint)}</p>
    ${name === 'flows' ? `<label class="life-month"><select id="life-form-month" aria-label="看哪个月的账">${formMonths().map((m) => option(m, monthName(m), formMonth())).join('')}</select><span>${rows.length} 笔</span></label>` : ''}
    <div class="life-form n${table.fields.length}"><div class="life-line head" aria-hidden="true">${table.fields.map((f) => `<span class="k-${f.kind}">${h(f.label)}${f.need ? '' : '<small>可不填</small>'}</span>`).join('')}<div class="life-tools"></div></div>
      ${table.single ? line(name, rows[0] || { id: name }) : line(name) + rows.map((r) => line(name, r)).join('')}</div>
    ${list ? `<datalist id="list-${name}">${list.options.map((o) => `<option value="${h(o)}"></option>`).join('')}</datalist>` : ''}
    <div class="life-row"><button class="secondary" data-act="life-sheet" data-kind="${tab()}">下载成表格</button><button class="secondary" data-act="life-sheet" data-kind="blank">下载空白表格</button></div>`
}
const sumLine = () =>
  tab() === 'money'
    ? `净资产 <b>${yuan(L.money.net)}</b>　每个月能剩 <b>${yuan(L.money.fixed.left)}</b>`
    : `${L.health.days.length} 天的数据，${L.health.checks.length} 个体检项目，${L.health.meds.filter((m) => m.on).length} 样在吃的`
const gather = (form) => {
  const row = { id: form.dataset.id || undefined }
  for (const el of form.elements) if (el.name) row[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim()
  return row
}
const complete = (form) => all('[data-need]', form).every((el) => el.value.trim())
async function change(edits) {
  L = { ...L, ...(await lifePost('change', { edits })) }
}
async function saveLine(form) {
  if (form.dataset.busy || !complete(form)) return
  const table = form.dataset.table,
    fresh = !form.dataset.id
  form.dataset.busy = '1'
  try {
    const row = gather(form)
    await change([{ table, row }])
    form.classList.remove('wrong')
    if (table === 'flows' && fresh) localStorage.setItem('life-form', row.day.slice(0, 7))
    if (fresh || ['flows', 'days'].includes(table)) {
      redraw()
      if (fresh) $('.life-line.fresh input:not([type=date]), .life-line.fresh select')?.focus({ preventScroll: true })
    } else $('#life-sum').innerHTML = sumLine()
  } catch (error) {
    form.classList.add('wrong')
    problem(error)
  } finally {
    delete form.dataset.busy
  }
}

/* Import */
const EXPORT = '苹果的在 iPhone「健康」里点头像，选「导出所有健康数据」。其他品牌在它的健康应用或官网里找「导出数据」。'
function importer(text = '') {
  const book = tab()
  show(
    'life-window',
    '导入',
    `<div class="dialog-head"><h2>导入${book === 'money' ? '钱的' : '身体的'}数据</h2>${action('dismiss', '关闭', 'close', '', 19)}</div>
    <section><h3>选一个文件</h3><p>${book === 'money' ? '填好的表格、Excel、CSV，支付宝和微信导出的账单也认得。' : '苹果、华为、小米或别的健康应用导出的文件都行，zip、CSV、JSON、Excel 都可以。没见过的格式让 AI 认一下。'}</p>
      ${book === 'health' ? `<p class="hint">${EXPORT}</p>` : ''}
      ${inApp ? '<p class="hint">应用窗口里不能选文件。请让 AI 助手运行 ./brain life import 文件，或用浏览器打开。</p>' : '<input type="file" id="life-file" accept=".xlsx,.csv,.tsv,.txt,.json,.jsonl,.zip,.xml" aria-label="选文件">'}<p id="life-wait" role="status"></p></section>
    <section><h3>贴一段文字，让 AI 分好类</h3><p>${book === 'money' ? '银行短信、记在备忘录里的账都行。' : '体检报告、病历、药盒上的字都行。照片先用手机识别成文字。'}</p>
      <textarea id="life-text" rows="6" maxlength="40000" aria-label="要整理的文字">${h(text)}</textarea>
      ${L.assistant.ready ? `<button class="primary" data-act="life-sort">整理</button><p class="hint">这段文字会发给你接入的 AI。</p>` : `<p class="hint">还没接入 AI，也可以两步完成。先复制要求和文字，发给你常用的 AI，再把它的回答贴到上面。</p><div class="life-row"><button class="secondary" data-act="life-copy">复制给 AI</button><button class="primary" data-act="life-sorted">读它的回答</button></div>`}</section>`
  )
}
function puzzle(found) {
  waiting = found
  show(
    'life-window',
    '让 AI 认一下',
    `<div class="dialog-head"><h2>这个格式没见过</h2>${action('dismiss', '关闭', 'close', '', 19)}</div>
    <p>文件读到了，里面有 ${found.unknown.length} 组数据。让 AI 看看每一列是什么，剩下的在这台电脑上算。</p>
    <ul class="life-sets">${found.unknown.slice(0, 8).map(([title, n]) => `<li><span>${h(title)}</span><span>${amount(n)} 行</span></li>`).join('')}</ul>
    <p class="hint">只会发出列名、常见取值和每组最多十二行样例，不会发整份文件。</p>
    ${L.assistant.ready ? '<div class="life-row"><button class="primary" data-act="life-map">让 AI 认一下</button></div>' : `<p>还没接入 AI。先复制，发给你常用的 AI，再把它的回答贴到下面。</p><textarea id="life-text" rows="5" aria-label="AI 的回答" placeholder="把 AI 的回答贴在这里"></textarea><div class="life-row"><button class="secondary" data-act="life-copy">复制给 AI</button><button class="primary" data-act="life-mapped">读它的回答</button></div>`}`
  )
}
function review(found) {
  if (found.unknown) return puzzle(found)
  waiting = found
  const parts = Object.entries(found.rows)
  const row = (name, r) => {
    const fields = L.tables[name].fields.filter((f) => r[f.key] != null)
    return `<label><input type="checkbox" checked value="${h(r.id)}"><span>${fields.map((f) => `<em>${h(f.label)}</em>${h(r[f.key] === true ? '是' : r[f.key])}`).join(' ')}</span></label>`
  }
  show(
    'life-window',
    '看一眼再存',
    `<div class="dialog-head"><h2>看一眼再存</h2>${action('dismiss', '关闭', 'close', '', 19)}</div>
    ${parts
      .map(([name, rows]) => {
        const count = found.counts[name],
          few = count <= 60
        return `<section><h3>${h(L.tables[name].title)}　${count} ${name === 'days' ? '天' : '条'}</h3>${found.span[name] && !few ? `<p>${found.span[name].map((d) => d.replaceAll('-', '.')).join(' 到 ')}，先看前几条。</p>` : ''}<div class="life-review ${few ? '' : 'sample'}">${(few ? rows : rows.slice(0, 6)).map((r) => row(name, r)).join('')}</div></section>`
      })
      .join('')}
    <p class="hint">${found.skipped ? `有 ${found.skipped} 行没有认出来或不算收支，跳过了。` : ''}存过的不会重复记。</p>
    <div class="life-row"><button class="primary" data-act="life-keep">存进去</button><button class="secondary" data-act="dismiss">先不存</button></div>`
  )
}
async function wait(button, work) {
  if (busy) return
  busy = true
  if (button) button.disabled = true
  try {
    return await work()
  } finally {
    busy = false
    if (button) button.disabled = false
  }
}

/* Assistant */
const ASK = {
  money: ['这个月花得最多的是什么？', '照现在这样，梦想什么时候能实现？', '帮我记一笔，午饭 25 元'],
  health: ['最近睡得怎么样？', '体检里有哪些要留意？', '我现在在吃什么？'],
}
function side() {
  const a = L.assistant,
    remind = [...L.money.remind.map((r) => ['money', ...r]), ...L.health.remind.map((r) => ['health', ...r])]
  return `<header>${keeper()}<div><h2>${h(a.name)}</h2><p>${ready() ? '能看你的看板，也能帮你改，你点头才动' : '还没接入 AI，现在可以找记录'}</p></div>${write() ? action('life-connect', '接入 AI', 'tune', '', 18) : ''}</header>
    ${remind.length ? `<ul class="life-remind">${remind.slice(0, 5).map(([, title, text]) => `<li>${icon('flag', 18)}<div><strong>${h(title)}</strong><p>${h(text)}</p></div></li>`).join('')}</ul>` : ''}
    <div class="life-chat" id="life-chat">${chat.length ? chat.map(bubble).join('') : ready() ? ASK[tab()].map((q) => `<button class="life-try" data-act="life-ask" data-q="${h(q)}">${h(q)}</button>`).join('') : write() ? '<button class="primary" data-act="life-connect">接入 AI</button>' : ''}</div>
    <form class="life-say"><textarea name="q" rows="2" maxlength="4000" placeholder="${ready() ? '问点什么，或者说一笔账' : '找药名、账单、体检项目'}" aria-label="${ready() ? '问' : '找'}${h(a.name)}"></textarea><button class="primary" type="submit" aria-label="${ready() ? '发送' : '找'}">${icon(ready() ? 'arrow' : 'search', 18)}</button></form>`
}
function bubble(item, n) {
  if (item.role === 'user') return `<p class="life-me">${h(item.content)}</p>`
  if (item.wait) return `<p class="life-they" role="status">${ready() ? '正在看你的资料' : '正在找'}</p>`
  return `<div class="life-they ${item.bad ? 'bad' : ''}">${item.content ? `<p>${h(item.content)}</p>` : ''}
    ${(item.hits || []).map((x) => `<p class="life-hit"><small>${h(x.where)}</small>${x.page ? `<a href="${pageLink(x.page)}">${h(x.text)}</a>` : `<a href="${h(route('life', { tab: x.book, fill: x.table }))}">${h(x.text)}</a>`}</p>`).join('')}
    ${(item.edits || [])
      .map(
        (e, i) => `<div class="life-edit"><strong>${h(e.title)}，${h(e.where)}</strong><dl>${(e.new.length ? e.new : e.old)
          .map(([k, v]) => {
            const before = e.new.length && e.old.find((o) => o[0] === k)
            return `<dt>${h(k)}</dt><dd>${before && before[1] !== v ? `<del>${h(before[1])}</del> ` : ''}${h(v)}</dd>`
          })
          .join('')}</dl>${e.done ? `<p class="life-done">${icon('check', 18)}${h(e.done)}</p>` : `<div class="life-row"><button class="primary" data-act="life-yes" data-n="${n}" data-i="${i}">就这么改</button><button class="secondary" data-act="life-no" data-n="${n}" data-i="${i}">不用了</button></div>`}</div>`
      )
      .join('')}</div>`
}
// Show the latest question first, so a long answer starts at its beginning.
const scrollChat = () => {
  const at = $('#life-chat')
  const mine = at && all('.life-me', at).at(-1)
  if (mine) at.scrollTop += mine.getBoundingClientRect().top - at.getBoundingClientRect().top - 4
}
const refreshSide = () => {
  const at = $('.life-side')
  if (!at) return
  const text = $('.life-say textarea', at)?.value || ''
  at.innerHTML = side()
  if (text) $('.life-say textarea', at).value = text
  scrollChat()
}
async function ask(q) {
  q = q.trim()
  if (!q || busy) return
  const history = chat.filter((c) => c.content && !c.bad).map(({ role, content }) => ({ role, content }))
  const reply = { role: 'assistant', wait: true }
  chat.push({ role: 'user', content: q }, reply)
  refreshSide()
  await wait(null, async () => {
    try {
      if (ready()) {
        const result = await lifePost('ask', { question: q, history })
        Object.assign(reply, { content: result.answer + (result.wrong ? '\n有一处改动没写对，没有列出来。' : ''), edits: result.edits })
      } else {
        const found = await api('life/find', { q })
        const hits = [...found.hits, ...found.notes]
        Object.assign(reply, { content: hits.length ? `找到 ${found.total + found.notes.length} 条` : '没有找到，换个词试试。', hits: hits.slice(0, 20) })
      }
    } catch (error) {
      Object.assign(reply, { content: error.message, bad: true })
    } finally {
      delete reply.wait
      refreshSide()
    }
  })
}
const WAYS = {
  claude: ['本机的 Claude Code', '用你在终端里登录的账号，不用填密钥'],
  codex: ['本机的 Codex', '用你在终端里登录的账号，不用填密钥'],
  anthropic: ['Claude 接口', '填自己的 API 密钥'],
  openai: ['兼容 OpenAI 的接口', 'DeepSeek、Kimi、通义这些都能接，本机的 Ollama 也行'],
  off: ['先不接', '只能找记录，不会发出任何内容'],
}
function connect() {
  const a = L.assistant
  show(
    'life-window',
    '接入 AI',
    `<div class="dialog-head"><h2>接入你的 AI</h2>${action('dismiss', '关闭', 'close', '', 19)}</div>
    <form id="life-ai"><fieldset><legend>用哪个</legend>${Object.entries(WAYS)
      .map(([id, [name, text]]) => {
        const missing = ['claude', 'codex'].includes(id) && !a.found.includes(id)
        return `<label class="life-way"><input type="radio" name="way" value="${id}" ${a.way === id ? 'checked' : ''} ${missing ? 'disabled' : ''}><span><strong>${name}</strong><small>${missing ? '这台电脑上没有找到' : text}</small></span></label>`
      })
      .join('')}</fieldset>
    <div id="life-api"><label>接口地址<input name="url" value="${h(a.url)}" placeholder="https://" list="life-urls" autocomplete="off" spellcheck="false"></label>
      <datalist id="life-urls"><option value="https://api.deepseek.com">DeepSeek</option><option value="https://api.moonshot.cn/v1">Kimi</option><option value="https://dashscope.aliyuncs.com/compatible-mode/v1">通义千问</option><option value="http://127.0.0.1:11434/v1">本机 Ollama</option></datalist>
      <label>模型名称<input name="model" value="${h(a.model)}" placeholder="服务商给的模型名" autocomplete="off" spellcheck="false"></label>
      <label>密钥<input name="key" type="password" placeholder="${a.hasKey ? '已经存了，不改就空着' : '本机模型可以不填'}" autocomplete="off"></label>
      <p class="hint">密钥只存在这台电脑的个人库里，不会显示出来，也不会进 Git。</p></div>
    <fieldset><legend>给它看什么</legend>${[
      ['money', '钱'],
      ['health', '身体'],
      ['notes', '笔记、项目和手上的活'],
    ]
      .map(([id, name]) => `<label class="life-check"><input type="checkbox" name="share" value="${id}" ${a.share.includes(id) ? 'checked' : ''}>${name}</label>`)
      .join('')}<p class="hint">每次提问，勾选的内容会发给你选的 AI。除非用的是本机模型，否则资料会离开这台电脑。</p></fieldset>
    <label>叫它什么<input name="name" value="${h(a.name)}" maxlength="12" autocomplete="off"></label>
    <div class="life-row"><button class="primary" type="submit">存好</button></div></form>`
  )
  way()
}
function way() {
  const chosen = $('#life-ai [name=way]:checked')?.value
  $('#life-api').hidden = !['anthropic', 'openai'].includes(chosen)
  if (chosen === 'anthropic' && !$('#life-ai [name=url]').value) {
    $('#life-ai [name=url]').value = 'https://api.anthropic.com'
    $('#life-ai [name=model]').value ||= 'claude-opus-5-6'
  }
}

/* Events */
export async function handle(btn) {
  const { act, n, i } = btn.dataset
  if (act === 'life-range') {
    localStorage.setItem('life-range', btn.dataset.value)
    return redraw()
  }
  if (act === 'life-check') {
    chosenCheck = btn.dataset.name
    all('.life-checks tr').forEach((tr) => tr.classList.toggle('on', $('button', tr)?.dataset.name === chosenCheck))
    $('#life-pick').innerHTML = pickCheck()
    return charts()
  }
  if (act === 'life-jump') {
    $('.life-side').scrollIntoView({ block: 'start' })
    return $('.life-say textarea').focus({ preventScroll: true })
  }
  if (act === 'life-import') {
    waiting = null
    return importer()
  }
  if (act === 'life-connect') return connect()
  if (act === 'life-ask') return ask(btn.dataset.q)
  if (act === 'life-sheet') {
    const kind = btn.dataset.kind,
      url = URL.createObjectURL(await lifeSheet(kind)),
      a = document.createElement('a')
    a.href = url
    a.download = { blank: '看板空白表格', money: '我的账本', health: '我的健康记录' }[kind] + '.xlsx'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    return
  }
  if (act === 'life-drop' || act === 'life-up') {
    const { table, id } = btn.closest('form').dataset
    if (act === 'life-up') await change([{ table, id, move: 'up' }])
    else {
      const row = rowsOf(table).find((r) => r.id === id)
      await change([{ table, drop: id }])
      undo = { table, row }
      toast('删掉了一行', '', '', { act: 'life-undo', id, label: '撤销' })
    }
    return redraw()
  }
  if (act === 'life-undo' && undo) {
    await change([undo])
    undo = null
    $('#toast').hidden = true
    return redraw()
  }
  if (act === 'life-copy' && waiting?.prompt) {
    await navigator.clipboard.writeText(waiting.prompt)
    return toast('复制好了，发给你的 AI')
  }
  if (act === 'life-map' || act === 'life-mapped') {
    return wait(btn, async () => {
      btn.textContent = '正在认'
      try {
        review(await lifePost(act.slice(5), { id: waiting.id, text: $('#life-text')?.value }))
      } finally {
        btn.textContent = act === 'life-map' ? '让 AI 认一下' : '读它的回答'
      }
    })
  }
  if (act === 'life-copy') {
    const text = $('#life-text').value.trim()
    if (!text) throw Error('先把要整理的文字贴上来。')
    const { prompt } = await api('life/prompt', { book: tab() })
    await navigator.clipboard.writeText(prompt + '\n\n要整理的文字：\n' + text)
    $('#life-text').value = ''
    $('#life-text').placeholder = '把 AI 的回答贴在这里'
    return toast('复制好了，发给你的 AI')
  }
  if (act === 'life-sort' || act === 'life-sorted') {
    const text = $('#life-text').value
    return wait(btn, async () => {
      const label = btn.textContent
      btn.textContent = '正在整理'
      try {
        review(await lifePost(act.slice(5), { book: tab(), text }))
      } finally {
        btn.textContent = label
      }
    })
  }
  if (act === 'life-keep') {
    const leave = all('.life-review:not(.sample) input:not(:checked)', panel).map((el) => el.value)
    return wait(btn, async () => {
      const result = await lifePost('keep', { id: waiting.id, leave })
      waiting = null
      L = { ...L, ...result }
      panel.close()
      redraw()
      const count = Object.values(result.added).reduce((a, b) => a + b, 0)
      toast(count ? `存好了，${count} 条是新的` : '这些以前都存过了')
    })
  }
  if (act === 'life-yes' || act === 'life-no') {
    const edit = chat[n].edits[i]
    if (act === 'life-yes') await change([edit.edit])
    edit.done = act === 'life-yes' ? '改好了' : '没有改'
    return redraw()
  }
}
main.addEventListener('submit', (e) => {
  if (e.target.matches('.life-line')) {
    e.preventDefault()
    if (!complete(e.target)) return toast('带「可不填」的可以空着，其他的都要写上')
    saveLine(e.target)
  } else if (e.target.matches('.life-say')) {
    e.preventDefault()
    const box = $('textarea', e.target),
      text = box.value
    if (busy) return
    box.value = ''
    ask(text).catch(problem)
  }
})
main.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('.life-say textarea')) {
    e.preventDefault()
    e.target.form.requestSubmit()
  }
})
main.addEventListener('change', (e) => {
  if (e.target.id === 'life-month' || e.target.id === 'life-form-month') {
    localStorage.setItem(e.target.id === 'life-month' ? 'life-month' : 'life-form', e.target.value)
    return redraw()
  }
  const form = e.target.closest('.life-line')
  if (form?.dataset.id) saveLine(form)
})
panel.addEventListener('change', (e) => {
  if (e.target.name === 'way') way()
  if (e.target.id === 'life-file' && e.target.files[0]) {
    const file = e.target.files[0]
    $('#life-wait').textContent = file.size > 30e6 ? '正在读，文件大的话要等一两分钟' : '正在读'
    wait(e.target, async () => review(await lifeUpload(file, tab())))
      .catch(problem)
      .finally(() => $('#life-wait') && ($('#life-wait').textContent = ''))
  }
})
panel.addEventListener('submit', (e) => {
  if (e.target.id !== 'life-ai') return
  e.preventDefault()
  const data = new FormData(e.target)
  const way = data.get('way')
  const remote = ['anthropic', 'openai'].includes(way)
  const settings = { way, name: data.get('name'), share: data.getAll('share'), model: remote ? data.get('model') : '' }
  if (remote) settings.url = data.get('url')
  if (data.get('key')) settings.key = data.get('key')
  wait($('button[type=submit]', e.target), async () => {
    L.assistant = await lifePost('settings', settings)
    panel.close()
    redraw()
    toast(way === 'off' ? '已经断开' : L.assistant.ready ? '接好了，问一句试试' : '存好了，但还不能用')
  }).catch(problem)
})
