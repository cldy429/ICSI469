import {DurableObject} from 'cloudflare:workers';
import {json, streamEvents} from './responses.js';
import {horseProfile} from './horses.js';
import {createRace, racingPacket, RACE_CYCLE_SECONDS} from './racing-demo.js';
import {storeReplay} from './race-replays.js';

export class RacingArena extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.clients = new Set(); }

  async ready() {
    if (this.roster) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.roster) return;
      const {results} = await this.env.DB.prepare('SELECT * FROM horses ORDER BY id').all();
      if (results.length !== 100) throw new Error('Apply the horses D1 migration before starting a race');
      this.run = await this.ctx.storage.get('race');
      if (!this.run) {
        this.run = {id: crypto.randomUUID(), seed: crypto.getRandomValues(new Uint32Array(1))[0], startedAt: Date.now()};
        await this.ctx.storage.put('race', this.run);
      }
      this.roster = results.map(horseProfile);
    });
  }

  // A race observed by any number of clients needs just one finish alarm.
  // Persist its roster and plan so a restart or the last viewer leaving is safe.
  async scheduleReplay(cycle, job) {
    await this.ctx.storage.transaction(async txn => {
      if ((await txn.get('scheduledCycle')) >= cycle) return;
      const due = job.startedAt + job.duration * 1000;
      await txn.put('replay:' + job.startedAt, job);
      await txn.put('scheduledCycle', cycle);
      const alarm = await txn.getAlarm();
      if (alarm == null || due < alarm) await txn.setAlarm(due);
    });
  }

  async alarm() {
    const storage = this.ctx.storage;
    const queue = await storage.list({prefix: 'replay:'});
    for (const [key, job] of queue) {
      const due = job.startedAt + job.duration * 1000;
      if (due > Date.now()) {
        await storage.setAlarm(due);
        return;
      }
      // Let Cloudflare retry failed writes. The same race always uses one R2 key.
      await storeReplay(this.env.RACE_REPLAYS, job);
      await storage.delete(key);
    }
  }

  snapshot(age) {
    const elapsed = Math.max(0, (Date.now() - this.run.startedAt) / 1000);
    const cycle = Math.floor(elapsed / RACE_CYCLE_SECONDS);
    if (cycle !== this.cycle) { this.plan = createRace(this.roster, this.run.seed + cycle); this.cycle = cycle; }
    const startedAt = this.run.startedAt + cycle * RACE_CYCLE_SECONDS * 1000;
    const runId = `${this.run.id}:${cycle}`;
    if (this.env.RACE_REPLAYS && this.scheduled !== cycle) {
      this.scheduled = cycle;
      const duration = Math.ceil(Math.max(...this.plan.map(entry => entry.finish)));
      this.ctx.waitUntil(this.scheduleReplay(cycle, {age, runId, startedAt, duration, plan: this.plan}).catch(error => {
        console.error('Race replay scheduling failed', error);
        if (this.scheduled === cycle) this.scheduled = undefined;
      }));
    }
    return racingPacket(this.plan, elapsed % RACE_CYCLE_SECONDS, {age, runId,
      generatedAt: new Date().toISOString(), startedAt: new Date(startedAt).toISOString()});
  }

  async fetch(request) {
    const url = new URL(request.url), age = url.searchParams.get('age') ?? 'Азарга';
    await this.ready();
    if (url.pathname.endsWith('/state')) return json(this.snapshot(age));
    return streamEvents(send => {
      this.clients.add(send); send(this.snapshot(age));
      if (!this.timer) this.timer = setInterval(() => { const packet = this.snapshot(age); for (const client of this.clients) client(packet); }, 1000);
      return () => { this.clients.delete(send); if (!this.clients.size) { clearInterval(this.timer); this.timer = null; } };
    });
  }
}
