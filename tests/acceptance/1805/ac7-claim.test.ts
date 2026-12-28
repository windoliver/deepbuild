import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { rng } from '../213/helpers.ts';
import { AC, bakeOne, behave, linkOf, moduleOf, offsets, piece, series, type Use } from './helpers.ts';
import { claimProgram, claimWrites, type AliveEvent, type ClaimAsk } from './programs.ts';

prebuild(() => { logicBin(); });

const AGENTS = 8, SLOTS = 3, STEPS = 3600, ANY = -1, RELEASE = -2;

function shuffled<T>(xs: T[], seed: number): T[] {
  const next = rng(seed);
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}
function seededAsks(): ClaimAsk[][] {
  const next = rng(1805);
  return Array.from({ length: STEPS }, () => {
    const asks: ClaimAsk[] = [];
    for (let a = 0; a < AGENTS; a++) {
      const r = next();
      if (r < 0.08) asks.push({ agent: a, slot: Math.floor(next() * (SLOTS + 1)) - 1 });
      else if (r < 0.12) asks.push({ agent: a, slot: RELEASE });
    }
    return asks;
  });
}
function held(use: Use, steps: ClaimAsk[][], alive: AliveEvent[], what: string): number[][] {
  const writes = claimWrites(AGENTS);
  const program = claimProgram({ agents: AGENTS, slots: SLOTS, steps, alive }, moduleOf(use), offsets(writes));
  const b = bakeOne(piece({ claims: { program, writes, links: [linkOf(use)] } }, behave().assets), steps.length, what);
  expect(series(b, 'claims.ret')[0], `${what}: claim_init accepts 3 slots and 8 agents`).toEqual([0]);
  return series(b, 'claims.held');
}
const holders = (row: number[]): string => Array.from({ length: SLOTS }, (_, s) => `${s}:${row.flatMap((x, a) => (x === s ? [a] : [])).join('+') || '-'}`).join(' ');
function doubled(rows: number[][]): string[] {
  return rows.flatMap((row, k) => Array.from({ length: SLOTS }, (_, s) => s).filter((s) => row.filter((x) => x === s).length > 1).map((s) => `slot ${s} step ${k}: ${holders(row)}`));
}
function orderMisses(a: number[][], b: number[][]): string[] {
  const out: string[] = [];
  a.forEach((row, k) => {
    for (let s = 0; s < SLOTS; s++) {
      const x = row.findIndex((v) => v === s), y = b[k]!.findIndex((v) => v === s);
      if (x !== y) out.push(`slot ${s} step ${k}: held by agent ${x} in one read order and ${y} in another`);
    }
  });
  return out;
}

describe(`${AC[7]} behave.claim grants each slot to one holder, lowest agent ID first, releases a fallen holder at once, and a library that grants in read order fails`, () => {
  it(`${AC[7]} 8 agents asking for 3 slots in one step leave them with the 3 lowest IDs, whatever order the asks are read in`, () => {
    const asks = Array.from({ length: AGENTS }, (_, agent) => ({ agent, slot: ANY }));
    for (const [i, order] of [asks, shuffled(asks, 7), shuffled(asks, 11)].entries()) {
      const rows = held('claim', [order], [], `8 asks, read order ${i}`);
      expect(rows[0]!.map((s, a) => (s >= 0 ? a : -1)).filter((a) => a >= 0), `read order ${i}: agents 0, 1 and 2 hold the slots`).toEqual([0, 1, 2]);
      expect(new Set(rows[0]!.filter((s) => s >= 0)).size, `read order ${i}: each holds its own slot`).toBe(SLOTS);
    }
  }, TIMEOUT);

  it(`${AC[7]} over 3,600 steps of seeded asks and releases no slot has two holders at any step, and an agent whose alive flag falls at step 500 holds nothing at step 501`, () => {
    const steps = seededAsks().map((s, k) => shuffled(s, 100 + k));
    const rows = held('claim', steps, [], 'seeded asks');
    expect(doubled(rows), 'no slot has two holders at any step').toEqual([]);
    const fall: ClaimAsk[][] = Array.from({ length: 510 }, (_, k) => (k === 10 ? [{ agent: 5, slot: 2 }] : []));
    const after = held('claim', fall, [{ step: 500, agent: 5, value: 0 }], 'a holder that falls');
    expect([after[499]![5], after[500]![5], after[501]![5]], 'agent 5 holds slot 2 until its alive flag falls at step 500, and nothing after').toEqual([2, -1, -1]);
  }, TIMEOUT);

  it(`${AC[7]} a planted library that grants in the order asks were read gives another holder set when its read order is shuffled and fails, naming the slot and the step`, () => {
    const asks = seededAsks();
    const reference = held('claim', asks.map((s, k) => shuffled(s, 100 + k)), [], 'seeded asks, one read order');
    expect(orderMisses(reference, held('claim', asks.map((s, k) => shuffled(s, 9000 + k)), [], 'seeded asks, another read order')), 'behave.claim gives one holder set whatever the read order').toEqual([]);
    const a = held('read', asks.map((s, k) => shuffled(s, 100 + k)), [], 'the planted library, one read order');
    const b = held('read', asks.map((s, k) => shuffled(s, 9000 + k)), [], 'the planted library, another read order');
    const misses = orderMisses(a, b);
    expect(misses.length, 'the judge that passes behave.claim finds the planted library\'s holders depend on read order').toBeGreaterThan(0);
    expect(misses[0], 'its failure names the slot and the step').toMatch(/^slot \d step \d+: /);
  }, TIMEOUT);
});
