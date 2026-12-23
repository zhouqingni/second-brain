import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as land from '../web/land.js'
import { layout, resolve } from '../web/pixel.js'

const templates = JSON.parse(readFileSync(new URL('../web/town-plans.json', import.meta.url), 'utf8'))
const place = (id, template, x, y) => ({ id, x, y, box: layout(templates[template].plan) })
const starter = () => [
  place('square', 'clocktower', 760, 470),
  place('post-office', 'post', 600, 400),
  place('newsstand', 'kiosk', 912, 424),
  place('library', 'library', 780, 270),
  place('notice-board', 'board', 648, 552),
  place('station', 'station', 936, 612),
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

test('the six public buildings fit the default map and every road reaches the square', () => {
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
