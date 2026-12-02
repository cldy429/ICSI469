import {DurableObject} from 'cloudflare:workers';
import {json, streamEvents} from './responses.js';
import {archerProfile} from './archers.js';
import {createArchery, archeryPacket} from './archery-demo.js';

export class ArcheryArena extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.clients = new Set(); }

  async ready(gender, speed) {
    if (this.plan) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.plan) return;
      const {results} = await this.env.DB.prepare('SELECT * FROM archers WHERE gender = ? ORDER BY id').bind(gender).all();
      if (results.length !== 25) throw new Error('Apply the 50-archer D1 migration first');
      this.roster = results.map(archerProfile);
      this.run = await this.ctx.storage.get('run');
      if (!this.run) await this.newRun(speed);
      else this.plan = createArchery(this.roster, this.run.seed);
    });
  }
  async newRun(speed) {
    const run = {id: crypto.randomUUID(), seed: crypto.getRandomValues(new Uint32Array(1))[0], speed, startedAt: Date.now()};
    await this.ctx.storage.put('run', run);
    this.run = run; this.plan = createArchery(this.roster, run.seed); this.lastCount = 0;
  }
  snapshot(since) {
    const now = Date.now(), elapsed = Math.max(0, (now - this.run.startedAt) / 1000);
    const packet = archeryPacket(this.plan, elapsed * this.run.speed, since ?? this.plan.shots.length);
    return {...packet, runId: this.run.id, speed: this.run.speed, sequence: Math.floor(elapsed),
      generatedAt: new Date(now).toISOString(), startedAt: new Date(this.run.startedAt).toISOString()};
  }
  publish() {
    const packet = this.snapshot(this.lastCount); this.lastCount = packet.completedShots;
    for (const send of this.clients) send(packet);
  }
  async fetch(request) {
    const url = new URL(request.url), gender = url.searchParams.get('gender') ?? 'male', speed = Number(url.searchParams.get('speed') ?? 5);
    await this.ready(gender, speed);
    if (url.pathname.endsWith('/state')) return json(this.snapshot());
    if (url.pathname.endsWith('/reset')) {
      if (!this.snapshot().done) return json({error: 'Wait for the current demo to finish'}, 409);
      await this.ctx.blockConcurrencyWhile(() => this.newRun(speed)); this.publish();
      return json({ok: true, runId: this.run.id});
    }
    return streamEvents(send => {
      this.clients.add(send); const packet = this.snapshot(); send(packet);
      if (!this.timer) { this.lastCount = packet.completedShots; this.timer = setInterval(() => this.publish(), 1000); }
      return () => { this.clients.delete(send); if (!this.clients.size) { clearInterval(this.timer); this.timer = null; } };
    });
  }
}
