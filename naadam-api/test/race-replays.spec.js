import {describe, it, expect} from 'vitest';
import {env, SELF, runInDurableObject, runDurableObjectAlarm} from 'cloudflare:test';
import {RACE_CYCLE_SECONDS} from '../src/racing-demo.js';
import {encodeReplay} from './replay-fixture.js';

const request = (path, method = 'GET') => SELF.fetch('https://example.com/api/racing/' + path, {method});
const age = 'Их нас';
const query = '?age=' + encodeURIComponent(age);

describe('Private R2 horse replays', () => {
  it('keeps state requests, live viewers, finishes and new races free of archive jobs', async () => {
    const arena = env.RACING.getByName('race-' + age);
    expect((await request('state' + query)).status).toBe(200);
    const stream = await request('events' + query);
    const reader = stream.body.getReader();
    try { expect((await reader.read()).done).toBe(false); }
    finally { await reader.cancel(); }
    expect(await runDurableObjectAlarm(arena)).toBe(false);
    await runInDurableObject(arena, async (room, {storage}) => {
      const original = room.run;
      try {
        room.run = {...original, startedAt: Date.now() - (RACE_CYCLE_SECONDS - 1) * 1000};
        const finished = room.snapshot(age);
        expect(finished.finishedCount).toBe(100);
        room.run.startedAt -= 2000;
        expect(room.snapshot(age).runId).not.toBe(finished.runId);
      } finally {
        room.run = original;
      }
      expect(await storage.getAlarm()).toBeNull();
      expect(await storage.get('scheduledCycle')).toBeUndefined();
      expect((await storage.list({prefix: 'replay:'})).size).toBe(0);
    });
    expect((await env.RACE_REPLAYS.list()).objects).toHaveLength(0);
  });

  it('discards earlier pending jobs while keeping saved replays and the live clock', async () => {
    const arena = env.RACING.getByName('race-' + age);
    const live = await (await request('state' + query)).json();
    const {plan, clock} = await runInDurableObject(arena, async (room, {storage}) =>
      ({plan: room.plan, clock: await storage.get('race')}));
    const duration = Math.ceil(Math.max(...plan.map(h => h.finish)));
    const startedAt = Date.now() - 2 * RACE_CYCLE_SECONDS * 1000;
    const job = {age, plan, duration, runId: live.runId, startedAt};
    const saved = encodeReplay(job);
    const id = (9999999999999 - startedAt) + '-' + crypto.randomUUID();
    const key = 'racing/v1/ikh-nas/' + id + '.json';
    await env.RACE_REPLAYS.put(key, JSON.stringify(saved), {
      customMetadata: {startedAt: saved.startedAt, duration: String(duration), runId: saved.runId},
    });
    await runInDurableObject(arena, async (_, {storage}) => {
      await storage.put('scheduledCycle', 1);
      for (const time of [startedAt, Date.now()]) {
        await storage.put('replay:' + time, {...job, startedAt: time});
      }
      await storage.setAlarm(Date.now() + 60000);
    });
    expect(await runDurableObjectAlarm(arena)).toBe(true);
    expect(await runDurableObjectAlarm(arena)).toBe(false);
    await runInDurableObject(arena, async (_, {storage}) => {
      expect(await storage.get('scheduledCycle')).toBeUndefined();
      expect((await storage.list({prefix: 'replay:'})).size).toBe(0);
      expect(await storage.get('race')).toEqual(clock);
    });
    expect((await env.RACE_REPLAYS.list()).objects.map(o => o.key)).toEqual([key]);
    const {items} = await (await request('replays' + query)).json();
    expect(items).toEqual([{id, runId: saved.runId, startedAt: saved.startedAt, duration}]);
    expect((await request('replays/' + id)).status).toBe(404);
    expect(await (await request('replays/' + id + query)).json()).toEqual(saved);
  });

  it('rejects invalid divisions, arbitrary keys and client writes', async () => {
    expect((await request('replays?age=invalid')).status).toBe(400);
    expect((await request('replays/images/photo.jpg')).status).toBe(404);
    expect((await request('replays', 'POST')).status).toBe(405);
    expect((await request('replays/one', 'DELETE')).status).toBe(405);
  });
});
