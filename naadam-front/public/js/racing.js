export function validRacePacket(packet) {
  return packet?.type === 'race' && packet.schemaVersion === 2 && typeof packet.runId === 'string'
    && ['Азарга', 'Соёолон', 'Их нас'].includes(packet.age) && packet.total === 100 && packet.distance > 0
    && Array.isArray(packet.horses) && packet.horses.length === 100
    && new Set(packet.horses.map(h => h.id)).size === 100
    && new Set(packet.horses.map(h => h.bib)).size === 100
    && packet.horses.every((h, i) => Number.isInteger(h.id) && h.id >= 0 && h.id < 100
      && h.rank === i + 1 && typeof h.name === 'string' && typeof h.rider === 'string'
      && /^#[0-9a-f]{6}$/i.test(h.color) && Number.isFinite(h.progress) && h.progress >= 0 && h.progress <= 100
      && Number.isFinite(h.speed) && h.speed >= 0
      && (h.splits === undefined || (Array.isArray(h.splits) && h.splits.length <= packet.distance / 1000
        && h.splits.every(v => Number.isFinite(v) && v > 0))));
}

export function filterHorses(horses, query, limit = 10) {
  const term = query.trim().toLocaleLowerCase();
  const matches = term ? horses.filter(h => [h.name, h.en, h.rider, h.trainer, h.origin, String(h.bib), '#' + h.bib]
    .some(value => value?.toLocaleLowerCase().includes(term))) : horses;
  return {total: matches.length, items: matches.slice(0, limit)};
}

export const RACE_PACKS = [[1, 5], [6, 10], [11, 25], [26, 50], [51, 100]]
  .map(([first, last]) => ({first, last, label: first + '–' + last}));

export function packForRank(rank) {
  return RACE_PACKS.findIndex(pack => rank >= pack.first && rank <= pack.last);
}

// Packs follow places, not bib numbers. A horse that overtakes joins its new pack immediately.
export function raceGroup(sorted, pack, selected) {
  if (selected != null) return sorted.filter(h => h.id === selected);
  if (pack == null) return sorted;
  const {first, last} = RACE_PACKS[pack];
  return sorted.slice(first - 1, last);
}

export function raceStats(horses, distance, leader = horses[0]) {
  const active = horses.filter(h => h.finishedAt == null);
  const splits = Array.from({length: Math.floor(distance / 1000)}, (_, i) => {
    const speeds = horses.map(h => h.splits?.[i]).filter(Number.isFinite);
    return {km: i + 1, count: speeds.length, speed: speeds.length ? mean(speeds) : null};
  });
  // Once the group finishes, use distance / total time for each horse.
  const speeds = active.length ? active.map(h => h.speed) : horses.filter(h => h.splits?.length)
    .map(h => h.splits.length / h.splits.reduce((sum, v) => sum + 1 / v, 0));
  const peaks = horses.length === 1 ? horses[0].splits ?? [] : speeds;
  return {
    average: speeds.length ? mean(speeds) : null,
    fastest: peaks.length ? Math.max(...peaks) : null,
    spread: horses.length ? ((horses.length === 1 ? leader : horses[0]).progress - horses.at(-1).progress) * distance / 100 : null,
    finished: horses.length - active.length,
    splits,
  };
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
