import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, show, useBuilds, useTemp } from '../213/helpers.ts';
import { logicBin, prebuild } from '../190/helpers.ts';
import { AC } from './helpers.ts';
import { REQUEST_BYTES, type SenseFrame } from './programs.ts';
import { CAST } from './scenes.ts';
import { FACING, FORM, oneOnOne, seenOf, senseRun } from './senses.ts';
import type { V3 } from './sight.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();

const LOST = 600, MAX_AGE = FORM.maxAge, SEEN_AT: V3 = [5, 1, 0], GONE: V3 = [20, 1, 0];
const AGENTS = 64, TARGETS = 4, CAP = 32, WINDOW = 8, CAP_STEPS = 48;

function crowdFrame(): SenseFrame {
  return {
    agents: Array.from({ length: AGENTS }, (_, a) => ({ pos: [0, 1, -2 + (4 * a) / (AGENTS - 1)] as V3, facing: FACING })),
    targets: Array.from({ length: TARGETS }, (_, t) => [6, 1, -1.5 + t] as V3),
  };
}
function pairOf(f: SenseFrame, req: number[], i: number): string | null {
  const at = (REQUEST_BYTES / 8) * i;
  const max = req[at + 2]!, from = req.slice(at + 3, at + 6) as V3, dir = req.slice(at + 6, at + 9) as V3;
  const a = f.agents.findIndex((x) => x.pos.every((v, c) => Math.abs(v - from[c]!) < 1e-9));
  const end = from.map((v, c) => v + dir[c]! * max);
  const t = f.targets.findIndex((p) => p.every((v, c) => Math.abs(v - end[c]!) < 1e-6));
  return a >= 0 && t >= 0 ? `${a}:${t}` : null;
}

describe(`${AC[5]} behave.sense keeps a last seen point until max_age, shares a cast cap in agent ID order, and a library that asks every pair at once traps services`, () => {
  it(`${AC[5]} a target lost at step 600 with max_age 180 steps keeps its last seen point through step 779 and has none at step 780`, () => {
    const path: V3[] = Array.from({ length: LOST }, (_, k) => (k < LOST - 1 ? SEEN_AT : GONE));
    const r = senseRun(binOf('show'), temp(), [], { mem: { frames: oneOnOne(path.map((t) => [t])), cap: 4 } }, LOST + MAX_AGE + 5, 'memory');
    const seen = seenOf(r, 'mem');
    expect([seen[LOST - 1], seen[LOST]], 'seen at step 599 and lost at step 600').toEqual([true, false]);
    const age = r.item('mem', 'age').map((v) => v[0]!);
    const mem = r.item('mem', 'mem');
    const misses: string[] = [];
    for (let k = LOST; k < LOST + MAX_AGE; k++) {
      if (age[k] !== k - LOST) misses.push(`step ${k}: age ${age[k]}, not ${k - LOST}`);
      if (JSON.stringify(mem[k]) !== JSON.stringify(SEEN_AT)) misses.push(`step ${k}: last seen point ${show(mem[k])}, not ${show(SEEN_AT)}`);
    }
    expect(misses, 'the last seen point holds through step 779').toEqual([]);
    expect(age[LOST + MAX_AGE], 'at step 780 the memory has no point').toBe(-1);
  }, TIMEOUT);

  it(`${AC[5]} 64 agents with 4 targets each under a cap of 32 casts a step test every pair at least once in any 8 steps, and no step asks more than 32`, () => {
    const f = crowdFrame();
    const r = senseRun(binOf('show'), temp(), [], { crowd: { frames: [f], cap: CAP, requests: true } }, CAP_STEPS, 'the cast cap');
    const counts = r.item('crowd', 'count').map((v) => v[0]!);
    expect(counts.filter((c) => c > CAP), `no step asks more than ${CAP}: ${show(counts)}`).toEqual([]);
    const asked = r.item('crowd', 'req').map((req, k) => Array.from({ length: counts[k]! }, (_, i) => pairOf(f, req, i)));
    const unread = asked.flatMap((xs, k) => xs.flatMap((x, i) => (x === null ? [`step ${k} request ${i}`] : [])));
    expect(unread, 'every request is a ray from an agent to a target').toEqual([]);
    const misses: string[] = [];
    for (let k = 0; k + WINDOW <= CAP_STEPS; k++) {
      const got = new Set(asked.slice(k, k + WINDOW).flat());
      if (got.size !== AGENTS * TARGETS) misses.push(`steps ${k} to ${k + WINDOW - 1} test ${got.size} of ${AGENTS * TARGETS} pairs`);
    }
    expect(misses, 'every 8 steps test every pair').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} a planted library that asks all 256 in one step traps services, naming the count`, () => {
    const r = senseRun(binOf('show'), temp(), [], { crowd: { frames: [crowdFrame()], cap: CAP, plant: 'all' } }, 4, 'the planted library that asks every pair', true);
    const trap = r.ran.traps.find((t) => t['kind'] === 'services');
    expect(trap, `the run traps services: ${show(r.ran.traps as never)}`).toBeDefined();
    expect([trap!['service'], trap!['count']], 'the trap names physics.cast@1 and the count 256').toEqual([CAST, AGENTS * TARGETS]);
  }, TIMEOUT);
});
