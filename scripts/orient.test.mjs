// Rotate and flip: the turns add up, and a rectangle drawn on the picture stays
// over the same part of it.
//
//   npm run test:orient

import assert from 'node:assert/strict'
import { NO_TURN, addTurn, isUnturned, turnRect, scaleRect } from '../src/lib/orient.ts'

const OPS = ['left', 'right', 'flipH', 'flipV']

// A picture as its four corners' labels, so every turn can be done for real.
const real = {
  right: ([a, b, c, d]) => [c, a, d, b],
  left: ([a, b, c, d]) => [b, d, a, c],
  flipH: ([a, b, c, d]) => [b, a, d, c],
  flipV: ([a, b, c, d]) => [c, d, a, b]
}
const START = ['tl', 'tr', 'bl', 'br']
const show = ({ quarters, flipped }) => {
  let p = flipped ? real.flipH(START) : START
  for (let i = 0; i < quarters; i++) p = real.right(p)
  return p.join()
}

// Every chain of four presses ends where doing them one by one would.
for (const a of OPS) for (const b of OPS) for (const c of OPS) for (const d of OPS) {
  let turn = NO_TURN
  let picture = START
  for (const op of [a, b, c, d]) {
    turn = addTurn(turn, op)
    picture = real[op](picture)
    assert.equal(show(turn), picture.join(), `${a} ${b} ${c} ${d} at ${op}`)
  }
}

assert.ok(isUnturned(['right', 'right', 'right', 'right'].reduce(addTurn, NO_TURN)))
assert.ok(isUnturned(['flipH', 'flipH'].reduce(addTurn, NO_TURN)))

const rect = { x: 10, y: 20, width: 30, height: 40, id: 'a' }
assert.deepEqual(turnRect(rect, 'right', 200, 100), { x: 40, y: 10, width: 40, height: 30, id: 'a' })
assert.deepEqual(turnRect(rect, 'left', 200, 100), { x: 20, y: 160, width: 40, height: 30, id: 'a' })
assert.deepEqual(turnRect(rect, 'flipH', 200, 100), { x: 160, y: 20, width: 30, height: 40, id: 'a' })
assert.deepEqual(turnRect(rect, 'flipV', 200, 100), { x: 10, y: 40, width: 30, height: 40, id: 'a' })
assert.deepEqual(turnRect(turnRect(rect, 'right', 200, 100), 'left', 100, 200), rect)
assert.deepEqual(scaleRect(rect, 0.5), { x: 5, y: 10, width: 15, height: 20, id: 'a' })

console.log('orient: ok')
