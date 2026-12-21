import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show as show190, str, type JsonObject } from '../190/helpers.ts';
import { assemble } from '../939/wat.ts';
import { DOC, Pool, lockPlay, macOnly, openHub, playtestSpec, runCheck, runSeed, shown, word, type Hub, type Obj, type Result } from '../556/helpers.ts';
import {
  BANK, CONTROLS, CRAFT, CRATE, GATE_NAMES, LINE, PAD, POS, R, RATE, SEED, STRAIGHT, crateItem, curveItem, kartWorld, lineOf, rowsOf,
  type Box3, type Course, type Kind, type Start, type V3,
} from './fixtures.ts';
import { ASSETS_AT, OWN_AT, craftProgram, probeText, WRITES_AT, type Slot } from './programs.ts';

export { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
export { lockPlay, macOnly, runSeed, shown, word, type Obj, type Result };

export const PILOT_PLANTS = {
  worldAxes: 'pilot-world-axes', ignoresCurvature: 'pilot-ignores-curvature', wingsLevel: 'pilot-wings-level', ignoresTurnUse: 'pilot-ignores-turn-use',
} as const;
export const REPLAY_PLANT = 'drops-first-bot-entry';

const WRITES: JsonObject = {
  pos: { type: 'vec3' }, rot: { type: 'quat' }, speed: { type: 'f64' }, bank: { type: 'f64' }, alive: { type: 'i32' },
  rows: { type: 'i32', count: 12 }, count: { type: 'i32' },
};
const READS = [PAD];

interface Layout { writes: Record<string, Slot>; pad: number }
let layout: Layout | undefined;
function layoutOf(): Layout {
  if (layout) return layout;
  const probe = assemble('probe5992', probeText());
  const p: JsonObject = {
    seed: SEED, controls: CONTROLS,
    items: { [CRAFT]: { kind: 'logic@1', params: { program: probe.sha, writes: WRITES, reads: READS, step_rate: RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe: ${show190(reply)}`).toBe(true);
  const l = obj(obj(obj(reply!['items'], 'items')[CRAFT], `items.${CRAFT}`)['layout'], 'the probe\'s layout');
  const entries = arr(l['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const pad = entries.find((x) => x.region === 'reads' && x.name === PAD);
  if (!pad) throw Error(`the probe's layout has no reads entry ${PAD}: ${JSON.stringify(entries)}`);
  expect(pad.offset + pad.size, 'the reads end before the program\'s own state').toBeLessThanOrEqual(OWN_AT);
  const writes = Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }]));
  expect([writes['pos']?.size, writes['rot']?.size], 'pos is three f64 and rot four').toEqual([24, 32]);
  expect(Math.max(...Object.values(writes).map((x) => x.at + x.size)), 'the writes end before the assets').toBeLessThanOrEqual(ASSETS_AT);
  layout = { writes, pad: pad.offset };
  return layout;
}

export interface PieceOf { kind: Kind; course: Course; start: Start; pitchBlind?: boolean; crate?: boolean; kart?: boolean }
export function craftDocument(o: PieceOf): { document: JsonObject; assets: JsonObject } {
  const l = layoutOf();
  const line = lineOf(o.course);
  const text = craftProgram({ kind: o.kind, start: o.start, writes: l.writes, pad: l.pad, rows: rowsOf(o.kind), pitchBlind: o.pitchBlind ?? false, line });
  const program = assemble(`craft5992_${o.kind}_${o.course}_${o.pitchBlind ? 'blind' : 'pitches'}`, text);
  const document: JsonObject = {
    seed: SEED, controls: CONTROLS,
    ...(o.kart ? { worlds: { track: kartWorld() } } : {}),
    items: {
      [CRAFT]: { kind: 'logic@1', params: { program: program.sha, writes: WRITES, reads: READS, step_rate: RATE, budget: { memory: 16 } } },
      [LINE]: curveItem(line),
      ...(o.crate ? { [CRATE]: crateItem() } : {}),
    },
  };
  return { document, assets: { [program.sha]: program.b64 } };
}

export interface Kept { piece: string | null; call: Obj; reply: Obj }
export interface Stage { pool: Pool; hub: Hub; plays: Kept[] }
const documents = new Map<string, { document: JsonObject; assets: JsonObject }>();
async function opened(n: number, plant?: string): Promise<Stage> {
  const pool = await Pool.open(n, plant ? { plant } : {});
  const plays: Kept[] = [];
  const play = async (run: Obj, piece: string | null): Promise<Obj> => {
    const reply = await pool.play(run, piece);
    const { document: _d, assets: _a, ...call } = run;
    plays.push({ piece, call, reply });
    return reply;
  };
  const hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const body = documents.get(String(piece));
    if (!body) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    return play({ ...run, document: body.document, assets: body.assets }, String(piece));
  };
  return { pool, plays, hub: await openHub({ hub } as unknown as Pool) };
}
let clean: Promise<Stage> | undefined;
export function stage(): Promise<Stage> {
  macOnly();
  return (clean ??= opened(2));
}
const plantedStages = new Map<string, Promise<Stage>>();
export async function planted(plant: string): Promise<Stage> {
  macOnly();
  if (!plantedStages.has(plant)) plantedStages.set(plant, opened(2, plant));
  try {
    return await plantedStages.get(plant)!;
  } catch (e) {
    return expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}

const docs = Object.values(DOC);
const keys = new Map<string, string>();
export function keep(o: PieceOf): string {
  const key = JSON.stringify(o);
  const known = keys.get(key);
  if (known) return known;
  expect(keys.size, 'this file keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(docs.length);
  const at = `${docs[keys.size]!}@1`;
  documents.set(at, craftDocument(o));
  keys.set(key, at);
  return at;
}

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; run: Kept; replay: Kept | undefined }
export function runsOf(s: Stage, at: string, from: number, runs: number, turnUse?: number): RunPlay[] {
  const plays = s.plays.slice(from);
  const bot = (p: Kept): Obj | undefined => p.call['bot'] as Obj | undefined;
  const ours = (p: Kept): boolean => !!bot(p) && 'pilot' in bot(p)! && (turnUse === undefined || bot(p)!['pilot']['turn_use'] === turnUse);
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => p.piece === at && p.call['seed'] === seed && ours(p) && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    const replay = plays.find((p) => p.piece === at && p.call['seed'] === seed && !bot(p) && Array.isArray(p.call['track']) && p.reply['ok'] === true);
    return run ? [{ i, seed, run, replay }] : [];
  });
}
export const stepped = (s: Stage, from: number): Kept[] => s.plays.slice(from).filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0);

