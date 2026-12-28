import * as real from '../../../packages/checks/playtest/iface.ts';
import type { PlayIface } from '../../../packages/checks/playtest/iface.ts';
import { rulesRead, type Broken } from '../../../packages/checks/playtest/judge.ts';
import { runPlaytest } from '../../../packages/checks/playtest/run.ts';
import type { Play, PlayAnswer } from '../../../packages/checks/playtest/types.ts';
import * as rangeSkipsNan from './fixtures/planted/range-skips-nan.ts';
import * as nonzeroCountsNan from './fixtures/planted/nonzero-counts-nan.ts';

export const AC = {
  1: 'AC1 #4354.4a0bbc35', 2: 'AC2 #4354.b96ad82c', 3: 'AC3 #4354.90e7c21b', 4: 'AC4 #4354.c5319f60', 5: 'AC5 #4354.6140bf10',
} as const;

export type Iface = Pick<typeof real, 'outOfRange' | 'goalTest' | 'ruleTest'>;
export const REAL: Iface = real;
export const PLANTED = { 'range-skips-nan': rangeSkipsNan as Iface, 'nonzero-counts-nan': nonzeroCountsNan as Iface } as const;
export type PlantedName = keyof typeof PLANTED;

export const NAMES: PlayIface = { values: { score: 'score', denom: 'denom', hp: 'hp', key: 'key', door: 'door' } };
const show = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));

export function answerOf(values: Record<string, unknown[]>): PlayAnswer {
  const steps = Math.max(...Object.values(values).map((list) => list.length));
  return {
    steps, step: 11_760_000, track: 'track', entries: [], values, trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {},
    checkpoints: [{ step: 0, hash: 'start' }], final: 'final', frames: [],
  };
}

export const replicaAnswering = (values: Record<string, unknown[]>): Play => async () => answerOf(values);

export async function rangedPlaytest(values: unknown[]): Promise<Awaited<ReturnType<typeof runPlaytest>>> {
  const play: PlayIface = { values: { score: { name: 'score', range: [0, 100] } } };
  return runPlaytest({ piece: 'nan@1', bots: [{ policy: {} }], runs: 1, seed: 7, span: { steps: values.length }, play }, replicaAnswering({ score: values }));
}

export function rangeProblems(m: Iface): string[] {
  const problems: string[] = [];
  const cases: [unknown[], string, { step: number; row: number; value: number }][] = [
    [[NaN], 'outOfRange([NaN], [0, 100])', { step: 0, row: 0, value: NaN }],
    [[[50, NaN]], 'outOfRange([[50, NaN]], [0, 100])', { step: 0, row: 1, value: NaN }],
  ];
  for (const [values, call, want] of cases) {
    const got = m.outOfRange(values, [0, 100]);
    if (!(got && got.step === want.step && got.row === want.row && Number.isNaN(got.value))) problems.push(`${call} returns ${show(got)}, not ${show(want)}`);
  }
  const inside = m.outOfRange([[50, 20], 0, 100], [0, 100]);
  if (inside !== undefined) problems.push(`outOfRange([[50, 20], 0, 100], [0, 100]) returns ${show(inside)}, not undefined`);
  return problems;
}

export function goalProblems(m: Iface): string[] {
  const problems: string[] = [];
  const cases: [string, Record<string, unknown[]>, string][] = [
    ['score', { score: [NaN, 5] }, 'score = NaN'],
    ['score / denom', { score: [0, 6], denom: [0, 3] }, 'score / denom = 0 / 0'],
    ['sqrt(hp)', { hp: [-1, 4] }, 'hp = -1'],
  ];
  for (const [when, values, at] of cases) {
    const goal = m.goalTest(when, NAMES);
    const onNan = goal.at(values, 0);
    const onTrue = goal.at(values, 1);
    if (onNan !== false) problems.push(`goalTest(${show(when)}) on ${at} evaluates ${show(onNan)}, not false`);
    if (onTrue !== true) problems.push(`goalTest(${show(when)}) on a finite nonzero value at step 1 evaluates ${show(onTrue)}, not true`);
  }
  return problems;
}

export const HP = [4, 2, NaN, NaN, 1];

export function alwaysBroken(m: Iface, when: string): Broken[] {
  const rules = { always: [{ name: 'alive', when: m.ruleTest('alive', when, NAMES) }], order: [] };
  return rulesRead(answerOf({ hp: HP }), rules).broken;
}

export function alwaysProblems(m: Iface): string[] {
  const want: Broken[] = [{ code: 'playtest.always', rule: 'alive', step: 2, values: { hp: NaN } }];
  return ['hp', 'hp != 0'].flatMap((when) => {
    const got = alwaysBroken(m, when);
    const same = got.length === 1 && got[0]!.code === 'playtest.always' && got[0]!.rule === 'alive' && got[0]!.step === 2
      && Object.keys(got[0]!.values).join() === 'hp' && Number.isNaN(got[0]!.values['hp']);
    return same ? [] : [`always when ${show(when)} over hp ${show(HP)} breaks ${show(got)}, not ${show(want)}`];
  });
}

export function orderRead(m: Iface, key: unknown[]): { broken: Broken[]; happened: Set<string> } {
  const rules = { always: [], order: [{ name: 'key-before-door', first: m.ruleTest('key-before-door', 'key', NAMES), then: m.ruleTest('key-before-door', 'door', NAMES) }] };
  return rulesRead(answerOf({ key, door: [0, 0, 0, 1] }), rules);
}

export function orderProblems(m: Iface): string[] {
  const problems: string[] = [];
  const nan = orderRead(m, [NaN, NaN, 0, 0]);
  const want = [{ code: 'playtest.order', rule: 'key-before-door', step: 3, values: { key: 0, door: 1 } }];
  if (show(nan.broken) !== show(want)) problems.push(`order with key NaN at steps 0 and 1 and door true at step 3 breaks ${show(nan.broken)}, not ${show(want)}`);
  const held = orderRead(m, [0, 1, 0, 0]);
  if (held.broken.length || !held.happened.has('key-before-door')) problems.push(`order with key 1 at step 1 and door true at step 3 breaks ${show(held.broken)} and happened ${show([...held.happened])}, not none and the rule`);
  return problems;
}

export const JUDGES = { range: rangeProblems, goal: goalProblems, always: alwaysProblems, order: orderProblems } as const;
export type Judge = (m: Iface) => string[];
