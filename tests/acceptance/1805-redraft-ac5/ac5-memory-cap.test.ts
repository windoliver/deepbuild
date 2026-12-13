import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, useBuilds, useTemp, type JsonObject } from '../213/helpers.ts';
import { logicBin, prebuild } from '../190/helpers.ts';
import { AC } from '../1805/helpers.ts';
import { FORM, senseRun } from '../1805/senses.ts';
import { CAST } from '../1805/scenes.ts';
import type { Agent, SenseFrame } from '../1805/programs.ts';
import { SIGHT, dist, inCone, type V3 } from '../1805/sight.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();

const ID = AC[5];
const LOST = 600, MAX_AGE = 180, LAST_KEPT = 779, CLEARED = 780, HELD_STEPS = 800;
const AGENTS = 64, TARGETS = 4, CAP = 32, WINDOW = 8, CAP_STEPS = 40, REQUEST_F64 = 20;

const LONE_EYE: V3 = [0, 1, 0];
const LAST_SEEN: V3 = [5.5, 1, 0.75];

function framesTurningAwayBeforeStep(lost: number, steps: number): SenseFrame[] {
  return Array.from({ length: steps + 1 }, (_, k) => ({
    agents: [{ pos: LONE_EYE, facing: (k < lost - 1 ? [1, 0, 0] : [-1, 0, 0]) as V3 }],
    targets: [k < lost ? LAST_SEEN : ([LAST_SEEN[0] + (k - lost + 1) / 64, 1, LAST_SEEN[2]] as V3)],
  }));
}

function ringFacingTheMiddle(): Agent[] {
  return Array.from({ length: AGENTS }, (_, a) => {
    const turn = (2 * Math.PI * a) / AGENTS;
    return { pos: [5 * Math.cos(turn), 1, 5 * Math.sin(turn)] as V3, facing: [-Math.cos(turn), 0, -Math.sin(turn)] as V3 };
  });
}
const MIDDLE_TARGETS: V3[] = [[0.5, 1, 0.5], [-0.5, 1, 0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]];
const crowdFrame = (): SenseFrame => ({ agents: ringFacingTheMiddle(), targets: MIDDLE_TARGETS });

function pairsOutOfSight(f: SenseFrame): string[] {
  const out: string[] = [];
  f.agents.forEach((a, i) => f.targets.forEach((t, j) => {
    if (dist(a.pos, t) > SIGHT.radius || !inCone(a.pos, a.facing, t, SIGHT.halfAngle)) out.push(`agent ${i} target ${j}`);
  }));
  return out;
}

function pairOfRequest(req: number[], j: number, f: SenseFrame): number {
  const at = REQUEST_F64 * j;
  const max = req[at + 2]!;
  const from: V3 = [req[at + 3]!, req[at + 4]!, req[at + 5]!];
  const dir: V3 = [req[at + 6]!, req[at + 7]!, req[at + 8]!];
  const end: V3 = [from[0] + dir[0] * max, from[1] + dir[1] * max, from[2] + dir[2] * max];
  const agent = f.agents.findIndex((a) => dist(a.pos, from) < 1e-9);
  const target = f.targets.findIndex((t) => dist(t, end) < 1e-6);
  return agent < 0 || target < 0 ? -1 : agent * f.targets.length + target;
}

describe(`${ID} behave.sense keeps a lost target's last seen point until max_age, shares its cap round robin, and a library asking past the cap traps services`, () => {
  it(`${ID} a target lost at step 600 with max_age 180 steps keeps its last seen point through step 779 and has none at step 780`, () => {
    expect(FORM.maxAge, 'the sense form carries max_age 180 steps').toBe(MAX_AGE);
    const r = senseRun(binOf('show'), temp(), [], { lone: { frames: framesTurningAwayBeforeStep(LOST, HELD_STEPS), cap: CAP } }, HELD_STEPS, 'a target lost at step 600');
    const seen = r.item('lone', 'seen').map((v) => v[0]);
    const age = r.item('lone', 'age').map((v) => v[0]);
    const mem = r.item('lone', 'mem');
    expect([seen[LOST - 1], seen[LOST]], 'the target reads seen at step 599 and lost at step 600').toEqual([1, 0]);
    const misses: string[] = [];
    for (let k = LOST; k < HELD_STEPS; k++) {
      if (seen[k] !== 0) misses.push(`step ${k}: seen reads ${seen[k]}`);
      if (k <= LAST_KEPT) {
        if (age[k] !== k - LOST) misses.push(`step ${k}: the memory's age is ${age[k]}, not ${k - LOST}`);
        if (JSON.stringify(mem[k]) !== JSON.stringify(LAST_SEEN)) misses.push(`step ${k}: the memory holds ${JSON.stringify(mem[k])}, not the last seen point ${JSON.stringify(LAST_SEEN)}`);
      } else if (age[k] !== -1) misses.push(`step ${k}: the memory still answers age ${age[k]}, not none (−1)`);
    }
    expect(misses, `the point is kept through step ${LAST_KEPT} and gone from step ${CLEARED}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} 64 agents with 4 targets each under a cap of 32 casts a step test every pair at least once in any 8 steps, and no step asks more than 32`, () => {
    const frame = crowdFrame();
    expect(pairsOutOfSight(frame), 'every one of the 256 pairs is within radius and the cone').toEqual([]);
    const r = senseRun(binOf('show'), temp(), [], { crowd: { frames: [frame], cap: CAP, requests: true } }, CAP_STEPS, '64 agents and 4 targets under a cap of 32');
    const counts = r.item('crowd', 'count').map((v) => v[0]!);
    const reqs = r.item('crowd', 'req');
    const over = counts.flatMap((c, k) => (c > CAP ? [`step ${k} asks ${c}`] : []));
    expect(over, 'no step asks more than 32').toEqual([]);
    const asked = counts.map((c, k) => Array.from({ length: Math.min(c, CAP) }, (_, j) => pairOfRequest(reqs[k]!, j, frame)));
    const strays = asked.flatMap((ps, k) => (ps.includes(-1) ? [`step ${k} asks a ray from no agent to no target`] : []));
    expect(strays, 'every request is a ray from an agent\'s eye to a target').toEqual([]);
    const gaps: string[] = [];
    for (let k = 0; k + WINDOW <= CAP_STEPS; k++) {
      const met = new Set(asked.slice(k, k + WINDOW).flat());
      const missing = Array.from({ length: AGENTS * TARGETS }, (_, p) => p).filter((p) => !met.has(p));
      if (missing.length) gaps.push(`steps ${k}–${k + WINDOW - 1} never ask ${missing.length} pairs, first agent ${Math.floor(missing[0]! / TARGETS)} target ${missing[0]! % TARGETS}`);
    }
    expect(gaps, 'every pair is asked at least once in any 8 steps').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted library that asks all 256 in one step traps services, naming the count`, () => {
    const r = senseRun(binOf('show'), temp(), [], { crowd: { frames: [crowdFrame()], cap: CAP, plant: 'all' } }, 4, 'the planted library under a cap of 32', true);
    const traps = r.ran.traps.filter((t: JsonObject) => t['item'] === 'crowd').map((t) => ({ kind: t['kind'], service: t['service'], count: t['count'] }));
    expect(traps, 'one services trap naming physics.cast@1 and the count 256').toEqual([{ kind: 'services', service: CAST, count: AGENTS * TARGETS }]);
  }, TIMEOUT);
});
