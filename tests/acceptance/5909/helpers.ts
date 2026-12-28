import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { DOC, Pool, canon, openHub, playtestSpec, putPiece, runSeed, show, type CheckResult, type Hub, type Obj } from '../555/helpers.ts';
import { DESCENDER, crawlerInput, crawlerPiece, crawlerPlay, crawlerProgram } from '../555/programs.ts';
import { tempDir } from '../184/helpers.ts';

export { DOC, Pool, canon, openHub, putPiece, runSeed, show, type CheckResult, type Hub, type Obj };
export { macOnly, shown } from '../555/helpers.ts';

export const AC = {
  1: '#5909.055b3470', 2: '#5909.a2eab22a', 3: '#5909.22129ae4', 4: '#5909.8db814c2',
  5: '#5909.4ae67bf0', 6: '#5909.6d7e240a', 7: '#5909.41915980',
} as const;

export const TIMEOUT = 5_400_000;
export const LOCKED_SEED = 555;
export const HELD_OUT_SEED = 5_909_005_909;
export const LOCKED_RUNS = 20;
export const HELD_OUT_RUNS = 20;

export interface HeldOut { bot: number; seed: number; track: string; outcome: Obj; replay: string; counted: boolean }
export type Result = CheckResult & { runs?: Obj[]; held_out?: HeldOut[] };

export const seedsOf = (seed: number, n: number): number[] => Array.from({ length: n }, (_, i) => runSeed(seed, i));
export const heldOutRun = (bot: number, i: number): string => `bot ${bot} held-out run ${i}`;

export async function runCheck(hub: Hub, spec: Obj, heldOut?: number): Promise<Result> {
  const ctx = { checkout: tempDir('checkout5909'), deadline: 3_600_000, ...(heldOut === undefined ? {} : { held_out: heldOut }) };
  return (await hub.host['runCheck']('playtest', spec, ctx)) as Result;
}
export const sessionRun = (hub: Hub, input: Obj): Promise<Result> => runCheck(hub, playtestSpec(input));
export const gateRun = (hub: Hub, input: Obj): Promise<Result> => runCheck(hub, playtestSpec(input), HELD_OUT_SEED);

export function heldOutOf(r: Result, bots: number, each: number = HELD_OUT_RUNS): HeldOut[] {
  expect(Array.isArray(r.held_out), `the gate's result lists its held-out runs in held_out: ${show(Object.keys(r))}`).toBe(true);
  const list = r.held_out!;
  const wanted = Array.from({ length: bots }, (_, bot) => seedsOf(HELD_OUT_SEED, each).map((seed) => ({ bot, seed }))).flat();
  expect(list.map(({ bot, seed }) => ({ bot, seed })), 'held_out lists each bot\'s held-out runs in order, by the seed each played').toEqual(wanted);
  return list;
}

export const CRAWLER_STEPS = 1200;
export const DEEP = { name: 'deep', when: 'depth >= 2' };
export const cleanCrawler = (): string => putPiece(DOC.crawler, crawlerPiece(crawlerProgram('clean'), 'clean'));
export const crawlerPlaytest = (piece: string, o: Obj = {}): Obj =>
  crawlerInput(piece, crawlerPlay(), [DESCENDER], { goals: [DEEP], span: { steps: CRAWLER_STEPS }, ...o });

const digest = (text: string): string => createHash('sha256').update(text).digest('hex');
const SCRIPTED_STEPS = 6;
const REACHED_AT = 3;

export interface Scripted { pool: Pool; calls: Obj[] }
export function scriptedReplica(reaches: (seed: number) => boolean): Scripted {
  const calls: Obj[] = [];
  const hub = async (call: Obj): Promise<Obj> => {
    calls.push(call);
    const seed = call['seed'] as number;
    const steps = Math.min(Number((call['span'] as Obj | undefined)?.['steps'] ?? SCRIPTED_STEPS), SCRIPTED_STEPS);
    const won = Array.from({ length: steps }, (_, k) => (reaches(seed) && k >= REACHED_AT ? 1 : 0));
    return {
      ok: true, steps, step: 705_600_000 / 60, track: digest(`track ${seed}`), entries: [{ control: 'arrow', value: 1, writer: 'bot' }],
      values: Object.fromEntries(((call['values'] ?? []) as string[]).map((p) => [p, p === 'band.won' ? won : []])),
      trap: null, bot_trap: null, step_times: won.map(() => 0.1), fuel: {}, ceilings: {},
      checkpoints: [{ step: 0, hash: digest(`state ${seed}`) }], final: digest(`final ${seed}`),
      frames: ((call['frames'] ?? []) as number[]).map((step) => ({ step, sha256: digest(`frame ${seed} ${step}`) })),
    };
  };
  return { pool: { hub } as unknown as Pool, calls };
}
export const BAND: [number, number] = [0.3, 0.95];
export const bandPlaytest = (o: Obj = {}): Obj => ({
  piece: putPiece(DOC.crawler, {}), play: { values: { won: 'band.won' } },
  bots: [{ policy: { pick: { arrow: { from: [1, 2, 3, 4], every: 0.25 } } }, share: { won: BAND } }],
  runs: LOCKED_RUNS, seed: LOCKED_SEED, span: { steps: SCRIPTED_STEPS }, goals: [{ name: 'won', when: 'won' }], frames: { every: 0 }, ...o,
});

export async function mustFail(judge: () => unknown): Promise<string> {
  try {
    await judge();
  } catch (error) {
    return (error as Error).message;
  }
  throw Error('the judge passed the planted wrong program');
}
