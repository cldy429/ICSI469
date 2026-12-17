import {RACE_AGES} from './racing-demo.js';
import {json} from './responses.js';

const divisions = {'Азарга': 'azarga', 'Соёолон': 'soyoolon', 'Их нас': 'ikh-nas'};
const prefix = age => 'racing/v1/' + divisions[age] + '/';
const validId = /^\d{13}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export async function replayResponse(request, bucket) {
  if (request.method !== 'GET') return json({error: 'Use GET'}, 405, {Allow: 'GET'});
  const url = new URL(request.url);
  const age = url.searchParams.get('age') ?? RACE_AGES[0];
  if (!RACE_AGES.includes(age)) return json({error: 'Invalid race age'}, 400);
  const base = prefix(age);
  const id = url.pathname.slice('/api/racing/replays'.length);
  if (id && !validId.test(id.slice(1))) return json({error: 'Unknown replay'}, 404);
  if (!bucket) return json({error: 'Replay storage unavailable'}, 503);
  try {
    if (id) {
      const object = await bucket.get(base + id.slice(1) + '.json');
      if (!object) return json({error: 'Replay not found'}, 404);
      return new Response(object.body, {headers: {'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=3600'}});
    }
    const result = await bucket.list({prefix: base, limit: 20, include: ['customMetadata']});
    const items = result.objects.map(({key, customMetadata}) => ({
      id: key.slice(base.length, -5), startedAt: customMetadata?.startedAt,
      duration: Number(customMetadata?.duration), runId: customMetadata?.runId,
    })).filter(item => validId.test(item.id) && Number.isFinite(Date.parse(item.startedAt)) && item.duration > 0);
    return json({age, items});
  } catch (error) {
    console.error('Race replay read failed', error);
    return json({error: 'Replay storage unavailable'}, 503);
  }
}
