import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validTournamentPacket} from '../public/js/wrestling.js';
import {createTournament, tournamentPacket} from '../../naadam-api/src/wrestling-demo.js';

const plan = createTournament(42);
const frame = second => ({...tournamentPacket(plan, second), runId: 'test-run', sequence: second, speed: 1});

test('frontend accepts the full nine-round backend stream, including empty breaks and the champion', () => {
  for (let second = 0; second <= plan.duration; second++) {
    assert.equal(validTournamentPacket(frame(second)), true, 'Frame at second ' + second);
  }
});

test('invalid detections cannot duplicate wrestlers or occupy more than 16 field slots', () => {
  const tooMany = frame(0);
  tooMany.bouts.push({...tooMany.bouts[0], slot: 16});
  assert.equal(validTournamentPacket(tooMany), false);
  const duplicate = frame(0);
  duplicate.bouts[1].wrestlers[0].id = duplicate.bouts[0].wrestlers[0].id;
  assert.equal(validTournamentPacket(duplicate), false);
  const invalidId = frame(0);
  invalidId.bouts[0].wrestlers[0].id = 512;
  assert.equal(validTournamentPacket(invalidId), false);
  const malformed = frame(0);
  malformed.bouts[0].wrestlers = {};
  assert.equal(validTournamentPacket(malformed), false);
});

test('a future round or premature championship cannot be displayed', () => {
  const future = frame(0);
  future.bouts[0].round = 2;
  assert.equal(validTournamentPacket(future), false);
  const champion = frame(0);
  champion.status = 'finished'; champion.champion = 1;
  assert.equal(validTournamentPacket(champion), false);
});
