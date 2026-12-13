import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, useBuilds, useTemp } from '../213/helpers.ts';
import { logicBin, prebuild } from '../190/helpers.ts';
import { AC } from '../1805/helpers.ts';
import { senseRun, type SenseRun } from '../1805/senses.ts';
import type { Agent, SenseFrame } from '../1805/programs.ts';
import type { V3 } from '../1805/sight.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();

const ID = AC[5];
const CAST = 'physics.cast@1';
const CAP = 32;
const LOST_AT = 600;
const MAX_AGE = 180;
const RESTING: V3 = [6.5, 1, 0.25];
const GONE: V3 = [30, 1, 0];
const WATCHER: V3 = [0, 1, 0];
const REQUEST_WORDS = 20;

function lossFrames(): SenseFrame[] {
  const frames: SenseFrame[] = [];
  for (let k = 0; k <= LOST_AT; k++) {
    const target: V3 = k < 500 ? [4 + 0.005 * k, 1, 0] : k < LOST_AT ? RESTING : GONE;
    const facing: V3 = k < LOST_AT - 1 ? [1, 0, 0] : [-1, 0, 0];
    frames.push({ agents: [{ pos: WATCHER, facing }], targets: [target] });
  }
  return frames;
}

const CROWD_TARGETS: V3[] = [[5, 1, -0.3], [5, 1, -0.1], [5, 1, 0.1], [5, 1, 0.3]];
const crowdAgents = (): Agent[] => Array.from({ length: 64 }, (_, a) => ({ pos: [0, 0.65 + 0.1 * Math.floor(a / 8), -0.35 + 0.1 * (a % 8)] as V3, facing: [1, 0, 0] as V3 }));
const crowdFrames = (): SenseFrame[] => [{ agents: crowdAgents(), targets: CROWD_TARGETS }];

const near = (a: readonly number[], b: readonly number[], tol: number): boolean => a.every((v, i) => Math.abs(v - b[i]!) <= tol);

function pairsAsked(words: readonly number[], count: number, agents: Agent[], targets: V3[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const w = words.slice(REQUEST_WORDS * i, REQUEST_WORDS * (i + 1));
    const max = w[2]!, from = w.slice(3, 6), dir = w.slice(6, 9);
    const end = from.map((v, j) => v + dir[j]! * max);
    const a = agents.findIndex((x) => near(x.pos, from, 1e-9));
    const t = targets.findIndex((x) => near(x, end, 1e-6));
    out.push(a < 0 || t < 0 ? -1 : a * targets.length + t);
  }
  return out;
}

const firstOf = (r: SenseRun, id: string, name: string): number[] => r.item(id, name).map((v) => v[0]!);

describe(`${ID} behave.sense remembers a lost target for max_age steps and shares a cap of casts a step across every pair`, () => {
  it(`${ID} a target lost at step 600 with max_age 180 keeps its last seen point through step 779, aged from step 600, and has none at step 780`, () => {
    const steps = 801;
    const r = senseRun(binOf('show'), temp(), [], { lost: { frames: lossFrames(), cap: CAP } }, steps, 'a target lost at step 600');
    const seen = firstOf(r, 'lost', 'seen');
    expect([seen[LOST_AT - 1], seen[LOST_AT]], 'seen at step 599 and not at step 600: the target is lost at step 600').toEqual([1, 0]);
    const age = firstOf(r, 'lost', 'age');
    const mem = r.item('lost', 'mem');
    const misses: string[] = [];
    for (let k = LOST_AT; k < steps; k++) {
      const kept = k < LOST_AT + MAX_AGE;
      if (kept && age[k] !== k - LOST_AT) misses.push(`step ${k}: age ${age[k]}, not ${k - LOST_AT}`);
      if (kept && !near(mem[k]!.slice(0, 3), RESTING, 1e-9)) misses.push(`step ${k}: last seen point ${mem[k]!.slice(0, 3).join(', ')}, not ${RESTING.join(', ')}`);
      if (!kept && age[k] !== -1) misses.push(`step ${k}: age ${age[k]}, not -1 (no memory)`);
    }
    expect(misses, 'the memory holds the last seen point through step 779 and none from step 780').toEqual([]);
  }, TIMEOUT);

  it(`${ID} 64 agents with 4 targets each under a cap of 32 cast a step test for every pair at least once in any 8 steps, and no step asks more than 32`, () => {
    const steps = 40;
    const frames = crowdFrames();
    const agents = frames[0]!.agents, targets = frames[0]!.targets;
    const r = senseRun(binOf('show'), temp(), [], { crowd: { frames, cap: CAP, requests: true } }, steps, '64 agents, 4 targets, cap 32');
    const count = firstOf(r, 'crowd', 'count');
    const asked = firstOf(r, 'crowd', 'asked');
    const req = r.item('crowd', 'req');
    const over = count.flatMap((n, k) => (n > CAP || asked[k]! > CAP ? [`step ${k}: ${n} requests (sense_step says ${asked[k]})`] : []));
    expect(over, 'no step asks more than 32').toEqual([]);
    const perStep = count.map((n, k) => pairsAsked(req[k]!, n, agents, targets));
    const strays = perStep.flatMap((ps, k) => ps.flatMap((p, i) => (p < 0 ? [`step ${k}: request ${i} is not a ray from an agent's eye to a target`] : [])));
    expect(strays, 'every request is a ray from one agent to one of its targets').toEqual([]);
    const gaps: string[] = [];
    for (let k = 0; k + 8 <= steps; k++) {
      const cast = new Set(perStep.slice(k, k + 8).flat());
      const missing = Array.from({ length: 256 }, (_, p) => p).filter((p) => !cast.has(p));
      if (missing.length) gaps.push(`steps ${k}–${k + 7}: ${missing.length} pairs never cast, first agent ${Math.floor(missing[0]! / 4)} target ${missing[0]! % 4}`);
    }
    expect(gaps, 'every one of the 256 pairs is cast at least once in any 8 steps').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted library that asks all 256 pairs in one step under a cap of 32 traps services, naming physics.cast@1 and the count 256`, () => {
    const r = senseRun(binOf('show'), temp(), [], { crowd: { frames: crowdFrames(), cap: CAP, plant: 'all' } }, 10, 'sense_asks_all under a cap of 32', true);
    const traps = r.ran.traps.filter((t) => t['item'] === 'crowd').map((t) => ({ kind: t['kind'], service: t['service'], count: t['count'] }));
    expect(traps, 'one services trap naming the service and the count of 256').toEqual([{ kind: 'services', service: CAST, count: 256 }]);
  }, TIMEOUT);
});
