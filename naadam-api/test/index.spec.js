import {SELF, env, applyD1Migrations} from 'cloudflare:test';
import {describe, it, expect} from 'vitest';

const url = path => 'https://naadam.test' + path;
const post = (path, body, client = crypto.randomUUID()) => SELF.fetch(url(path), {
  method: 'POST',
  headers: {'Content-Type': 'application/json', 'CF-Connecting-IP': client},
  body: JSON.stringify(body),
});

async function readPacket(reader) {
  const decoder = new TextDecoder();
  let buffered = '';
  while (!buffered.includes('\n\n')) {
    const {value, done} = await reader.read();
    if (done) throw new Error('SSE closed before a full event');
    buffered += decoder.decode(value, {stream: true});
  }
  return JSON.parse(buffered.slice(6, buffered.indexOf('\n\n')));
}

describe('Naadam API', () => {
  it('serves health and returns API errors for unknown routes and invalid methods', async () => {
    expect(await (await SELF.fetch(url('/api/health'))).json()).toMatchObject({ok: true, service: 'naadam-api'});
    expect((await SELF.fetch(url('/api/unknown'))).status).toBe(404);
    const response = await SELF.fetch(url('/api/subscribe'));
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('POST');
  });

  it('rejects invalid bodies and simulation speeds', async () => {
    for (const query of ['speed=0', 'speed=2', 'speed=-1', 'speed=no']) {
      expect((await SELF.fetch(url('/api/wrestling/events?' + query))).status).toBe(400);
    }
    expect((await post('/api/comments', {text: ' '})).status).toBe(400);
    expect((await post('/api/subscribe', {email: 'invalid'})).status).toBe(400);
    expect((await post('/api/comments', null)).status).toBe(400);
    expect((await post('/api/comments', {text: 'x'.repeat(9000)})).status).toBe(413);
    const malformed = await SELF.fetch(url('/api/comments'), {method: 'POST', body: '{'});
    expect(malformed.status).toBe(400);
  });

  it('stores exactly 512 stable IDs with mixed ranks and paginates summaries without biographies', async () => {
    const ids = [];
    for (let offset = 0; offset < 512; offset += 64) {
      const response = await SELF.fetch(url('/api/wrestlers?limit=64&offset=' + offset));
      expect(response.status).toBe(200);
      const page = await response.json();
      expect(page.total).toBe(512);
      expect(page.items).toHaveLength(64);
      expect(page.items[0]).not.toHaveProperty('path');
      expect(page.items[0]).not.toHaveProperty('home');
      ids.push(...page.items.map(wrestler => wrestler.id));
    }
    expect(ids).toEqual(Array.from({length: 512}, (_, id) => id));
    for (const level of ['state', 'aimag', 'sum']) {
      const page = await (await SELF.fetch(url('/api/wrestlers?level=' + level))).json();
      expect(page.total).toBeGreaterThan(0);
      expect(page.items.every(wrestler => wrestler.rankLevel === level)).toBe(true);
    }
  });

  it('preserves existing profiles, exposes full database profiles in batches and distinguishes demo records', async () => {
    const featured = await (await SELF.fetch(url('/api/wrestlers?featured=1'))).json();
    expect(featured.total).toBe(9);
    expect(featured.items[0]).toMatchObject({id: 0, name: 'Б. Бат-Эрдэнэ', isDemo: false});
    expect(featured.festival.champion.name).toBe('Б. Орхонбаяр');
    const batch = await (await SELF.fetch(url('/api/wrestlers?details=1&ids=511,0,18,511'))).json();
    expect(batch.items.map(wrestler => wrestler.id)).toEqual([511, 0, 18]);
    expect(batch.items[0]).toMatchObject({isDemo: true, featured: false});
    expect(batch.items[0].note.mn).toContain('зохиомол');
    expect(batch.items[1].path.length).toBeGreaterThan(1);
    expect(batch.items[2].rankLevel).toBe('sum');
    const direct = await (await SELF.fetch(url('/api/wrestlers/511'))).json();
    expect(direct).toEqual(batch.items[0]);
  });

  it('reads edited D1 records and does not replace them when migrations run again', async () => {
    const original = await env.DB.prepare('SELECT * FROM wrestlers WHERE id = 511').first();
    const edited = {...JSON.parse(original.profile), note: {mn: 'Хадгалсан өөрчлөлт', en: 'Saved edit'}};
    await env.DB.prepare('UPDATE wrestlers SET name = ?, profile = ? WHERE id = 511')
      .bind('D1 шинэ нэр', JSON.stringify(edited)).run();
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    const profile = await (await SELF.fetch(url('/api/wrestlers/511'))).json();
    expect(profile.name).toBe('D1 шинэ нэр');
    expect(profile.note.mn).toBe('Хадгалсан өөрчлөлт');
    const summaries = await (await SELF.fetch(url('/api/wrestlers?ids=511'))).json();
    expect(summaries.items[0].name).toBe('D1 шинэ нэр');
    const {total} = await env.DB.prepare('SELECT COUNT(*) AS total FROM wrestlers').first();
    expect(total).toBe(512);
    await env.DB.prepare('UPDATE wrestlers SET name = ?, profile = ? WHERE id = 511')
      .bind(original.name, original.profile).run();
  });

  it('rejects invalid catalogue queries and does not offer unauthenticated writes', async () => {
    for (const query of ['ids=', 'ids=-1', 'ids=512', 'ids=0,bad', 'ids=' + Array.from({length: 33}, (_, id) => id).join(','), 'offset=-1', 'limit=0', 'limit=100', 'level=bad']) {
      expect((await SELF.fetch(url('/api/wrestlers?' + query))).status).toBe(400);
    }
    for (const id of ['512', '-1', 'no', '0/other']) {
      expect((await SELF.fetch(url('/api/wrestlers/' + id))).status).toBe(404);
    }
    expect((await post('/api/wrestlers', {})).status).toBe(405);
  });

  it('shares one backend tournament between viewers and exposes only completed results', async () => {
    const first = await SELF.fetch(url('/api/wrestling/events?speed=5'));
    const second = await SELF.fetch(url('/api/wrestling/events?speed=5'));
    const readers = [first.body.getReader(), second.body.getReader()];
    const packets = await Promise.all(readers.map(async reader => await readPacket(reader)));
    expect(packets[0].runId).toBe(packets[1].runId);
    expect(packets[0].startedAt).toBe(packets[1].startedAt);
    expect(packets[0].totalWrestlers).toBe(512);
    expect(packets[0].totalBouts).toBe(511);
    expect(packets[0].rounds.map(round => round.total)).toEqual([256, 128, 64, 32, 16, 8, 4, 2, 1]);
    const ids = packets[0].bouts.flatMap(bout => bout.wrestlers.map(wrestler => wrestler.id));
    expect(ids.length).toBeLessThanOrEqual(32);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(id => id >= 0 && id < 512)).toBe(true);
    await Promise.all(readers.map(reader => reader.cancel()));
    const results = await (await SELF.fetch(url('/api/wrestling/results?speed=5&round=1'))).json();
    const state = await (await SELF.fetch(url('/api/wrestling/state?speed=5'))).json();
    expect(state.runId).toBe(packets[0].runId);
    expect(results.items.every(result => result.endedAt <= state.second)).toBe(true);
    expect(state.champion).toBeNull();
    expect((await post('/api/wrestling/reset?speed=5', {})).status).toBe(409);
    expect((await SELF.fetch(url('/api/wrestling/results?round=10'))).status).toBe(400);
  });

  it('persists comments, filters topics, and increments simultaneous likes atomically', async () => {
    const response = await post('/api/comments', {name: 'Баг', text: 'Сайн барилдаан', topic: 'wrestling'});
    expect(response.status).toBe(201);
    const comment = await response.json();
    const comments = await (await SELF.fetch(url('/api/comments?topic=wrestling'))).json();
    expect(comments).toContainEqual(comment);
    const other = await (await SELF.fetch(url('/api/comments?topic=racing'))).json();
    expect(other.some(row => row.id === comment.id)).toBe(false);
    const likes = await Promise.all(Array.from({length: 8}, () => post('/api/comments/' + comment.id + '/like', {})));
    expect(likes.every(result => result.status === 200)).toBe(true);
    const saved = await (await SELF.fetch(url('/api/comments'))).json();
    expect(saved.find(row => row.id === comment.id).likes).toBe(8);
  });

  it('enforces the post interval across simultaneous requests', async () => {
    const client = crypto.randomUUID();
    const results = await Promise.all([1, 2].map(i => post('/api/comments', {text: 'Зэрэг илгээх ' + i}, client)));
    expect(results.map(response => response.status).sort()).toEqual([201, 429]);
  });

  it('updates an existing subscription', async () => {
    const email = crypto.randomUUID() + '@example.test';
    expect((await post('/api/subscribe', {email, plan: 'free'})).status).toBe(201);
    const update = await post('/api/subscribe', {email: email.toUpperCase(), plan: 'premium'});
    expect(update.status).toBe(200);
    expect(await update.json()).toEqual({ok: true, plan: 'premium', demo: true});
  });

  it('streams 16 concurrent bouts with crowd data and keeps the connection authoritative', async () => {
    const response = await SELF.fetch(url('/api/wrestling/events'));
    expect(response.headers.get('Content-Type')).toContain('text/event-stream');
    const reader = response.body.getReader();
    const packet = await readPacket(reader);
    expect(packet.schemaVersion).toBe(2);
    expect(packet.round).toBe(1);
    expect(packet.bouts).toHaveLength(16);
    expect(packet.maxBouts).toBe(16);
    expect(new Set(packet.bouts.flatMap(bout => bout.wrestlers.map(wrestler => wrestler.id))).size).toBe(32);
    expect(packet.crowd.level).toBeGreaterThanOrEqual(1);
    expect(packet.crowd.level).toBeLessThanOrEqual(5);
    expect((await SELF.fetch(url('/api/wrestling/reset'))).status).toBe(405);
    await reader.cancel();
  });

  it('broadcasts a saved comment to a connected chat viewer', async () => {
    const response = await SELF.fetch(url('/api/events'));
    const reader = response.body.getReader();
    const decode = bytes => JSON.parse(new TextDecoder().decode(bytes).slice(6).trim());
    expect(decode((await reader.read()).value).type).toBe('connected');
    const created = await post('/api/comments', {text: 'Шууд дамжуулалт', topic: 'live'});
    const comment = await created.json();
    expect(decode((await reader.read()).value)).toEqual({type: 'comment', comment});
    await reader.cancel();
  });
});
