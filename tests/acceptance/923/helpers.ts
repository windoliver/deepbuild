import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show as show190, str, type JsonObject } from '../190/helpers.ts';
import { assemble } from '../939/wat.ts';
import { DOC, Pool, lockPlay, macOnly, openHub, playtestSpec, runCheck, runSeed, shown, word, type Hub, type Obj, type Result } from '../556/helpers.ts';
import {
  CONTROLS, GATE_NAMES, LINE, PAD, POS, RACE, RATE, SEED, TOP, BOTTOM, R, WORLD, WORLD_READS, curveItem, ovalLine, trackWorld,
  type Box3, type Start, type V3,
} from './fixtures.ts';
import { ASSETS_AT, WRITES_AT, probeText, raceProgram, type LapRule, type Slot } from './programs.ts';

export { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
export { lockPlay, macOnly, runSeed, shown, word, type Obj, type Result };

export const DRIVE_PLANTS = { worldSteer: 'driver-world-steer', ignoresCurvature: 'driver-ignores-curvature', ignoresGripUse: 'driver-ignores-grip-use' } as const;

const WRITES: JsonObject = {
  pos: { type: 'vec3' }, yaw: { type: 'f64' }, speed: { type: 'f64' }, alive: { type: 'i32' }, lap: { type: 'i32' },
  rows: { type: 'i32', count: 9 }, count: { type: 'i32' },
};
const FIRES_EXPANDED: JsonObject = { [WORLD]: { brake: ['force'], drive: ['force'], steer: ['angle'] } };
const FIRES: JsonObject = { [WORLD]: ['brake', 'drive', 'steer'] };
const READS = [PAD, ...WORLD_READS];

interface Layout { writes: Record<string, Slot>; reads: { pad: number; pos: number; yaw: number; speed: number } }
let layout: Layout | undefined;
function layoutOf(): Layout {
  if (layout) return layout;
  const probe = assemble('probe923', probeText());
  const p: JsonObject = {
    seed: SEED, controls: CONTROLS, world_reads: WORLD_READS,
    items: { [RACE]: { kind: 'logic@1', params: { program: probe.sha, writes: WRITES, reads: READS, fires: FIRES_EXPANDED, step_rate: RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe, its vehicle reads and its fires: ${show190(reply)}`).toBe(true);
  const l = obj(obj(obj(reply!['items'], 'items')[RACE], `items.${RACE}`)['layout'], 'the probe\'s layout');
  const entries = arr(l['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const read = (name: string, size: number): number => {
    const e = entries.find((x) => x.region === 'reads' && x.name === name);
    if (!e) throw Error(`the probe's layout has no reads entry ${name}: ${JSON.stringify(entries)}`);
    expect(e.size, `the read ${name} takes ${size} bytes`).toBeGreaterThanOrEqual(size);
    return e.offset;
  };
  const writes = Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }]));
  expect(writes['pos']?.size, 'pos is three f64').toBe(24);
  expect(Math.max(...Object.values(writes).map((x) => x.at + x.size)), 'the writes end before the assets').toBeLessThanOrEqual(ASSETS_AT);
  layout = { writes, reads: { pad: read(PAD, 16), pos: read(WORLD_READS[0]!, 24), yaw: read(WORLD_READS[1]!, 8), speed: read(WORLD_READS[2]!, 8) } };
  return layout;
}

