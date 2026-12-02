import {DurableObject} from 'cloudflare:workers';
import {json, streamEvents} from './responses.js';
import {createTournament, tournamentPacket, TOURNAMENT_SIZE} from './wrestling-demo.js';

export class WrestlingArena extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.clients = new Set();
  }

  async readyFor(speed) {
    if (this.plan) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.plan) return;
      const {results} = await this.env.DB.prepare('SELECT id, name, name_en FROM wrestlers ORDER BY id').all();
      if (results.length !== TOURNAMENT_SIZE) throw new Error('The D1 roster must contain 512 wrestlers');
      this.roster = new Map(results.map(wrestler => [wrestler.id, wrestler]));
      this.run = await this.ctx.storage.get('run');
      if (!this.run) await this.newRun(speed);
      else this.plan = createTournament(this.run.seed, results.map(wrestler => wrestler.id));
    });
  }

  async newRun(speed) {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const run = {id: crypto.randomUUID(), seed, speed, startedAt: Date.now(), version: 1};
    await this.ctx.storage.put('run', run);
    this.run = run;
    this.plan = createTournament(seed, [...this.roster.keys()]);
    this.lastSecond = 0;
  }

  resultWithNames(result) {
    return {...result,
      winnerName: this.roster.get(result.winner).name, winnerNameEn: this.roster.get(result.winner).name_en,
      loserName: this.roster.get(result.loser).name, loserNameEn: this.roster.get(result.loser).name_en,
      occurredAt: new Date(this.run.startedAt + result.endedAt / this.run.speed * 1000).toISOString(),
    };
  }

  snapshot(since) {
    const now = Date.now();
    const elapsed = Math.max(0, (now - this.run.startedAt) / 1000);
    const packet = tournamentPacket(this.plan, elapsed * this.run.speed, since);
    packet.runId = this.run.id;
    packet.sequence = Math.floor(elapsed);
    packet.speed = this.run.speed;
    packet.startedAt = new Date(this.run.startedAt).toISOString();
    packet.generatedAt = new Date(now).toISOString();
    packet.events = packet.events.map(result => this.resultWithNames(result));
    packet.recentResults = packet.recentResults.map(result => this.resultWithNames(result));
    if (packet.champion !== null) {
      packet.championName = this.roster.get(packet.champion).name;
      packet.championNameEn = this.roster.get(packet.champion).name_en;
    }
    if (packet.crowd.level === 5 && packet.crowd.event === 'win') {
      packet.crowd.chant = this.roster.get(packet.crowd.winner).name.split(' ').at(-1) + ' давсааан';
    }
    return packet;
  }

  publish() {
    const packet = this.snapshot(this.lastSecond);
    this.lastSecond = packet.second;
    for (const send of this.clients) send(packet);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const speed = Number(url.searchParams.get('speed') ?? 1);
    await this.readyFor(speed);
    if (url.pathname.endsWith('/state')) return json(this.snapshot());
    if (url.pathname.endsWith('/results')) {
      const round = url.searchParams.get('round');
      const offset = url.searchParams.get('offset') ?? '0', limit = url.searchParams.get('limit') ?? '32';
      if ((round !== null && !/^[1-9]$/.test(round)) || !/^\d+$/.test(offset)
        || !/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 64 || !Number.isSafeInteger(Number(offset))) {
        return json({error: 'Invalid results pagination or round'}, 400);
      }
      const packet = this.snapshot();
      const results = this.plan.bouts.filter(bout => bout.end <= packet.second && (round === null || bout.round === Number(round)))
        .sort((a, b) => b.end - a.end || a.id.localeCompare(b.id));
      return json({runId: this.run.id, total: results.length, offset: Number(offset), limit: Number(limit),
        items: results.slice(Number(offset), Number(offset) + Number(limit)).map(bout => this.resultWithNames({
          id: bout.id, round: bout.round, winner: bout.winner, loser: bout.loser, endedAt: bout.end,
        }))});
    }
    if (url.pathname.endsWith('/reset')) {
      if (this.snapshot().status !== 'finished') return json({error: 'The current tournament is still running'}, 409);
      await this.ctx.blockConcurrencyWhile(() => this.newRun(speed));
      this.publish();
      return json({ok: true, runId: this.run.id});
    }
    return streamEvents(send => {
      this.clients.add(send);
      const packet = this.snapshot();
      send(packet);
      if (!this.timer) {
        this.lastSecond = packet.second;
        this.timer = setInterval(() => this.publish(), 1000);
      }
      return () => {
        this.clients.delete(send);
        if (this.clients.size === 0) { clearInterval(this.timer); this.timer = null; }
      };
    });
  }
}
