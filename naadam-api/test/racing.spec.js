import {describe, it, expect, beforeAll} from 'vitest';
import {env, SELF} from 'cloudflare:test';
import {horseProfile} from '../src/horses.js';
import {createRace, racingPacket, RACE_CYCLE_SECONDS, RACE_SPEED} from '../src/racing-demo.js';

let roster;
beforeAll(async () => { const {results} = await env.DB.prepare('SELECT * FROM horses ORDER BY id').all(); roster = results.map(horseProfile); });
const get = path => SELF.fetch('https://example.com' + path);
async function packet(reader) {
  let text = ''; const decoder = new TextDecoder();
  while (!text.includes('\n\n')) { const {value, done} = await reader.read(); if (done) throw new Error('Stream ended early'); text += decoder.decode(value, {stream: true}); }
  return JSON.parse(text.slice(6, text.indexOf('\n\n')));
}

describe('100-horse registry and shared race', () => {
  it('stores 100 complete fictional profiles in D1 and paginates without duplicating IDs', async () => {
    expect(roster).toHaveLength(100);
    expect(new Set(roster.map(h => h.name)).size).toBe(100);
    expect(roster.every(h => h.bib === h.id + 1 && h.rider && h.trainer && h.origin && h.isDemo)).toBe(true);
    const first = await (await get('/api/horses?limit=60')).json();
    const second = await (await get('/api/horses?limit=60&offset=60')).json();
    expect(first.total).toBe(100);
    expect(new Set([...first.items, ...second.items].map(h => h.id)).size).toBe(100);
    expect(await (await get('/api/horses/99')).json()).toMatchObject({id: 99, bib: 100, isDemo: true});
    expect((await get('/api/horses/100')).status).toBe(404);
    expect((await get('/api/horses?limit=101')).status).toBe(400);
    expect((await SELF.fetch('https://example.com/api/horses', {method: 'POST'})).status).toBe(405);
  });

  it('keeps all 100 horses moving forward and preserves finish order as later horses arrive', () => {
    for (const seed of [1, 42, 125]) {
      const plan = createRace(roster, seed), previous = new Map();
      let observedPartialFinish = false, podium;
      for (let second = 0; second < RACE_CYCLE_SECONDS; second++) {
        const frame = racingPacket(plan, second, {age: 'Азарга', runId: 'test'});
        expect(frame.horses).toHaveLength(100);
        expect(new Set(frame.horses.map(h => h.id)).size).toBe(100);
        for (const horse of frame.horses) {
          expect(horse.progress).toBeGreaterThanOrEqual(previous.get(horse.id) ?? 0);
          expect(horse.progress).toBeLessThanOrEqual(100);
          expect(horse.speed).toBeGreaterThanOrEqual(0);
          if (horse.finishedAt !== null) expect(horse.speed).toBe(0);
          previous.set(horse.id, horse.progress);
        }
        if (frame.finishedCount > 0 && frame.finishedCount < 100) observedPartialFinish = true;
        if (frame.finishedCount >= 3) {
          const top = frame.horses.slice(0, 3).map(h => h.id);
          if (podium) expect(top).toEqual(podium); else podium = top;
        }
        if (second === RACE_CYCLE_SECONDS - 1) expect(frame).toMatchObject({status: 'finished', finishedCount: 100});
      }
      expect(observedPartialFinish).toBe(true);
      expect(createRace(roster, seed)).toEqual(plan);
    }
  });

  it('shares authoritative positions between viewers and separates age-class demo rooms', async () => {
    const first = await get('/api/racing/events'), second = await get('/api/racing/events');
    const readers = [first.body.getReader(), second.body.getReader()];
    try {
      const [a, b] = await Promise.all(readers.map(packet));
      expect(a.horses).toHaveLength(100);
      expect(a.runId).toBe(b.runId); expect(a.startedAt).toBe(b.startedAt);
      expect(a.horses.map(h => h.id).sort((x, y) => x - y)).toEqual(roster.map(h => h.id));
      const other = await (await get('/api/racing/state?age=' + encodeURIComponent('Соёолон'))).json();
      expect(other.age).toBe('Соёолон'); expect(other.runId).not.toBe(a.runId);
      expect(other.horses).toHaveLength(100);
      expect((await get('/api/racing/state?age=unknown')).status).toBe(400);
      expect((await SELF.fetch('https://example.com/api/racing/state', {method: 'POST'})).status).toBe(405);
    } finally { await Promise.all(readers.map(reader => reader.cancel())); }
  });

  it('reports only completed km speeds, with identical history after joining mid-race', () => {
    const plan = createRace(roster, 123);
    const at = (time, source = plan) => racingPacket(source, time, {}).horses;
    expect(at(0).every(h => h.splits.length === 0)).toBe(true);
    const middle = at(76.5);
    expect(at(76.5, createRace(roster, 123))).toEqual(middle);
    const results = at(199);
    for (const horse of middle) {
      const final = results.find(h => h.id === horse.id);
      expect(horse.splits.length).toBe(Math.floor(horse.progress * 18 / 100));
      expect(horse.splits).toEqual(final.splits.slice(0, horse.splits.length));
      expect(final.splits).toHaveLength(18);
      const duration = final.splits.reduce((sum, speed) => sum + 3600 / speed, 0);
      expect(Math.abs(duration - final.finishedAt * RACE_SPEED)).toBeLessThan(.4);
    }
  });
});
