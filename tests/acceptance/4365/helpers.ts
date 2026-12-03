import * as real from '../../../packages/checks/playtest/iface.ts';
import type { PlayIface } from '../../../packages/checks/playtest/iface.ts';
import { runPlaytest } from '../../../packages/checks/playtest/run.ts';
import type { Play, PlayAnswer } from '../../../packages/checks/playtest/types.ts';
import * as omitsSide from './fixtures/planted/declared-omits-side.ts';
import * as omitsSpace from './fixtures/planted/declared-omits-space.ts';

export const AC = { 1: 'AC1 #4365 lock', 2: 'AC2 #4365 range', 3: 'AC3 #4365 goal and rule', 4: 'AC4 #4365 planted' } as const;

export interface Iface {
  lockRefusal: (play: PlayIface) => string | undefined;
  ranged: (play: PlayIface) => { name: string; path: string; range: [number, number] }[];
  goalTest: (when: string, play: PlayIface | undefined) => { at: (values: Record<string, unknown[]>, k: number) => boolean };
  ruleTest: (rule: string, expression: string, play: PlayIface | undefined) => { over: (values: Record<string, unknown[]>) => { at: (k: number) => boolean } };
}
export const REAL: Iface = real as unknown as Iface;
export const PLANTED = { 'omits-side': omitsSide as unknown as Iface, 'omits-space': omitsSpace as unknown as Iface } as const;

export type Form = 'side' | 'space';
const FIELDS: Record<Form, Record<string, unknown>> = {
  side: { pos: 'h.pos', facing: 'h.facing', alive: 'h.alive', side: 'h.side', hp: 'h.hp' },
  space: { pos: 'u.pos', yaw: 'u.yaw', alive: 'u.alive', side: 'u.side', hp: 'u.hp' },
};
export const hpPath = (form: Form): string => (form === 'side' ? 'h.hp' : 'u.hp');

export function formPlay(form: Form, units: Record<string, unknown> = {}): PlayIface {
  const body = form === 'side' ? { body: { w: 1, h: 1 }, run: 1, jump: 1, level: 'level' } : {};
  return { [form]: { units: { ...FIELDS[form], ...units }, ...body } } as PlayIface;
}

export const bogusHp = (form: Form): PlayIface => formPlay(form, { hp: { name: hpPath(form), unit: 'bogus' } });
export const upsideDownHp = (form: Form): PlayIface => formPlay(form, { hp: { name: hpPath(form), range: [10, 0] } });
export const bogusYaw: PlayIface = formPlay('space', { yaw: { name: 'u.yaw', unit: 'bogus' } });
export const rangedHp = (form: Form): PlayIface => formPlay(form, { hp: { name: hpPath(form), range: [0, 100] } });

export function lockProblems(m: Iface): string[] {
  const problems: string[] = [];
  const cases: [string, PlayIface, string][] = [
    ['side hp unit bogus', bogusHp('side'), 'hp'],
    ['side hp range [10, 0]', upsideDownHp('side'), 'hp'],
    ['space hp unit bogus', bogusHp('space'), 'hp'],
    ['space hp range [10, 0]', upsideDownHp('space'), 'hp'],
    ['space yaw unit bogus', bogusYaw, 'yaw'],
  ];
  for (const [what, play, name] of cases) {
    const got = m.lockRefusal(play);
    if (got === undefined || !new RegExp(`\\b${name}\\b`).test(got)) problems.push(`lockRefusal of ${what} returns ${JSON.stringify(got)}, not a refusal naming ${name}`);
  }
  for (const form of ['side', 'space'] as const) {
    const got = m.lockRefusal(rangedHp(form));
    if (got !== undefined) problems.push(`lockRefusal of a ${form} interface with hp ranged [0, 100] returns ${JSON.stringify(got)}, not undefined`);
  }
  return problems;
}

export function rangedProblems(m: Iface): string[] {
  return (['side', 'space'] as const).flatMap((form) => {
    const got = m.ranged(rangedHp(form));
    const same = got.length === 1 && got[0]!.name === 'hp' && got[0]!.path === hpPath(form) && got[0]!.range[0] === 0 && got[0]!.range[1] === 100;
    return same ? [] : [`ranged of a ${form} interface with hp ranged [0, 100] returns ${JSON.stringify(got)}, not hp at ${hpPath(form)} in [0, 100]`];
  });
}

export function goalRuleProblems(m: Iface): string[] {
  const problems: string[] = [];
  for (const form of ['side', 'space'] as const) {
    const play = formPlay(form, { self: 1 });
    const alive = form === 'side' ? 'h.alive' : 'u.alive';
    try {
      const goal = m.goalTest('hp >= 50', play);
      const values = { [hpPath(form)]: [[10, 60], [60, 10]] };
      const got = [goal.at(values, 0), goal.at(values, 1)];
      if (got[0] !== true || got[1] !== false) problems.push(`goalTest("hp >= 50") on a ${form} interface with self 1 reads ${got.join(' then ')}, not true then false`);
    } catch (e) {
      problems.push(`goalTest("hp >= 50") on a ${form} interface throws ${(e as Error).message}`);
    }
    try {
      const rule = m.ruleTest('stay_alive', 'alive', play).over({ [alive]: [[0, 1], [1, 0]] });
      const got = [rule.at(0), rule.at(1)];
      if (got[0] !== true || got[1] !== false) problems.push(`ruleTest("stay_alive", "alive") on a ${form} interface with self 1 reads ${got.join(' then ')}, not true then false`);
    } catch (e) {
      problems.push(`ruleTest("stay_alive", "alive") on a ${form} interface throws ${(e as Error).message}`);
    }
  }
  return problems;
}

export const JUDGES = { lock: lockProblems, ranged: rangedProblems, goalRule: goalRuleProblems } as const;

export function answerOf(values: Record<string, unknown[]>): PlayAnswer {
  const steps = Math.max(...Object.values(values).map((list) => list.length));
  return {
    steps, step: 11_760_000, track: 'track', entries: [], values, trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {},
    checkpoints: [{ step: 0, hash: 'start' }], final: 'final', frames: [],
  };
}

export type Result = Awaited<ReturnType<typeof runPlaytest>>;

export async function playtestOf(play: PlayIface, values: Record<string, unknown[]>): Promise<Result> {
  const steps = Math.max(...Object.values(values).map((list) => list.length));
  const replica: Play = async () => answerOf(values);
  return runPlaytest({ piece: 'iface@1', bots: [{ policy: {} }], runs: 1, seed: 7, span: { steps }, play }, replica);
}

export const outOfRangeMessages = (result: Result): string[] => result.failures.map((f) => f.message).filter((m) => m.startsWith('play.out_of_range'));
export const allMessages = (result: Result): string => result.failures.map((f) => f.message).join('\n');
