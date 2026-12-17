import {RACE_AGES, RACE_DISTANCE, RACE_SPEED, racingPacket} from './racing-demo.js';
import {json} from './responses.js';

const divisions = {'Азарга': 'azarga', 'Соёолон': 'soyoolon', 'Их нас': 'ikh-nas'};
const prefix = age => 'racing/v1/' + divisions[age] + '/';
const validId = /^\d{13}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

// Re-sample the same immutable demo plan at whole seconds. This fills even the
// start of a race first opened midway through, independently of SSE disconnects.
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

export async function storeReplay(bucket, job) {
  const replay = encodeReplay(job);
  // R2 lists in key order. Invert the start time so recent races come first.
  const id = String(9999999999999 - job.startedAt).padStart(13, '0') + '-' + job.runId.split(':')[0];
  await bucket.put(prefix(job.age) + id + '.json', JSON.stringify(replay), {
    httpMetadata: {contentType: 'application/json'},
    customMetadata: {startedAt: replay.startedAt, duration: String(replay.duration), runId: replay.runId},
    onlyIf: new Headers({'If-None-Match': '*'}),
  });
}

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
