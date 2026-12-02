import {json} from './responses.js';

export const HORSE_COUNT = 100;
export const horseProfile = row => ({id: row.id, bib: row.bib, name: row.name, en: row.name_en,
  coat: row.coat, color: row.color, trainer: row.trainer, rider: row.rider, origin: row.origin,
  stamina: row.stamina, isDemo: Boolean(row.is_demo)});

export async function horseResponse(request, db) {
  if (request.method !== 'GET') return json({error: 'method not allowed'}, 405, {Allow: 'GET'});
  const {pathname, searchParams: params} = new URL(request.url);
  if (pathname !== '/api/horses') {
    const id = pathname.slice('/api/horses/'.length);
    if (!/^\d+$/.test(id) || Number(id) >= HORSE_COUNT) return json({error: 'not found'}, 404);
    const row = await db.prepare('SELECT * FROM horses WHERE id = ?').bind(Number(id)).first();
    return row ? json(horseProfile(row)) : json({error: 'not found'}, 404);
  }
  const limit = params.get('limit') ?? '100', offset = params.get('offset') ?? '0';
  if (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 100
    || !/^\d+$/.test(offset) || !Number.isSafeInteger(Number(offset))) return json({error: 'Invalid pagination'}, 400);
  const [count, page] = await db.batch([
    db.prepare('SELECT COUNT(*) AS total FROM horses'),
    db.prepare('SELECT * FROM horses ORDER BY bib LIMIT ? OFFSET ?').bind(Number(limit), Number(offset)),
  ]);
  return json({total: count.results[0].total, offset: Number(offset), limit: Number(limit), items: page.results.map(horseProfile)});
}
