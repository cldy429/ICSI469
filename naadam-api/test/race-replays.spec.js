import {describe, it, expect} from 'vitest';
import {env, SELF, runInDurableObject, runDurableObjectAlarm} from 'cloudflare:test';
import {storeReplay} from '../src/race-replays.js';

const request = (path, method = 'GET') => SELF.fetch('https://example.com/api/racing/' + path, {method});
const age = 'Их нас';
const query = '?age=' + encodeURIComponent(age);

describe('Private R2 horse replays', () => {
  it('queues one archive per race, waits for the finish, then serves only that division', async () => {
    const arena = env.RACING.getByName('race-' + age);
    const live = await (await request('state' + query)).json();
    await request('state' + query);
    const pending = await runInDurableObject(arena, async (_, state) =>
      Array.from((await state.storage.list({prefix:'replay:'})).entries()));
    expect(pending).toHaveLength(1);
    const [[key, job]] = pending;
    expect(job.runId).toBe(live.runId);
    await runDurableObjectAlarm(arena);
    expect((await (await request('replays' + query)).json()).items).toEqual([]);
    // Simulate the completion time without sleeping or starting a second live cycle.
    job.startedAt = Date.now() - (job.duration + 1) * 1000;
    await runInDurableObject(arena, async (_, state) => state.storage.put(key, job));
    expect(await runDurableObjectAlarm(arena)).toBe(true);
    await storeReplay(env.RACE_REPLAYS, job);
    const {items} = await (await request('replays' + query)).json();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({runId: live.runId, duration: job.duration});
    const path = 'replays/' + items[0].id;
    expect((await request(path)).status).toBe(404);
    const replay = await (await request(path + query)).json();
    expect(replay.frames[0].finishedCount).toBe(0);
    expect(replay.frames.at(-1).finishedCount).toBe(100);
    expect(replay.frames).toHaveLength(job.duration + 1);
    expect(replay.roster).toHaveLength(100);
    expect(await runDurableObjectAlarm(arena)).toBe(false);
    await storeReplay(env.RACE_REPLAYS, {...job, startedAt:job.startedAt - 200000});
    const list = await (await request('replays' + query)).json();
    expect(list.items).toHaveLength(2);
    expect(list.items[0].id).toBe(items[0].id);
  });

  it('rejects invalid divisions, arbitrary keys and client writes', async () => {
    expect((await request('replays?age=invalid')).status).toBe(400);
    expect((await request('replays/images/photo.jpg')).status).toBe(404);
    expect((await request('replays', 'POST')).status).toBe(405);
    expect((await request('replays/one', 'DELETE')).status).toBe(405);
  });
});
