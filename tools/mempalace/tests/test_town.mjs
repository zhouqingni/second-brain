import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as land from '../web/land.js'
import { layout, resolve, useModels } from '../web/pixel.js'

const templates = JSON.parse(readFileSync(new URL('../web/town-plans.json', import.meta.url), 'utf8'))
const models = JSON.parse(readFileSync(new URL('../web/models.json', import.meta.url), 'utf8'))
useModels(models)
const place = (id, template, x, y) => ({ id, x, y, box: layout(templates[template].plan) })
const starter = () => [
  place('square', 'hub', 760, 470),
  place('post-office', 'post', 600, 400),
  place('newsstand', 'kiosk', 912, 424),
  place('library', 'library', 780, 270),
  place('notice-board', 'board', 640, 568),
  place('station', 'station', 936, 612),
  place('fountain', 'fountain', 760, 528),
]
const others = (list, item) => list.filter((p) => p !== item)

test('a plan overrides its template one level deep and leaves the template alone', () => {
  const before = JSON.stringify(templates)
  const plan = resolve({ template: 'cafe', wall: '#112233', roof: { color: '#445566' } }, templates)
  assert.equal(plan.wall, '#112233')
  assert.deepEqual(plan.roof, { ...templates.cafe.plan.roof, color: '#445566' })
  assert.equal(plan.sign.text, templates.cafe.plan.sign.text)
  assert.equal(JSON.stringify(templates), before)
})

test('the public buildings fit the default map and every road reaches the square', () => {
  const mask = land.terrain(7)
  const list = starter()
  for (const p of list) assert.ok(land.fits(mask, p, p.box, others(list, p)), p.id)
  const { paths } = land.roads(mask, list, list[0])
  for (const p of list.slice(1)) {
    const path = paths.get(p.id)
    assert.ok(path?.length > 1, p.id + ' has a road')
    assert.ok(Math.hypot(path[0][0] - p.x, path[0][1] - p.y) < 24, p.id + ' starts at the door')
    assert.ok(Math.hypot(path.at(-1)[0] - 760, path.at(-1)[1] - 470) < 70, p.id + ' ends at the square')
  }
})

test('new buildings find dry, free ground until the town is crowded', () => {
  const mask = land.terrain(7)
  const list = starter()
  for (let n = 0; n < 16; n++) {
    const box = layout(templates[Object.keys(templates)[n]].plan)
    const spot = land.findSpot(mask, box, list, list[0])
    assert.ok(spot, 'building ' + n)
    assert.ok(land.fits(mask, spot, box, list))
    list.push({ id: 'n' + n, ...spot, box })
  }
  const { paths } = land.roads(mask, list, list[0])
  assert.equal(paths.size >= list.length - 1, true)
})

test('water and other buildings refuse a move, and the same seed gives the same land', () => {
  const mask = land.terrain(7)
  const list = starter()
  const cafe = layout(templates.cafe.plan)
  assert.equal(land.fits(mask, { x: 780, y: 270 }, cafe, list), false)
  assert.equal(land.fits(mask, { x: 1436, y: 400 }, cafe, list), false)
  assert.deepEqual(land.terrain(7), mask)
  assert.notDeepEqual(land.terrain(8), mask)
})

test('every model is a clean bitmap, and a full hub still fits its square', () => {
  for (const [id, m] of Object.entries(models)) {
    assert.ok(m.name && /^#[0-9a-f]{6}$/.test(m.color), id)
    assert.ok(m.rows.every((row) => row.length === 14), id)
    assert.deepEqual([...new Set(m.rows.join('').replace(/[ .]/g, ''))].filter((c) => !m.colors[c]), [], id)
  }
  const list = starter()
  const plan = { ...templates.hub.plan, models: Object.keys(models).slice(0, 8) }
  list[0].box = layout(plan)
  assert.ok(list[0].box.w > layout(templates.hub.plan).w)
  assert.ok(land.fits(land.terrain(7), list[0], list[0].box, others(list, list[0])))
})

test('a new building is not put out of sight behind a tall one', () => {
  const mask = land.terrain(7),
    hub = starter()[0],
    box = layout(templates.fountain.plan)
  const spot = land.findSpot(mask, box, [hub], hub)
  assert.ok(spot.y > hub.y || Math.abs(spot.x - hub.x) >= (hub.box.w + box.w) / 2 || spot.y < hub.y - hub.box.h, JSON.stringify(spot))
})
