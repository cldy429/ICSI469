// The same fictional roster can demonstrate each age class; these are separate demo races.
export const RACE_AGES = ['Азарга', 'Соёолон', 'Их нас'];
export const RACE_DISTANCE = 18000;
export const RACE_CYCLE_SECONDS = 200;
export const RACE_SPEED = 12;

export function createRace(roster, seed) {
  if (roster.length !== 100 || new Set(roster.map(h => h.id)).size !== 100) throw new Error('A race requires 100 registered horses');
  let value = seed >>> 0;
  const random = () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
  return roster.map(horse => {
    const entry = {horse, finish: 100 + (100 - horse.stamina) * .9 + random() * 35, phase: random() * Math.PI * 2};
    return {...entry, splits: kilometreSpeeds(entry)};
  });
}

function fraction(entry, second) {
  const f = Math.max(0, Math.min(1, second / entry.finish));
  return f + .012 * Math.sin(Math.PI * f) * Math.sin(entry.phase + 3 * Math.PI * f);
}

// Invert the monotone course once per race. A client joining mid-race sees the
// same completed 1 km splits as a viewer who watched from the start.
function kilometreSpeeds(entry) {
  const kilometres = RACE_DISTANCE / 1000;
  let previous = 0;
  return Array.from({length: kilometres}, (_, i) => {
    let lo = previous, hi = entry.finish;
    if (i + 1 < kilometres) {
      for (let step = 0; step < 24; step++) {
        const mid = (lo + hi) / 2;
        if (fraction(entry, mid) * kilometres < i + 1) lo = mid;
        else hi = mid;
      }
    }
    const speed = 3600 / ((hi - previous) * RACE_SPEED);
    previous = hi;
    return Math.round(speed * 100) / 100;
  });
}

export function racingPacket(plan, elapsed, metadata) {
  const second = Math.max(0, elapsed), finished = plan.every(entry => entry.finish <= second);
  const horses = plan.map(entry => {
    const done = second >= entry.finish, progress = fraction(entry, second) * 100;
    const speed = done ? 0 : (fraction(entry, second + .1) - fraction(entry, second)) * RACE_DISTANCE * 36 / RACE_SPEED;
    const completed = Math.floor(progress / 100 * (RACE_DISTANCE / 1000));
    return {...entry.horse, progress: Math.round(progress * 1000) / 1000, splits: entry.splits.slice(0, completed),
      speed: Math.round(speed * 10) / 10, finishedAt: done ? Math.round(entry.finish * 1000) / 1000 : null};
  }).sort((a, b) => a.finishedAt !== null ? b.finishedAt !== null ? a.finishedAt - b.finishedAt || a.bib - b.bib : -1
    : b.finishedAt !== null ? 1 : b.progress - a.progress || a.bib - b.bib);
  horses.forEach((horse, i) => { horse.rank = i + 1; });
  return {type: 'race', schemaVersion: 2, demo: true, simulation: true, ...metadata,
    second: Math.floor(second), total: horses.length, distance: RACE_DISTANCE, simulationSpeed: RACE_SPEED,
    status: finished ? 'finished' : 'racing', finishedCount: horses.filter(horse => horse.finishedAt !== null).length,
    restartsIn: finished ? Math.ceil(RACE_CYCLE_SECONDS - second) : null, horses};
}
