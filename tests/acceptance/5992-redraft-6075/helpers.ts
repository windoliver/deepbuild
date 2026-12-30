import { expect } from 'vitest';
import { MAZE_DOC, STEP_60, openHub, openPool, playtestSpec, show, shown, word, type CheckResult, type Hub, type Obj } from '../4285/helpers.ts';
import { runSeed, tempDir, type Pool } from '../184/helpers.ts';
import { inBox, type V3 } from './course.ts';
import { LINE, PAD, PATH, SEED, documentOf, playOf, type Fixture } from './craft.ts';

export { shown, word, type Obj };

export const TIMEOUT = 5_400_000;
export const RUNS = 20;
export const COURSE_SPAN = 150;
export const WANDER = 0.5;
export const COURSE_GOAL = 'the_course';
const DEADLINE = 3_600_000;
const PIECE = `${MAZE_DOC}@1`;

export interface Stage { fixture: Fixture; pool: Pool; hub: Hub }
export type Result = CheckResult & { runs?: Obj[] };

export async function stageOf(fixture: Fixture, plant?: string): Promise<Stage> {
  const document = documentOf(fixture);
  const pool = await openPool(plant);
  const hub = await openHub(['playtest'], async (c: Obj): Promise<Obj> => {
    const { call: _call, piece: _piece, ...run } = c;
    return pool.play({ ...run, document }, PIECE);
  });
  return { fixture, pool, hub };
}

export const pilot = (params: Obj = {}, more: Obj = {}): Obj => ({ pilot: { line: LINE, ...params }, ...more });

export interface Flight { bots: Obj[]; laps: number; runs: number; span: number; goal?: string }
export async function playtest(s: Stage, { bots, laps, runs, span, goal = COURSE_GOAL }: Flight): Promise<Result> {
  const input = {
    piece: PIECE, play: playOf(s.fixture), bots, runs, seed: SEED, span, piece_seed: 'own', frames: { every: 0 },
    goals: [{ name: goal, when: { gates: Object.keys(s.fixture.gates), laps }, each: true }],
  };
  return (await s.hub.host['runCheck']('playtest', playtestSpec('playtest', input), { checkout: tempDir('checkout5992'), deadline: DEADLINE })) as Result;
}

const only = (v: unknown): unknown => (Array.isArray(v) && v.length === 1 ? v[0] : v);
export const listOf = <T>(reply: Obj, path: string): T[] => ((reply['values']?.[path] as unknown[] | undefined) ?? []).map((v) => only(v) as T);

export async function fly(pool: Pool, fixture: Fixture, bot: Obj, span: number, seed = runSeed(SEED, 0)): Promise<Obj> {
  const reply = await pool.play({
    document: documentOf(fixture), seed, piece_seed: 'own', span, bot, play: playOf(fixture),
    values: [PATH.pos, PATH.rot, PATH.speed], frames: [],
  }, PIECE);
  expect(reply['ok'], `the replica flies ${fixture.name}: ${show(reply)}`).toBe(true);
  expect(listOf(reply, PATH.pos).length, `the replica returns ${fixture.name}'s position at each step`).toBeGreaterThan(0);
  return reply;
}

export function distanceFlown(reply: Obj): number {
  const flown = listOf<V3>(reply, PATH.pos);
  return flown.reduce((sum, p, k) => {
    const before = flown[Math.max(0, k - 1)]!;
    return sum + Math.hypot(p[0] - before[0], p[1] - before[1], p[2] - before[2]);
  }, 0);
}

export function finishesEveryRun(result: Result, runs: number): void {
  expect(result.outcome, `every run finishes the course: ${shown(result)}`).toBe('passed');
  expect(result.testsRun, 'testsRun counts the runs').toBe(runs);
}

export function missesGate(s: Stage, result: Result, gate: string): void {
  expect(result.outcome, `the run that misses ${gate} fails: ${shown(result)}`).toBe('failed');
  const missed = result.failures.find((f) => f.message.includes('playtest.goal_missed'));
  expect(missed, `the check fails playtest.goal_missed: ${shown(result)}`).toBeDefined();
  expect(missed!.message, 'the failure names the goal').toMatch(word(COURSE_GOAL));
  expect(missed!.message, 'the failure names the missed gate').toMatch(word(gate));
  const flown = s.pool.log.filter((p) => p.call['bot']).flatMap((p) => listOf<V3>(p.reply, PATH.pos));
  const enters = (name: string): boolean => flown.some((p) => inBox(p, s.fixture.gates[name]!));
  const gates = Object.keys(s.fixture.gates);
  for (const earlier of gates.slice(0, gates.indexOf(gate))) expect(enters(earlier), `the unit flies through ${earlier} on its way to ${gate}`).toBe(true);
  expect(enters(gate), `the unit never enters ${gate}`).toBe(false);
}

export interface StickEntry { step: number; x: number }
export const stickEntries = (reply: Obj, side: 'left' | 'right'): StickEntry[] =>
  (reply['entries'] as Obj[])
    .filter((e) => e['control'] === PAD && e['value']?.['stick'] === side)
    .map((e) => ({ step: Math.round(Number(e['t']) / STEP_60), x: Number(e['value']['x']) }));

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}
