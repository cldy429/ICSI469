import {test} from 'node:test';
import assert from 'node:assert/strict';
import {duelLayout} from '../public/js/bout-preview.js';

const bout = (phase, a = 47, b = 53) => ({phase, wrestlers: [
  {x: a, y: 50, state: 'wrestling'}, {x: b, y: 50, state: 'wrestling'},
]});

test('bout close-up preserves the distance order and brings hands into contact only in the server grapple phase', () => {
  const far = duelLayout(bout('approach', 30, 70));
  const near = duelLayout(bout('approach'));
  const gripping = duelLayout(bout('grapple'));
  const separated = duelLayout(bout('separate'));
  assert(far.gap > near.gap);
  assert(near.gap > gripping.gap);
  assert(separated.gap > gripping.gap);
  assert.equal(gripping.grip, 1);
  for (const pose of [far, near, separated]) assert.equal(pose.grip, 0);
  assert.deepEqual(duelLayout(bout('grapple', 53, 47)), gripping);
});

test('a close-up cannot invent a winner or fall independently of the received wrestler states', () => {
  const active = duelLayout(bout('grapple'));
  assert.equal(active.win0 + active.win1 + active.fall0 + active.fall1, 0);
  const finished = bout('finished');
  finished.wrestlers[0].state = 'winner'; finished.wrestlers[1].state = 'fallen';
  const result = duelLayout(finished);
  assert.equal(result.win0, 1); assert.equal(result.fall1, 1);
  assert.equal(result.fall0, 0); assert.equal(result.win1, 0);
  assert.equal(result.grip, 0);
});
