import {RACE_DISTANCE, RACE_SPEED, racingPacket} from '../src/racing-demo.js';

// Recreate the v1 files already stored in R2 for playback tests.
export function encodeReplay({plan, age, runId, startedAt, duration}) {
  const frames = [];
  let roster;
  for (let second = 0; second <= duration; second++) {
    const {horses, finishedCount} = racingPacket(plan, second, {});
    frames.push({finishedCount, order: horses.map(h => [h.id, h.progress, h.speed, h.splits.length])});
    if (second === duration) {
      if (finishedCount !== horses.length) throw new Error('Incomplete race');
      roster = horses.map(({rank, speed, progress, ...profile}) => profile).sort((a, b) => a.id - b.id);
    }
  }
  return {version: 1, age, runId, startedAt: new Date(startedAt).toISOString(), duration,
    distance: RACE_DISTANCE, simulationSpeed: RACE_SPEED, roster, frames};
}
