import {DurableObject} from 'cloudflare:workers';
import {json, streamEvents} from './responses.js';
import {horseProfile} from './horses.js';
import {createRace, racingPacket, RACE_CYCLE_SECONDS} from './racing-demo.js';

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

  // Alarms queued by the previous version may still fire after deployment.
  // Discard only their pending jobs, preserving the race clock and the R2 archive.
  async alarm() {
    const storage = this.ctx.storage;
    const queue = await storage.list({prefix: 'replay:'});
    for (const key of queue.keys()) await storage.delete(key);
    await storage.delete('scheduledCycle');
  }

  snapshot(age) {
    const elapsed = Math.max(0, (Date.now() - this.run.startedAt) / 1000);
    const cycle = Math.floor(elapsed / RACE_CYCLE_SECONDS);
    if (cycle !== this.cycle) { this.plan = createRace(this.roster, this.run.seed + cycle); this.cycle = cycle; }
    const startedAt = this.run.startedAt + cycle * RACE_CYCLE_SECONDS * 1000;
    const runId = `${this.run.id}:${cycle}`;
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
