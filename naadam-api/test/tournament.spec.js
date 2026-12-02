import {describe, it, expect} from 'vitest';
import {createTournament, tournamentPacket, MAX_BOUTS} from '../src/wrestling-demo.js';

describe('512-wrestler tournament scheduler', () => {
  it('produces nine complete elimination rounds and exactly one champion', () => {
    const plan = createTournament(42);
    expect(plan.rounds.map(round => round.bouts.length)).toEqual([256, 128, 64, 32, 16, 8, 4, 2, 1]);
    expect(plan.bouts).toHaveLength(511);
    expect(new Set(plan.bouts.map(bout => bout.id)).size).toBe(511);
    expect(new Set(plan.bouts.map(bout => bout.loser)).size).toBe(511);
    expect(plan.bouts.some(bout => bout.loser === plan.champion)).toBe(false);
    plan.rounds.forEach((round, index) => {
      expect(new Set(round.entrants).size).toBe(512 / 2 ** index);
      expect(round.bouts.flatMap(bout => bout.pair).sort((a, b) => a - b)).toEqual([...round.entrants].sort((a, b) => a - b));
      if (index < 8) {
        const next = plan.rounds[index + 1];
        expect([...next.entrants].sort((a, b) => a - b)).toEqual(round.bouts.map(bout => bout.winner).sort((a, b) => a - b));
        expect(next.start).toBeGreaterThan(Math.max(...round.bouts.map(bout => bout.clearAt)));
      }
    });
    const final = tournamentPacket(plan, plan.duration);
    expect(final).toMatchObject({status: 'finished', completedBouts: 511, remainingWrestlers: 1, round: 9, champion: plan.champion});
    expect(final.bouts).toHaveLength(0);
  });

  it('never has more than 16 bouts / 32 athletes, reuses slots, and finishes at different times', () => {
    for (const seed of [1, 42, 12345]) {
      const plan = createTournament(seed);
      expect(new Set(plan.bouts.slice(0, 16).map(bout => bout.end)).size).toBeGreaterThan(3);
      let observedMixedResult = false, previousCompleted = 0;
      for (let second = 0; second <= plan.duration; second++) {
        const packet = tournamentPacket(plan, second, second - 1);
        const ids = packet.bouts.flatMap(bout => bout.wrestlers.map(wrestler => wrestler.id));
        expect(packet.bouts.length).toBeLessThanOrEqual(MAX_BOUTS);
        expect(ids.length).toBeLessThanOrEqual(32);
        expect(new Set(ids).size).toBe(ids.length);
        expect(new Set(packet.bouts.map(bout => bout.slot)).size).toBe(packet.bouts.length);
        expect(packet.completedBouts).toBeGreaterThanOrEqual(previousCompleted);
        expect(packet.remainingWrestlers).toBe(512 - packet.completedBouts);
        expect(packet.bouts.every(bout => bout.round === packet.round)).toBe(true);
        expect(packet.rounds.filter(round => round.number > packet.round).every(round => round.completed === 0)).toBe(true);
        for (const bout of packet.bouts) {
          for (const wrestler of bout.wrestlers) {
            expect(wrestler.x).toBeGreaterThanOrEqual(0); expect(wrestler.x).toBeLessThanOrEqual(100);
            expect(wrestler.y).toBeGreaterThanOrEqual(0); expect(wrestler.y).toBeLessThanOrEqual(100);
          }
          if (bout.phase === 'finished') expect(bout.wrestlers.map(w => w.state).sort()).toEqual(['fallen', 'winner']);
        }
        if (packet.bouts.some(b => b.phase === 'finished') && packet.bouts.some(b => b.phase !== 'finished')) observedMixedResult = true;
        previousCompleted = packet.completedBouts;
      }
      expect(observedMixedResult).toBe(true);
    }
  });

  it('resumes the identical state from its saved seed and elapsed clock, without rerolling outcomes', () => {
    const first = createTournament(12345), resumed = createTournament(12345), other = createTournament(98765);
    expect(tournamentPacket(first, 250)).toEqual(tournamentPacket(resumed, 250));
    expect(first.bouts[0].pair).not.toEqual(other.bouts[0].pair);
    expect(() => createTournament(1, Array(512).fill(0))).toThrow();
  });
});