export const botEntries = (reply: Obj): Obj[] => ((reply['entries'] as Obj[] | undefined) ?? []).filter((e) => e['writer'] === 'bot');
const stickOf = (stick: 'left' | 'right') => (e: Obj): boolean => e['control'] === PAD && e['value']?.['stick'] === stick;
export const firstStick = (reply: Obj, stick: 'left' | 'right'): number | null => {
  const e = botEntries(reply).find(stickOf(stick));
  return e ? Number(e['value']['x']) : null;
};
export const positions = (reply: Obj): V3[] => ((reply['values']?.[POS] as unknown[] | undefined) ?? []).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as V3) : (v as V3)));
export const banks = (reply: Obj): number[] => ((reply['values']?.[BANK] as unknown[] | undefined) ?? []).map((v) => Number(Array.isArray(v) ? v[0] : v));

export function refusedBeforeAnyRun(r: Result, s: Stage, from: number, what: string): string {
  expect(r.outcome, `${what} doesn't pass: ${shown(r)}`).not.toBe('passed');
  expect(r.testsRun, `${what} counts no run: ${shown(r)}`).toBe(0);
  expect(stepped(s, from).map((p) => p.call['seed']), `${what}: no replica call played a step`).toEqual([]);
  expect(r.failures.length, `${what} says why: ${shown(r)}`).toBeGreaterThan(0);
  return r.failures.map((f) => f.message).join(' | ');
}
export function failureOf(r: Result, code: string, test: string | undefined, names: string[], what: string): string {
  const f = r.failures.find((x) => x.message.startsWith(code) && (test === undefined || x.test === test) && names.every((n) => word(n).test(x.message)));
  expect(f, `${what} fails ${code}${test ? ` in [${test}]` : ''}, naming ${names.join(' and ')}: ${shown(r)}`).toBeDefined();
  return f!.message;
}

export const inBox = (p: readonly number[], b: Box3): boolean => [0, 1, 2].every((k) => p[k]! >= b.min[k]! && p[k]! <= b.max[k]!);

export interface Laps { ends: number[]; next: string; last: string | null }
export function lapsOf(pos: readonly V3[], gates: Record<string, Box3>): Laps {
  let next = 0;
  let last: string | null = null;
  const ends: number[] = [];
  pos.forEach((p, k) => {
    if (!inBox(p, gates[GATE_NAMES[next]!]!)) return;
    last = GATE_NAMES[next]!;
    next += 1;
    if (next === GATE_NAMES.length) { ends.push(k); next = 0; }
  });
  return { ends, next: GATE_NAMES[next]!, last };
}
export const lapTimes = (ends: readonly number[]): number[] => ends.map((e, k) => (e - (k ? ends[k - 1]! : 0)) / RATE);
export const bestLap = (ends: readonly number[]): number => (ends.length ? Math.min(...lapTimes(ends)) : Infinity);

export function bendThird(p: readonly number[]): 'first' | 'second' | null {
  const [x, z] = [p[0]!, p[2]!];
  const third = (a: number): boolean => a >= Math.PI / 3 && a <= (2 * Math.PI) / 3;
  if (z > STRAIGHT) return third(Math.atan2(z - STRAIGHT, R - x)) ? 'first' : null;
  if (z < 0) return third(Math.atan2(-z, x - R)) ? 'second' : null;
  return null;
}
export const speedsOf = (pos: readonly V3[]): number[] => pos.map((p, k) => (k ? Math.hypot(p[0] - pos[k - 1]![0], p[1] - pos[k - 1]![1], p[2] - pos[k - 1]![2]) * RATE : 0));
export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};
