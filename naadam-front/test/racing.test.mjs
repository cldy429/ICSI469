import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validRacePacket, filterHorses} from '../public/js/racing.js';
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
