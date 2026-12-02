// Deterministic camera-feed stand-in. The backend owns the tournament clock and outcomes.
export const TOURNAMENT_SIZE = 512;
export const ROUND_COUNT = 9;
export const MAX_BOUTS = 16;
export const RESULT_SECONDS = 2;
export const ROUND_BREAK_SECONDS = 4;

function randomGenerator(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let mixed = Math.imul(value ^ value >>> 15, 1 | value);
    mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed);
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(values, random) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i--) {
    const other = Math.floor(random() * (i + 1));
    [copy[i], copy[other]] = [copy[other], copy[i]];
  }
  return copy;
}

export function createTournament(seed, ids = Array.from({length: TOURNAMENT_SIZE}, (_, id) => id)) {
  if (ids.length !== TOURNAMENT_SIZE || new Set(ids).size !== TOURNAMENT_SIZE
    || ids.some(id => !Number.isInteger(id) || id < 0 || id >= TOURNAMENT_SIZE)) {
    throw new Error('A tournament requires the 512 unique registered wrestler IDs');
  }
  const random = randomGenerator(seed);
  const rounds = [], bouts = [];
  let entrants = shuffle(ids, random), startsAt = 0;
  for (let number = 1; number <= ROUND_COUNT; number++) {
    const available = Array(MAX_BOUTS).fill(startsAt), roundBouts = [];
    for (let index = 0; index < entrants.length / 2; index++) {
      const slot = available.indexOf(Math.min(...available));
      const pair = entrants.slice(index * 2, index * 2 + 2);
      const start = available[slot], end = start + 6 + Math.floor(random() * 9);
      const winner = pair[random() < .5 ? 0 : 1];
      const bout = {
        id: `r${number}-b${index + 1}`, round: number, slot, pair,
        winner, loser: pair.find(id => id !== winner), start, end, clearAt: end + RESULT_SECONDS,
        motion: random() * Math.PI * 2, heading: (random() - .5) * .8,
      };
      available[slot] = bout.clearAt + Math.floor(random() * 2);
      roundBouts.push(bout);
      bouts.push(bout);
    }
    const end = Math.max(...roundBouts.map(bout => bout.end));
    const clearAt = end + RESULT_SECONDS;
    rounds.push({number, entrants, bouts: roundBouts, start: startsAt, end, clearAt});
    // The complete round is a barrier: no winner enters the next round early.
    startsAt = clearAt + ROUND_BREAK_SECONDS;
    entrants = shuffle(roundBouts.map(bout => bout.winner), random);
  }
  return {seed, rounds, bouts, duration: rounds.at(-1).clearAt, champion: entrants[0]};
}

function positionPacket(bout, second) {
  const elapsed = second - bout.start, duration = bout.end - bout.start;
  const finished = second >= bout.end;
  const column = bout.slot % 4, row = Math.floor(bout.slot / 4);
  // The shorter outside rows stay inside the oval grass boundary.
  const columns = row === 0 || row === 3 ? [22, 41, 59, 78] : [12, 37, 63, 88];
  const cx = columns[column] + .65 * Math.sin(elapsed * .34 + bout.motion);
  const cy = [14, 38, 62, 86][row] + .85 * Math.cos(elapsed * .3 + bout.motion);
  const angle = bout.heading + .08 * Math.sin(elapsed * .4 + bout.motion);
  const gap = 6 + .5 * Math.cos(elapsed * .6 + bout.motion);
  const progress = elapsed / duration;
  const phase = finished ? 'finished' : progress < .18 ? 'approach'
    : Math.sin(elapsed * .7 + bout.motion) > -.45 ? 'grapple' : 'separate';
  return {
    id: bout.id, round: bout.round, slot: bout.slot, phase,
    startedAt: bout.start, endedAt: finished ? bout.end : null,
    winner: finished ? bout.winner : null, loser: finished ? bout.loser : null,
    wrestlers: bout.pair.map((id, side) => {
      const direction = side === 0 ? -1 : 1;
      return {
        id, state: finished ? id === bout.winner ? 'winner' : 'fallen' : 'wrestling',
        x: Math.round((cx + direction * Math.cos(angle) * gap / 2) * 10) / 10,
        y: Math.round((cy + direction * Math.sin(angle) * gap) * 10) / 10,
      };
    }),
  };
}
const resultPacket = bout => ({id: bout.id, round: bout.round, winner: bout.winner, loser: bout.loser, endedAt: bout.end});

export function tournamentPacket(plan, elapsedSecond, since = elapsedSecond) {
  const second = Math.max(0, Math.min(plan.duration, Math.floor(elapsedSecond)));
  const round = [...plan.rounds].reverse().find(round => round.start <= second) ?? plan.rounds[0];
  const results = plan.bouts.filter(bout => bout.end <= second).sort((a, b) => a.end - b.end || a.id.localeCompare(b.id));
  const finished = second >= plan.duration;
  const bouts = finished ? [] : round.bouts.filter(bout => bout.start <= second && second < bout.clearAt)
    .map(bout => positionPacket(bout, second)).sort((a, b) => a.slot - b.slot);
  const recent = results.at(-1), sinceWin = recent ? second - recent.end : Infinity;
  const winLevels = [5, 5, 4, 3, 2];
  const crowd = sinceWin < winLevels.length
    ? {level: winLevels[sinceWin], event: 'win', winner: recent.winner}
    : bouts.some(bout => bout.phase === 'grapple') && second % 7 < 2
      ? {level: 3, event: 'move'} : {level: 1, event: null};
  return {
    type: 'wrestling', schemaVersion: 2, source: 'simulation', demo: true,
    second, duration: plan.duration, round: round.number, roundCount: ROUND_COUNT,
    status: finished ? 'finished' : second >= round.end ? 'round-break' : 'running',
    totalWrestlers: TOURNAMENT_SIZE, maxBouts: MAX_BOUTS, totalBouts: TOURNAMENT_SIZE - 1,
    completedBouts: results.length, remainingWrestlers: TOURNAMENT_SIZE - results.length,
    activeBouts: bouts.filter(bout => bout.phase !== 'finished').length,
    roundCompleted: round.bouts.filter(bout => bout.end <= second).length,
    roundTotal: round.bouts.length,
    waitingBouts: round.bouts.filter(bout => bout.start > second).length,
    nextRoundAt: round.number < ROUND_COUNT ? plan.rounds[round.number].start : null,
    champion: finished ? plan.champion : null,
    rounds: plan.rounds.map(item => ({number: item.number, entrants: item.entrants.length,
      total: item.bouts.length, completed: item.bouts.filter(bout => bout.end <= second).length,
      status: second < item.start ? 'pending' : second >= item.clearAt ? 'finished' : 'current'})),
    bouts, crowd, recentResults: results.slice(-16).reverse().map(resultPacket),
    events: results.filter(bout => bout.end > since).map(resultPacket),
  };
}
