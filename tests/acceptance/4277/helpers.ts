import { createHash } from 'node:crypto';
import register from '../../../packages/checks/playtest/index.ts';
import { runSeed } from '../../../packages/checks/playtest/run.ts';

export type Obj = { [key: string]: any };
export type Replica = (piece: string, run: Obj) => Promise<Obj>;
export interface Told { test: string; message: string }
export interface Result { outcome: string; testsRun: number; failures: Told[]; runs?: Obj[] }
export type Who = 'holder' | 'toucher';
export type Series = (path: string, step: number, at: { who: Who; seed: number; replay: boolean }) => number;

export const AC = {
  1: '#4277.43618125', 2: '#4277.6dcc53bf', 3: '#4277.850311b2', 4: '#4277.3e8b1ffc',
  5: '#4277.b6e5400a', 6: '#4277.24d6345b', 7: '#4277.49b562ee', 8: '#4277.f8988118',
} as const;

export const FLICKS = 705_600_000;
export const SEED = 4277;
export const IN_CUP = 'cup.in_cup';
export const MEASURE = 'cup.x';
export const GOAL = 'cup';
export const IFACE = { values: { in_cup: IN_CUP } };

const HAND = (who: Who): number => (who === 'holder' ? 1 : 2);
export const bot = (who: Who, extra: Obj = {}): Obj => ({ policy: { keys: { hand: [[0, HAND(who)]] } }, ...extra });
const whoOfBot = (b: Obj | undefined): Who => (b?.['policy']?.['keys']?.['hand']?.[0]?.[1] === 2 ? 'toucher' : 'holder');
const whoOfTrack = (track: Obj[]): Who => (track[0]?.['value'] === 2 ? 'toucher' : 'holder');

export const cupGoal = (hold?: unknown): Obj => ({ name: GOAL, when: 'in_cup', ...(hold === undefined ? {} : { hold }) });

export const playtest = (o: Obj = {}): Obj => ({
  piece: 'marble', bots: [bot('holder')], runs: 3, seed: SEED, span: { steps: 600 }, play: IFACE, goals: [cupGoal()], ...o,
});

export const touchedThenHeld = (step: number): number => ((step >= 100 && step <= 111) || step >= 300 ? 1 : 0);

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const stepsOf = (span: unknown, hz: number): number =>
  typeof span === 'number' ? Math.round(span * hz) : span && typeof span === 'object' ? Number((span as Obj)['steps']) : 120 * hz;

export interface Recorded { play: Replica; calls: Obj[] }

export function recorded(series: Series, o: { hz?: number; save?: number } = {}): Recorded {
  const hz = o.hz ?? 120;
  const calls: Obj[] = [];
  const play: Replica = async (_piece, run) => {
    calls.push(run);
    const steps = stepsOf(run['span'], hz);
    const seed = Number(run['seed']);
    const replay = Array.isArray(run['track']);
    const who = replay ? whoOfTrack(run['track'] as Obj[]) : whoOfBot(run['bot'] as Obj | undefined);
    const start = run['from'] ? (o.save ?? 0) : 0;
    const paths = Array.isArray(run['values']) ? (run['values'] as string[]) : [];
    return {
      steps, step: FLICKS / hz, track: sha(`track ${seed} ${who}`), entries: [{ control: 'hand', value: HAND(who), step: 0 }],
      values: Object.fromEntries(paths.map((path) => [path, Array.from({ length: steps }, (_, k) => [series(path, start + k, { who, seed, replay })])])),
      trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {},
      checkpoints: [{ step: start, hash: sha(`start ${seed} ${who}`) }], final: sha(`end ${seed} ${who}`), frames: [],
    };
  };
  return { play, calls };
}

export async function playtestCheck(play: Replica, input: Obj): Promise<Result> {
  let runner: ((spec: Obj) => Promise<Result>) | undefined;
  register({
    registerCheck: (kind: string, run: (spec: Obj) => Promise<Result>) => { if (kind === 'playtest') runner = run; },
    canvas: { play },
    source: { ask: async () => ({ status: null, body: '' }) },
  } as never);
  if (!runner) throw Error('the plug-in registers no check of kind playtest');
  return runner({ play: input });
}

export const runIndexOf = (seed: number, runs: number): number => Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).indexOf(seed);

export const brief = (r: Result): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 1500) || '(none)'}; runs: ${JSON.stringify((r.runs ?? []).map((x) => ({ test: x['test'], outcome: x['outcome'], goals: x['goals'] }))).slice(0, 1500)}`;

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const names = (text: string, word: string): boolean => new RegExp(`(^|[^0-9A-Za-z_])${escaped(word)}($|[^0-9A-Za-z_])`).test(text);

export interface Held { from_step: number; step: number }

export function reachWrong(r: Result, want: Held): string[] {
  const out: string[] = [];
  const runs = r.runs ?? [];
  if (!runs.length) out.push(`the result lists no run: ${brief(r)}`);
  for (const run of runs) {
    const o = run['outcome'] as Obj | undefined;
    const g = (run['goals'] as Obj | undefined)?.[GOAL] as Obj | undefined;
    const said = `${run['test']}: its outcome is ${o?.['kind']} at step ${o?.['step']}, and its record says ${GOAL} held from step ${g?.['from_step']} and was reached at step ${g?.['step']}`;
    if (o?.['kind'] !== 'reached' || o?.['step'] !== want.step) out.push(`${said}, not reached at step ${want.step}`);
    if (g?.['from_step'] !== want.from_step || g?.['step'] !== want.step) out.push(`${said}, not held from step ${want.from_step} and reached at step ${want.step}`);
  }
  return out;
}

export const failuresStarting = (r: Result, code: string): Told[] => r.failures.filter((f) => f.message.startsWith(code));
export const reachedRuns = (r: Result): Obj[] => (r.runs ?? []).filter((x) => (x['outcome'] as Obj | undefined)?.['kind'] === 'reached');
