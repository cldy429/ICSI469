import {describe, it, expect, beforeAll} from 'vitest';
import {env, SELF} from 'cloudflare:test';
import {archerProfile} from '../src/archers.js';
import {createArchery, archeryPacket} from '../src/archery-demo.js';

let roster;
beforeAll(async () => { const {results} = await env.DB.prepare('SELECT * FROM archers ORDER BY id').all(); roster = results.map(archerProfile); });
const get = path => SELF.fetch('https://example.com' + path);
async function readPacket(reader) {
  let data = ''; const decoder = new TextDecoder();
  while (!data.includes('\n\n')) { const {value, done} = await reader.read(); if (done) throw new Error('SSE ended early'); data += decoder.decode(value, {stream: true}); }
  return JSON.parse(data.slice(6, data.indexOf('\n\n')));
}

describe('50-archer database and automatic demo', () => {
  it('stores 25 women and 25 men in D1 with complete searchable profiles', async () => {
    expect(roster).toHaveLength(50);
    expect(roster.filter(a => a.gender === 'male')).toHaveLength(25);
    expect(roster.filter(a => a.gender === 'female')).toHaveLength(25);
    expect(roster.every(a => a.bib === a.id + 1 && a.isDemo && a.rank && a.aimag && a.club && a.experience > 0)).toBe(true);
    expect((await (await get('/api/archers')).json()).total).toBe(50);
    expect((await (await get('/api/archers?gender=female')).json()).items.map(a => a.id)).toEqual(roster.slice(25).map(a => a.id));
    expect(await (await get('/api/archers/49')).json()).toMatchObject({id: 49, bib: 50, gender: 'female'});
    expect((await get('/api/archers/50')).status).toBe(404);
    expect((await get('/api/archers?gender=unknown')).status).toBe(400);
    expect((await get('/api/archers?limit=51')).status).toBe(400);
    expect((await SELF.fetch('https://example.com/api/archers', {method: 'POST'})).status).toBe(405);
  });

  it('gives each of 25 archers exactly 16 arrows in four strict rounds, without leaking future results', () => {
    for (const gender of ['male', 'female']) {
      const participants = roster.filter(a => a.gender === gender), plan = createArchery(participants, 42);
      expect(plan.shots).toHaveLength(400);
      expect(plan.shots.some(shot => shot.hit)).toBe(true); expect(plan.shots.some(shot => !shot.hit)).toBe(true);
      participants.forEach(archer => {
        const mine = plan.shots.filter(shot => shot.archer === archer.id);
        expect(mine).toHaveLength(16);
        for (let round = 0; round < 4; round++) expect(mine.filter(shot => shot.round === round)).toHaveLength(4);
      });
      const previous = new Map(); let count = 0;
      for (let second = 0; second <= plan.duration; second++) {
        const frame = archeryPacket(plan, second, count);
        expect(frame.completedShots).toBeGreaterThanOrEqual(count);
        expect(frame.archers.reduce((sum, a) => sum + a.arrows, 0)).toBe(frame.completedShots);
        expect(frame.shots.every(shot => shot.at <= second && shot.round <= frame.round)).toBe(true);
        expect(frame.shots.length).toBeLessThanOrEqual(20); expect(frame.volley.length).toBeLessThanOrEqual(4);
        expect(frame.events.every(shot => shot.seq > count && shot.seq <= frame.completedShots)).toBe(true);
        for (const archer of frame.archers) {
          expect(archer.hits).toBeGreaterThanOrEqual(previous.get(archer.id) ?? 0);
          expect(archer.hits).toBeLessThanOrEqual(archer.arrows);
          expect(archer.roundScores.reduce((sum, n) => sum + n, 0)).toBe(archer.hits);
          previous.set(archer.id, archer.hits);
        }
        count = frame.completedShots;
      }
      const final = archeryPacket(plan, plan.duration);
      expect(final).toMatchObject({done: true, completedShots: 400, totalArchers: 25});
      expect(final.archers.every(a => a.arrows === 16)).toBe(true);
      expect(final.winner.id).toBe(final.ranking[0].id);
      expect(createArchery(participants, 42)).toEqual(plan);
    }
  });

  it('shares one SSE clock between viewers and separates divisions and speeds', async () => {
    const responses = await Promise.all([get('/api/archery/events'), get('/api/archery/events')]);
    const readers = responses.map(response => response.body.getReader());
    try {
      const [a, b] = await Promise.all(readers.map(readPacket));
      expect(a.runId).toBe(b.runId); expect(a.startedAt).toBe(b.startedAt);
      expect(a.archers).toHaveLength(25); expect(a.distance).toBe(75); expect(a.speed).toBe(5);
      const female = await (await get('/api/archery/state?gender=female&speed=10')).json();
      expect(female.archers.every(person => person.gender === 'female')).toBe(true);
      expect(female.distance).toBe(65); expect(female.runId).not.toBe(a.runId);
      expect((await get('/api/archery/events?speed=3')).status).toBe(400);
      expect((await get('/api/archery/state?gender=unknown')).status).toBe(400);
      expect((await get('/api/archery/reset')).status).toBe(405);
      expect((await SELF.fetch('https://example.com/api/archery/reset', {method: 'POST'})).status).toBe(409);
    } finally { await Promise.all(readers.map(reader => reader.cancel())); }
  });
});
