export function validRacePacket(packet) {
  return packet?.type === 'race' && packet.schemaVersion === 2 && typeof packet.runId === 'string'
    && ['Азарга', 'Соёолон', 'Их нас'].includes(packet.age) && packet.total === 100 && packet.distance > 0
    && Array.isArray(packet.horses) && packet.horses.length === 100
    && new Set(packet.horses.map(h => h.id)).size === 100
    && new Set(packet.horses.map(h => h.bib)).size === 100
    && packet.horses.every((h, i) => Number.isInteger(h.id) && h.id >= 0 && h.id < 100
      && h.rank === i + 1 && typeof h.name === 'string' && typeof h.rider === 'string'
      && /^#[0-9a-f]{6}$/i.test(h.color) && Number.isFinite(h.progress) && h.progress >= 0 && h.progress <= 100
      && Number.isFinite(h.speed) && h.speed >= 0);
}

export function filterHorses(horses, query, limit = 10) {
  const term = query.trim().toLocaleLowerCase();
  const matches = term ? horses.filter(h => [h.name, h.en, h.rider, h.trainer, h.origin, String(h.bib), '#' + h.bib]
    .some(value => value?.toLocaleLowerCase().includes(term))) : horses;
  return {total: matches.length, items: matches.slice(0, limit)};
}
