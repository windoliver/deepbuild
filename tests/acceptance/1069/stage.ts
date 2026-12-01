import { expect } from 'vitest';
import { DOC, Pool, lockPlay, macOnly, openHub, pieceOf, playtestSpec, putPiece, runCheck, runSeed, shown, word, type Hub, type Obj, type Result } from '../556/helpers.ts';
import { CONTROLS, FLICKS, HERO, PAD, POS, RATE, RUNS, SEED, SPAN, STEP, STUCK, entriesOf, goalsOf, jumper, sideIface, type Course, type Put } from './fixtures.ts';
import { coursePiece, type PieceOf } from './helpers.ts';

export { lockPlay, macOnly, runSeed, shown, word, type Obj, type Result };

export interface Kept { piece: string | null; call: Obj; reply: Obj }
export interface Stage { pool: Pool; hub: Hub; plays: Kept[] }

async function opened(n: number, plant?: string): Promise<Stage> {
  const pool = await Pool.open(n, plant ? { plant } : {});
  const plays: Kept[] = [];
  const play = pool.play.bind(pool);
  pool.play = async (run: Obj, piece: string | null = null): Promise<Obj> => {
    const reply = await play(run, piece);
    const { piece: _body, assets: _assets, ...call } = run;
    plays.push({ piece, call, reply });
    return reply;
  };
  return { pool, plays, hub: await openHub(pool) };
}
let clean: Promise<Stage> | undefined;
export function stage(): Promise<Stage> {
  macOnly();
  return (clean ??= opened(2));
}
const plantedStages = new Map<string, Promise<Stage>>();
export async function planted(plant: string): Promise<Stage> {
  macOnly();
  if (!plantedStages.has(plant)) plantedStages.set(plant, opened(1, plant));
  try {
    return await plantedStages.get(plant)!;
  } catch (e) {
    return expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}

const docs = Object.values(DOC);
const kept = new Map<string, string>();
export function keep(o: PieceOf): string {
  const key = JSON.stringify([o.course.rows, o.course.form, o.pos ?? 'vec2', o.listFrom ?? 0, o.jumps ?? true]);
  const known = kept.get(key);
  if (known) return known;
  expect(kept.size, 'this suite keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(docs.length);
  const at = putPiece(docs[kept.size]!, coursePiece(o));
  kept.set(key, at);
  return at;
}

export const lockedSide = (c: Course): Promise<Obj> => lockPlay(sideIface(c));
export function courseInput(at: string, play: Obj, more: Obj = {}): Obj {
  const regions = Object.keys(play['side']['regions']);
  return { piece: at, bots: [jumper(0, regions)], runs: RUNS, seed: SEED, span: { steps: SPAN }, stuck: STUCK, goals: goalsOf(regions), play, ...more };
}
export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; run: Kept; replay: Kept | undefined }
export function runsOf(s: Stage, at: string, from: number, runs: number): RunPlay[] {
  const plays = s.plays.slice(from);
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => p.piece === at && p.call['seed'] === seed && p.call['bot'] && 'jumper' in p.call['bot'] && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    const replay = plays.find((p) => p.piece === at && p.call['seed'] === seed && !p.call['bot'] && Array.isArray(p.call['track']) && p.reply['ok'] === true);
    return run ? [{ i, seed, run, replay }] : [];
  });
}
export const stepped = (s: Stage, from: number): Kept[] => s.plays.slice(from).filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0);

export const botEntries = (reply: Obj): Obj[] => ((reply['entries'] as Obj[] | undefined) ?? []).filter((e) => e['writer'] === 'bot');
export const stepOfEntry = (e: Obj): number => Math.round(Number(e['t']) / STEP);
export const isPress = (e: Obj): boolean => e['control'] === PAD && typeof e['value']?.['action'] === 'number';
export const isStick = (e: Obj): boolean => e['control'] === PAD && e['value']?.['stick'] === 'left';
export const positions = (reply: Obj): number[][] => ((reply['values']?.[POS] as unknown[] | undefined) ?? []).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as number[]) : (v as number[])));
export const valuesAt = (reply: Obj, path: string): number[] => ((reply['values']?.[path] as unknown[] | undefined) ?? []).map((v) => Number(Array.isArray(v) ? v[0] : v));

const ACTION_NAMES = Object.keys((CONTROLS[PAD] as Obj)['actions']);
export function policyOf(entries: Obj[]): Obj {
  const keys = entries.map((e) => [Number(e['t']) / FLICKS, isStick(e) ? { stick: 'left', x: e['value']['x'], y: e['value']['y'] } : ACTION_NAMES[e['value']['action']]]);
  return { policy: { keys: { [PAD]: keys } } };
}
export async function ownPlay(s: Stage, at: string, run: Obj): Promise<Obj> {
  const reply = await s.pool.play({ ...run, piece: pieceOf(at) });
  expect(reply['ok'], `this suite's own play of ${at} answers ok: ${JSON.stringify(reply['error'] ?? reply).slice(0, 600)}`).toBe(true);
  return reply;
}
export const routePlay = (s: Stage, at: string, puts: readonly Put[], steps = SPAN): Promise<Obj> =>
  ownPlay(s, at, { seed: SEED, span: { steps }, track: entriesOf(puts, RATE, 'you'), values: [POS, `${HERO}.alive`], frames: [] });

export function refusedBeforeAnyRun(r: Result, s: Stage, from: number, what: string): string {
  expect(r.outcome, `${what} doesn't pass: ${shown(r)}`).not.toBe('passed');
  expect(r.testsRun, `${what} counts no run: ${shown(r)}`).toBe(0);
  expect(stepped(s, from).map((p) => p.call['seed']), `${what}: no replica call played a step`).toEqual([]);
  expect(r.failures.length, `${what} says why: ${shown(r)}`).toBeGreaterThan(0);
  return r.failures.map((f) => f.message).join(' | ');
}
export function goalMissed(r: Result, goal: string, what: string): string {
  const f = r.failures.find((x) => x.message.startsWith('playtest.goal_missed') && word(goal).test(x.message));
  expect(f, `${what} fails playtest.goal_missed, naming ${goal}: ${shown(r)}`).toBeDefined();
  return f!.message;
}
