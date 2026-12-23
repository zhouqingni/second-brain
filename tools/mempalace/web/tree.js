// A project's progress as a tree. The first step is at the bottom and branches grow sideways.
// Plain functions over plain data, so the shape can be tested without a page.

const byId = (steps) => new Map(steps.map((s) => [s.id, s]))

export function arrange(steps) {
  const all = byId(steps)
  const parents = (s) => (s.after || []).map((id) => all.get(id)).filter(Boolean)
  const kids = (s) => steps.filter((k) => (k.after || []).includes(s.id))
  const level = new Map()
  // Steps only name earlier ones, so one pass in order is enough.
  for (const s of steps) level.set(s.id, Math.max(-1, ...parents(s).map((p) => level.get(p.id) ?? -1)) + 1)
  const depth = new Map()
  for (const s of [...steps].reverse()) depth.set(s.id, Math.max(0, ...kids(s).map((k) => (depth.get(k.id) || 0) + 1)))

  // The trunk runs through the step the project is at now.
  const here = steps.find((s) => s.state === 'here') || steps.at(-1)
  const trunk = [here]
  for (let s = here; parents(s).length; trunk.unshift(s)) s = parents(s).reduce((a, b) => (level.get(b.id) > level.get(a.id) ? b : a))
  for (let s = here; kids(s).length; trunk.push(s)) s = kids(s).reduce((a, b) => (depth.get(b.id) > depth.get(a.id) ? b : a))

  const column = new Map(),
    taken = new Set()
  const free = (from, to, x) => {
    for (let l = from; l <= to; l++) if (taken.has(l + ':' + x)) return false
    return true
  }
  for (const s of trunk) column.set(s.id, 0), taken.add(level.get(s.id) + ':0')
  let side = 1
  for (const s of steps.filter((s) => !column.has(s.id)).sort((a, b) => level.get(a.id) - level.get(b.id))) {
    const up = parents(s),
      down = kids(s),
      l = level.get(s.id)
    const from = up.length ? Math.min(...up.map((p) => level.get(p.id) + 1)) : l
    const to = down.length ? Math.max(l, Math.min(...down.map((k) => level.get(k.id) - 1))) : l
    const home = up.length ? (column.get(up[0].id) ?? 0) : 0
    let x = null
    for (let d = 0; x === null; d++) x = [home + side * d, home - side * d].find((c) => free(from, to, c)) ?? null
    if (x !== home) side = -side
    column.set(s.id, x)
    for (let q = from; q <= to; q++) taken.add(q + ':' + x)
  }
  const left = Math.min(...column.values()),
    top = Math.max(...level.values())
  return {
    rows: top + 1,
    cols: Math.max(...column.values()) - left + 1,
    level: (s) => level.get(s.id),
    at: (s) => ({ row: top + 1 - level.get(s.id), col: column.get(s.id) - left + 1 }),
    parents,
  }
}

// What the user wrote after the last recorded step grows on top of it, one step per day.
export function grow(steps, days) {
  const here = steps.find((s) => s.state === 'here') || steps.at(-1)
  const fresh = days.filter((d) => !here || d.day >= here.day).slice(-6)
  if (!fresh.length) return steps
  const own = fresh.map((d, i) => ({
    id: 'me-' + d.day,
    day: d.day,
    title: d.titles.join('、'),
    note: '',
    mine: true,
    state: i === fresh.length - 1 ? 'here' : 'done',
    after: i ? ['me-' + fresh[i - 1].day] : here ? [here.id] : [],
  }))
  const top = own.at(-1).id
  const old = steps.map((s) =>
    s === here
      ? { ...s, state: s.state === 'here' ? 'done' : s.state }
      : s.state === 'todo' && s.after.includes(here.id)
        ? { ...s, after: s.after.map((id) => (id === here.id ? top : id)) }
        : s
  )
  const todo = old.filter((s) => s.state === 'todo')
  return [...old.filter((s) => s.state !== 'todo'), ...own, ...todo]
}

// A project without steps still has dated events and a next step.
export function fromEvents(events, next) {
  const steps = [...events]
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-12)
    .map((e, i, list) => ({
      id: 'e' + i,
      day: e.day,
      title: e.summary,
      note: '',
      state: i === list.length - 1 ? 'here' : 'done',
      after: i ? ['e' + (i - 1)] : [],
    }))
  if (next) steps.push({ id: 'next', day: '', title: next, note: '', state: 'todo', after: steps.length ? [steps.at(-1).id] : [] })
  return steps
}
