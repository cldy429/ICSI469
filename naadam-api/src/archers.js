import {json} from './responses.js';

export const archerProfile = row => ({id: row.id, i: row.id, bib: row.bib, name: row.name, en: row.name_en,
  gender: row.gender, aimag: row.aimag, aimagEn: row.aimag_en, rank: row.rank, rankEn: row.rank_en,
  club: row.club, born: row.born, experience: row.experience, skill: row.skill, isDemo: Boolean(row.is_demo)});

export async function archerResponse(request, db) {
  if (request.method !== 'GET') return json({error: 'method not allowed'}, 405, {Allow: 'GET'});
  const {pathname, searchParams: params} = new URL(request.url);
  if (pathname !== '/api/archers') {
    const id = pathname.slice('/api/archers/'.length);
    if (!/^\d+$/.test(id) || Number(id) >= 50) return json({error: 'not found'}, 404);
    const row = await db.prepare('SELECT * FROM archers WHERE id = ?').bind(Number(id)).first();
    return row ? json(archerProfile(row)) : json({error: 'not found'}, 404);
  }
  const gender = params.get('gender'), limit = params.get('limit') ?? '50', offset = params.get('offset') ?? '0';
  if (gender !== null && !['male', 'female'].includes(gender)) return json({error: 'Invalid gender'}, 400);
  if (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 50 || !/^\d+$/.test(offset)
    || !Number.isSafeInteger(Number(offset))) return json({error: 'Invalid pagination'}, 400);
  const where = gender ? ' WHERE gender = ?' : '', bindings = gender ? [gender] : [];
  const [count, page] = await db.batch([
    db.prepare('SELECT COUNT(*) AS total FROM archers' + where).bind(...bindings),
    db.prepare('SELECT * FROM archers' + where + ' ORDER BY bib LIMIT ? OFFSET ?').bind(...bindings, Number(limit), Number(offset)),
  ]);
  return json({total: count.results[0].total, registryTotal: 50, limit: Number(limit), offset: Number(offset), items: page.results.map(archerProfile)});
}
