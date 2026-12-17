import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validRacePacket, filterHorses, RACE_PACKS, packForRank, raceGroup, raceStats} from '../public/js/racing.js';
import {raceRoutePoint} from '../public/js/field.js';
import {createRace, racingPacket} from '../../naadam-api/src/racing-demo.js';

const roster = Array.from({length: 100}, (_, id) => ({id, bib: id + 1, name: 'Хүлэг ' + (id + 1), en: 'Horse ' + (id + 1),
  rider: 'Унаач ' + id, trainer: 'Уяач ' + id, origin: 'Төв', color: '#c49e76', stamina: 75 + id % 24}));
const plan = createRace(roster, 42);
const frame = second => racingPacket(plan, second, {runId: 'shared-test', age: 'Азарга'});

test('the frontend accepts every 100-horse server frame through the finish', () => {
  for (let second = 0; second < 200; second++) assert.equal(validRacePacket(frame(second)), true);
  for (const mutate of [p => { p.horses[1].id = p.horses[0].id; }, p => { p.horses.pop(); },
    p => { p.horses[0].progress = 101; }, p => { p.horses[0].color = 'url(unsafe)'; }]) {
    const invalid = structuredClone(frame(50)); mutate(invalid); assert.equal(validRacePacket(invalid), false);
  }
});
test('all 100 entries remain searchable, including a horse outside the leading ten', () => {
  assert.equal(filterHorses(roster, '', 10).items.length, 10);
  assert.equal(filterHorses(roster, '', 100).items.length, 100);
  assert.equal(filterHorses(roster, '#100').items[0].id, 99);
  assert.equal(filterHorses(roster, 'Уяач 99').items[0].id, 99);
  assert.equal(filterHorses(roster, 'missing').items.length, 0);
});
test('the whole schematic route stays visible and advances continuously to the finish', () => {
  assert.deepEqual(raceRoutePoint(0), [105, 475]); assert.deepEqual(raceRoutePoint(1), [884, 174]);
  let previous = raceRoutePoint(0);
  for (let i = 1; i <= 1000; i++) {
    const point = raceRoutePoint(i / 1000);
    assert.ok(point[0] >= 50 && point[0] <= 950 && point[1] >= 80 && point[1] <= 600);
    assert.ok(Math.hypot(point[0] - previous[0], point[1] - previous[1]) < 3);
    previous = point;
  }
});

test('rank packs cover every horse once and change on overtakes while individual tracking follows the bib', () => {
  const sorted = frame(40).horses;
  const packs = RACE_PACKS.map((_, i) => raceGroup(sorted, i));
  assert.deepEqual(packs.map(pack => pack.length), [5, 5, 15, 25, 50]);
  assert.deepEqual(packs.flat(), sorted);
  for (const [i, pack] of packs.entries()) {
    assert.ok(pack.every(h => packForRank(h.rank) === i));
    assert.equal(RACE_PACKS[i].label, pack[0].rank + '–' + pack.at(-1).rank);
  }
  const changed = sorted.slice();
  [changed[4], changed[5]] = [changed[5], changed[4]];
  assert.equal(raceGroup(changed, 0)[4].id, sorted[5].id);
  assert.equal(raceGroup(changed, 1)[0].id, sorted[4].id);
  assert.equal(raceGroup(changed, null, 0)[0].id, 0);
  assert.equal(raceGroup(changed, null).length, 100);
});

test('km averages use completed splits only and never treat a finisher as a stationary runner', () => {
  const a = {speed: 0, finishedAt: 11, progress: 100, splits: [30, 60]};
  const b = {speed: 42, finishedAt: null, progress: 85, splits: [40]};
  const group = raceStats([a, b], 2000);
  assert.equal(group.average, 42);
  assert.equal(group.finished, 1);
  assert.equal(group.spread, 300);
  assert.deepEqual(group.splits, [{km: 1, count: 2, speed: 35}, {km: 2, count: 1, speed: 60}]);
  assert.equal(raceStats([b], 2000, a).splits[1].speed, null);
  assert.equal(raceStats([b], 2000, a).spread, 300);
  assert.equal(raceStats([a], 2000).average, 40);
  assert.equal(raceStats([], 2000).average, null);
});

test('stale or malformed split data cannot draw future km', () => {
  const p = frame(0);
  assert.ok(raceStats(p.horses, p.distance).splits.every(s => s.speed === null));
  for (const splits of [[NaN], [-1], ['42'], [0], Array(19).fill(35)]) {
    p.horses[0].splits = splits;
    assert.equal(validRacePacket(p), false);
  }
});

test('archived frames match the live demo when seeking forwards and backwards', async () => {
  const {encodeReplay} = await import('../../naadam-api/test/replay-fixture.js');
  const {validReplay, replayFrame} = await import('../public/js/race-replay.js');
  const duration = Math.ceil(Math.max(...plan.map(h => h.finish)));
  const saved = encodeReplay({plan, age: 'Азарга', runId: 'shared-test', startedAt: Date.now(), duration});
  assert.ok(validReplay(saved, 'Азарга'));
  assert.equal(validReplay(saved, 'Соёолон'), false);
  for (const second of [0, 90, 125, duration, 50, 1]) {
    const view = replayFrame(saved, second);
    assert.ok(validRacePacket(view));
    assert.deepEqual(view.horses, frame(second).horses);
    assert.equal(view.finishedCount, frame(second).finishedCount);
    assert.ok(view.replay);
  }
  saved.frames[10].order.pop();
  assert.equal(validReplay(saved, 'Азарга'), false);
});
