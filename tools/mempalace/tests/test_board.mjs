import assert from 'node:assert/strict'
import test from 'node:test'
import { arrange, fromEvents, grow } from '../web/tree.js'

const step = (id, state, after = [], day = '') => ({ id, state, after, day, title: id, note: '' })
const sample = () => [
  step('who', 'done', [], '2025-04-10'),
  step('draw', 'done', ['who'], '2025-04-10'),
  step('five', 'done', ['who'], '2025-04-14'),
  step('bridge', 'dropped', ['five'], '2025-04-14'),
  step('three', 'here', ['five', 'draw'], '2025-04-16'),
  step('meet', 'todo', ['three']),
]

test('the trunk is straight, the first step is at the bottom, and no two steps share a place', () => {
  const steps = sample(),
    shape = arrange(steps)
  const at = Object.fromEntries(steps.map((s) => [s.id, shape.at(s)]))
  assert.equal(at.who.row, shape.rows)
  assert.equal(at.meet.row, 1)
  assert.equal(new Set(['who', 'three', 'meet'].map((id) => at[id].col)).size, 1)
  assert.equal(new Set(Object.values(at).map((p) => p.row + ':' + p.col)).size, steps.length)
  assert.ok(Object.values(at).every((p) => p.col >= 1 && p.col <= shape.cols))
})

test('what the user wrote grows above the last step and what is left moves on top', () => {
  const steps = grow(sample(), [
    { day: '2025-04-12', titles: ['太早'] },
    { day: '2025-04-17', titles: ['回信', '画底稿'] },
    { day: '2025-04-18', titles: ['寄出'] },
  ])
  assert.deepEqual(steps.filter((s) => s.state === 'here').map((s) => s.title), ['寄出'])
  assert.equal(steps.find((s) => s.id === 'three').state, 'done')
  assert.deepEqual(steps.find((s) => s.id === 'meet').after, ['me-2025-04-18'])
  assert.equal(steps.find((s) => s.day === '2025-04-17').title, '回信、画底稿')
  assert.ok(!steps.some((s) => s.title === '太早'))
  assert.equal(sample().length, grow(sample(), []).length)
  assert.equal(arrange(steps).at(steps.at(-1)).row, 1)
})

test('a project without steps still gets a line from its events and next step', () => {
  const steps = fromEvents(
    [
      { day: '2025-04-18', summary: '定成三站' },
      { day: '2025-04-10', summary: '第一次试走' },
    ],
    '印地图'
  )
  assert.deepEqual(steps.map((s) => [s.title, s.state]), [['第一次试走', 'done'], ['定成三站', 'here'], ['印地图', 'todo']])
  assert.equal(arrange(steps).cols, 1)
  assert.deepEqual(fromEvents([], ''), [])
  assert.equal(grow([], [{ day: '2025-04-18', titles: ['开工'] }])[0].state, 'here')
})
