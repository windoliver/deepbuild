import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, show, useBuilds, useTemp } from '../213/helpers.ts';
import { logicBin, prebuild } from '../190/helpers.ts';
import { AC, linkOf, moduleOf, offsets, type Use } from './helpers.ts';
import { MAX_COST, LIFT, EYE_HEIGHT, LEVEL, askAt, levelGraph, lifted, lookup, players, reference, type Choice } from './picks.ts';
import { FILTER, pickProgram, pickWrites } from './programs.ts';
import { boxWorld, column, runLogic, showDoc, worldHandle } from './scenes.ts';
import { blocked, type V3 } from './sight.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();
const STEPS_A_PICK = 30, CAP = 32;

interface Picked { index: number; reason: number; point: V3 }
async function picks(use: Use, maxCosts: (i: number) => number, what: string): Promise<{ ps: V3[]; got: Picked[]; want: Choice[] }> {
  const w = boxWorld(LEVEL);
  const g = await levelGraph(w);
  const lk = lookup(g);
  const ps = players(g, lk);
  expect(ps.length, '50 seeded player positions on the level\'s floor').toBe(50);
  const evidence = temp();
  const bin = binOf('show');
  const world = worldHandle(bin, evidence, w);
  const asks = ps.map((p, i) => askAt(p, world, maxCosts(i)));
  const writes = pickWrites(asks.length);
  const program = pickProgram(asks, g.bytes.length, moduleOf(use), offsets(writes));
  const steps = STEPS_A_PICK * asks.length;
  const r = runLogic(bin, evidence, showDoc(evidence, what, w, { spawner: { program, writes, links: [linkOf(use)], cap: CAP, assets: [g.bytes] } }), steps, what);
  const last = (name: string): number[] => column(r, `spawner.${name}`)[steps - 1]!;
  expect(last('done'), `every pick ended within ${steps} steps`).toEqual([1]);
  const index = last('index'), reason = last('reason'), point = last('point');
  const got = asks.map((_, i) => ({ index: index[i]!, reason: reason[i]!, point: point.slice(3 * i, 3 * i + 3) as V3 }));
  return { ps, got, want: ps.map((p, i) => reference(lk, p, maxCosts(i))) };
}

function pickMisses(ps: V3[], got: Picked[], want: Choice[]): string[] {
  const out: string[] = [];
  want.forEach((w, i) => {
    const g = got[i]!;
    const visible = g.index >= 0 && !blocked(LEVEL, lifted(ps[i]!, EYE_HEIGHT), lifted(g.point, LIFT));
    if (g.index !== w.index || g.reason !== w.reason) out.push(`seed ${i}: chose point ${g.index} (reason ${g.reason})${visible ? ', which is visible,' : ''} where the reference chose ${w.index} (reason ${w.reason})`);
    else if (w.point && g.point.some((v, c) => Math.abs(v - w.point![c]!) > 1e-9)) out.push(`seed ${i}: point ${g.index} reads ${show(g.point)}, not ${show(w.point)}`);
  });
  return out;
}

describe(`${AC[6]} behave.pick chooses a spawn point reachable and unseen as a brute-force reference does, says why when none passes, and a pick that skips the unseen filter fails`, () => {
  it(`${AC[6]} on #183's 12 × 12 m level, a spawn point from 32 candidates on an 8 m ring, filtered to reachable and unseen, equals the brute-force reference's at 50 seeded player positions`, async () => {
    const { ps, got, want } = await picks('pick', () => MAX_COST, 'spawn picks');
    expect(pickMisses(ps, got, want), 'every position\'s pick is the reference\'s').toEqual([]);
  }, TIMEOUT);

  it(`${AC[6]} where no candidate passes, the pick returns none with its reason`, async () => {
    const { ps, got, want } = await picks('pick', () => 0.5, 'spawn picks within 0.5 m of path');
    expect(want.every((w) => w.index === -1 && w.reason === FILTER.reachable), 'within 0.5 m of path no ring candidate is reachable').toBe(true);
    expect(pickMisses(ps, got, want), 'each pick returns none, its reason the reachable filter').toEqual([]);
  }, TIMEOUT);

  it(`${AC[6]} a planted pick that skips the unseen filter chooses a visible point at one position or more and fails, naming the seed and the point`, async () => {
    const { ps, got, want } = await picks('unseen', () => MAX_COST, 'spawn picks on the planted library');
    const misses = pickMisses(ps, got, want);
    expect(misses.filter((m) => /^seed \d+: chose point \d+ \(reason \d+\), which is visible,/.test(m)).length, `the judge that passes behave.pick finds a visible choice, naming the seed and the point: ${misses.slice(0, 5).join(' | ')}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
