import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validArcheryPacket, filterArchers} from '../public/js/archery.js';
import {archeryTargetPoint} from '../public/js/field.js';
import {createArchery, archeryPacket} from '../../naadam-api/src/archery-demo.js';
const roster = Array.from({length: 25}, (_, id) => ({id, i: id, bib: id + 1, name: 'Харваач ' + id, en: 'Archer ' + id,
  gender: 'male', aimag: 'Төв', rank: 'Сумын мэргэн', club: 'Уухай', skill: .55 + id % 3 / 10}));
const plan = createArchery(roster, 42);
const frame = second => ({...archeryPacket(plan, second), runId: 'test', speed: 5});

test('the frontend accepts all four rounds and rejects corrupt profiles, counts and shots', () => {
  for (let second = 0; second <= plan.duration; second++) assert.equal(validArcheryPacket(frame(second)), true);
  for (const mutate of [p => { p.archers[1].id = p.archers[0].id; }, p => { p.completedShots = 500; },
    p => { p.shots[0].seq = 401; }, p => { p.archers[0].roundScores = [5, 0, 0, 0]; }, p => { p.done = true; p.winner = null; }]) {
    const invalid = structuredClone(frame(100)); mutate(invalid); assert.equal(validArcheryPacket(invalid), false);
  }
});
test('a registration outside the first few archers can be found by bib, club or title', () => {
  assert.equal(filterArchers(roster, '#25')[0].id, 24);
  assert.equal(filterArchers(roster, 'Уухай').length, 25);
  assert.equal(filterArchers(roster, 'Сумын').length, 25);
  assert.equal(filterArchers(roster, 'missing').length, 0);
});
test('all 30 sur have distinct hit positions and misses stay inside the drawn field', () => {
  const positions = Array.from({length: 30}, (_, sur) => archeryTargetPoint({hit: true, sur}));
  assert.equal(new Set(positions.map(p => p[0])).size, 30);
  for (const shot of plan.shots) {
    const [x, y] = archeryTargetPoint(shot); assert.ok(x > 0 && x < 1000 && y > 200 && y < 450);
    if (shot.hit) assert.equal(y, 316);
  }
});
