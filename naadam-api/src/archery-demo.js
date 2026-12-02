export const ARCHERY_ROUNDS = 4;
export const ARROWS_PER_ROUND = 4;
export const SHOT_SECONDS = 1.6;
const ROUND_BREAK = 4;

export function createArchery(roster, seed) {
  if (roster.length !== 25 || new Set(roster.map(a => a.id)).size !== 25
    || new Set(roster.map(a => a.gender)).size !== 1) throw new Error('A division requires 25 unique archers of one gender');
  let value = seed >>> 0;
  const random = () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
  const shots = [], rounds = [];
  for (let round = 0; round < ARCHERY_ROUNDS; round++) {
    const start = round * (roster.length * ARROWS_PER_ROUND * SHOT_SECONDS + ROUND_BREAK);
    const wind = Math.round((random() * 6 - 3) * 10) / 10;
    for (const archer of roster) for (let arrow = 0; arrow < ARROWS_PER_ROUND; arrow++) {
      const hit = random() < Math.max(.2, archer.skill - Math.abs(wind) * .025);
      const x = hit ? (random() - .5) * 1.85 : (random() < .5 ? -1 : 1) * (1.03 + random() * .22);
      const y = hit ? 0 : (random() < .5 ? -1 : 1) * (.25 + random() * .65);
      const index = shots.length;
      shots.push({seq: index + 1, archer: archer.id, round, arrow, wind, hit,
        x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000,
        sur: hit ? Math.max(0, Math.min(29, Math.round((x + 1) / 2 * 29))) : null,
        at: Math.round((start + ((index % 100) + 1) * SHOT_SECONDS) * 1000) / 1000});
    }
    rounds.push({number: round, start, end: shots.at(-1).at, wind});
  }
  return {roster, shots, rounds, duration: shots.at(-1).at + 3};
}

export function archeryPacket(plan, elapsed, since = 0) {
  const second = Math.max(0, Math.min(plan.duration, elapsed));
  const shots = plan.shots.filter(shot => shot.at <= second), done = second >= plan.duration;
  const round = [...plan.rounds].reverse().find(item => item.start <= second) ?? plan.rounds[0];
  const inBreak = second >= round.end && !done;
  const next = plan.shots[shots.length], lastShot = shots.at(-1);
  const archers = plan.roster.map(profile => {
    const mine = shots.filter(shot => shot.archer === profile.id);
    return {...profile, hits: mine.filter(shot => shot.hit).length, arrows: mine.length,
      roundScores: Array.from({length: 4}, (_, r) => mine.filter(shot => shot.round === r && shot.hit).length)};
  });
  const ranking = [...archers].sort((a, b) => b.hits - a.hits || (b.hits / (b.arrows || 1)) - (a.hits / (a.arrows || 1)) || a.bib - b.bib);
  const current = done || inBreak ? null : archers.find(archer => archer.id === next?.archer) ?? null;
  const volley = lastShot ? shots.filter(shot => shot.archer === lastShot.archer && shot.round === lastShot.round) : [];
  return {type: 'archery', schemaVersion: 1, demo: true, gender: plan.roster[0].gender,
    distance: plan.roster[0].gender === 'male' ? 75 : 65, second: Math.floor(second), duration: plan.duration,
    round: round.number, rounds: ARCHERY_ROUNDS, arrowsPerRound: ARROWS_PER_ROUND, registryTotal: 50, totalArchers: 25,
    completedShots: shots.length, totalShots: plan.shots.length, wind: round.wind,
    done, status: done ? 'finished' : inBreak ? 'round-break' : 'running', archers, ranking, current,
    winner: done ? ranking[0] : null, shots: shots.slice(-20), volley,
    currentArrows: current ? shots.filter(shot => shot.archer === current.id && shot.round === round.number) : [],
    events: shots.filter(shot => shot.seq > since), nextRoundAt: inBreak ? plan.rounds[round.number + 1]?.start ?? null : null};
}