export interface PieceOf { start: Start; gates: Record<string, Box3>; infield?: boolean; ignoresSteer?: boolean; lapRule?: LapRule; staticBody?: boolean }
export function trackDocument(o: PieceOf): { document: JsonObject; assets: JsonObject } {
  const l = layoutOf();
  const text = raceProgram({ gates: o.gates, writes: l.writes, reads: l.reads, ignoresSteer: o.ignoresSteer ?? false, lapRule: o.lapRule ?? 'gates' });
  const program = assemble(`race923_${o.ignoresSteer ? 'blind' : 'steers'}_${o.lapRule ?? 'gates'}_${o.infield ? 'gap' : 'oval'}`, text);
  const document: JsonObject = {
    seed: SEED, controls: CONTROLS,
    worlds: { [WORLD]: trackWorld(o.start, { infield: o.infield ?? false }) },
    items: {
      [RACE]: { kind: 'logic@1', params: { program: program.sha, writes: WRITES, reads: READS, fires: FIRES, step_rate: RATE, budget: { memory: 16 } } },
      [LINE]: curveItem(ovalLine()),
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
  documents.set(at, trackDocument(o));
  keys.set(key, at);
  return at;
}

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; run: Kept; replay: Kept | undefined }
export function runsOf(s: Stage, at: string, from: number, runs: number, grip?: number): RunPlay[] {
  const plays = s.plays.slice(from);
  const bot = (p: Kept): Obj | undefined => p.call['bot'] as Obj | undefined;
  const ours = (p: Kept): boolean => !!bot(p) && ('policy' in bot(p)! || ('driver' in bot(p)! && (grip === undefined || bot(p)!['driver']['grip_use'] === grip)));
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => p.piece === at && p.call['seed'] === seed && ours(p) && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    const replay = plays.find((p) => p.piece === at && p.call['seed'] === seed && !bot(p) && Array.isArray(p.call['track']) && p.reply['ok'] === true);
    return run ? [{ i, seed, run, replay }] : [];
  });
}
export const stepped = (s: Stage, from: number): Kept[] => s.plays.slice(from).filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0);

export const botEntries = (reply: Obj): Obj[] => ((reply['entries'] as Obj[] | undefined) ?? []).filter((e) => e['writer'] === 'bot');
export const isSteer = (e: Obj): boolean => e['control'] === PAD && e['value']?.['stick'] === 'left';
export const positions = (reply: Obj): V3[] => ((reply['values']?.[POS] as unknown[] | undefined) ?? []).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as V3) : (v as V3)));

export function refusedBeforeAnyRun(r: Result, s: Stage | null, from: number, what: string): string {
  expect(r.outcome, `${what} doesn't pass: ${shown(r)}`).not.toBe('passed');
  expect(r.testsRun, `${what} counts no run: ${shown(r)}`).toBe(0);
  if (s) expect(stepped(s, from).map((p) => p.call['seed']), `${what}: no replica call played a step`).toEqual([]);
  expect(r.failures.length, `${what} says why: ${shown(r)}`).toBeGreaterThan(0);
  return r.failures.map((f) => f.message).join(' | ');
}
export function failureOf(r: Result, code: string, test: string | undefined, names: string[], what: string): string {
  const f = r.failures.find((x) => x.message.startsWith(code) && (test === undefined || x.test === test) && names.every((n) => word(n).test(x.message)));
  expect(f, `${what} fails ${code}${test ? ` in [${test}]` : ''}, naming ${names.join(' and ')}: ${shown(r)}`).toBeDefined();
  return f!.message;
}

export const inBox = (p: readonly number[], b: Box3): boolean => p[0]! >= b.min[0] && p[0]! <= b.max[0] && p[2]! >= b.min[2] && p[2]! <= b.max[2];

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
export const bestLap = (ends: readonly number[]): number => Math.min(...lapTimes(ends));

export function lineDistance(p: readonly number[]): number {
  const [x, z] = [p[0]!, p[2]!];
  if (z >= TOP[1]) return Math.abs(Math.hypot(x - TOP[0], z - TOP[1]) - R);
  if (z <= BOTTOM[1]) return Math.abs(Math.hypot(x - BOTTOM[0], z - BOTTOM[1]) - R);
  return Math.min(Math.abs(x), Math.abs(x + 2 * R));
}
export function bendThird(p: readonly number[]): 'top' | 'bottom' | null {
  const [x, z] = [p[0]!, p[2]!];
  const deg = (a: number): number => (a * 180) / Math.PI;
  if (z > TOP[1]) { const a = deg(Math.atan2(z - TOP[1], x - TOP[0])); return a >= 60 && a <= 120 ? 'top' : null; }
  if (z < BOTTOM[1]) { const a = deg(Math.atan2(BOTTOM[1] - z, x - BOTTOM[0])); return a >= 60 && a <= 120 ? 'bottom' : null; }
  return null;
}
export const speedsOf = (pos: readonly V3[]): number[] => pos.map((p, k) => (k ? Math.hypot(p[0] - pos[k - 1]![0], p[2] - pos[k - 1]![2]) * RATE : 0));

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};
