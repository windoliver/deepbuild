import { expect } from 'vitest';
import {
  CONTROLS, GATE_NAMES, LINE, PAD, POS, RACE, RATE, SEED, TOP, BOTTOM, R, WORLD, WORLD_READS, curveItem, ovalLine, trackWorld,
  type Box3, type Start, type V3,
} from './fixtures.ts';
import { ASSETS_AT, WRITES_AT, probeText, raceProgram, type LapRule, type Slot } from './programs.ts';
import { Pool, assemble, macOnly, onLogic, openHub, playtestSpec, runCheck, runSeed, show, shown, word, type Hub, type JsonObject, type Obj, type Played, type Result } from './support.ts';

export { TIMEOUT, prebuild, shown, word, type Obj, type Result } from './support.ts';

export const PLANTS = { ignoresCurvature: 'driver-ignores-curvature', ignoresGripUse: 'driver-ignores-grip-use' } as const;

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
  const probe = assemble('probe923b', probeText());
  const piece: JsonObject = {
    seed: SEED, controls: CONTROLS, world_reads: WORLD_READS,
    items: { [RACE]: { kind: 'logic@1', params: { program: probe.sha, writes: WRITES, reads: READS, fires: FIRES_EXPANDED, step_rate: RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onLogic([{ call: 'check', piece }]);
  expect(reply?.['ok'], `deep-logic check takes the layout probe with the vehicle reads and fires: ${show(reply)}`).toBe(true);
  const entries = ((reply!['items']?.[RACE]?.['layout']?.['entries'] ?? []) as Obj[]).map((e) => ({ region: String(e['region']), name: String(e['name']), offset: Number(e['offset']), size: Number(e['size']) }));
  const read = (name: string, size: number): number => {
    const e = entries.find((x) => x.region === 'reads' && x.name === name);
    expect(e, `the probe's layout has a reads entry ${name}: ${show(entries)}`).toBeDefined();
    expect(e!.size, `the read ${name} takes at least ${size} bytes`).toBeGreaterThanOrEqual(size);
    return e!.offset;
  };
  const writes = Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }]));
  expect(writes['pos']?.size, 'pos is three f64').toBe(24);
  expect(Math.max(...Object.values(writes).map((x) => x.at + x.size)), 'the writes end before the assets').toBeLessThanOrEqual(ASSETS_AT);
  layout = { writes, reads: { pad: read(PAD, 16), pos: read(WORLD_READS[0]!, 24), yaw: read(WORLD_READS[1]!, 8), speed: read(WORLD_READS[2]!, 8) } };
  return layout;
}

export interface PieceOf { start: Start; gates: Record<string, Box3>; infield?: boolean; ignoresSteer?: boolean; lapRule?: LapRule }
function trackDocument(o: PieceOf): { document: JsonObject; assets: JsonObject } {
  const l = layoutOf();
  const program = assemble(`race923b_${o.ignoresSteer ? 'blind' : 'steers'}_${o.lapRule ?? 'gates'}_${o.infield ? 'gap' : 'oval'}`,
    raceProgram({ gates: o.gates, writes: l.writes, reads: l.reads, ignoresSteer: o.ignoresSteer ?? false, lapRule: o.lapRule ?? 'gates' }));
  return {
    document: {
      seed: SEED, controls: CONTROLS,
      worlds: { [WORLD]: trackWorld(o.start, o.infield ?? false) },
      items: {
        [RACE]: { kind: 'logic@1', params: { program: program.sha, writes: WRITES, reads: READS, fires: FIRES, step_rate: RATE, budget: { memory: 16 } } },
        [LINE]: curveItem(ovalLine()),
      },
    },
    assets: { [program.sha]: program.b64 },
  };
}

const DOCS = Array.from({ length: 6 }, (_, n) => `01JC923B${String(n + 1).padStart(18, '0')}`);
const documents = new Map<string, { document: JsonObject; assets: JsonObject }>();
const keys = new Map<string, string>();
export function keep(o: PieceOf): string {
  const key = JSON.stringify(o);
  const known = keys.get(key);
  if (known) return known;
  expect(keys.size, 'this file keeps no more pieces than the hub\'s grant names documents').toBeLessThan(DOCS.length);
  const at = `${DOCS[keys.size]!}@1`;
  documents.set(at, trackDocument(o));
  keys.set(key, at);
  return at;
}

export interface Stage { pool: Pool; hub: Hub }
async function opened(plant?: string): Promise<Stage> {
  const pool = await Pool.open(2, plant);
  const replica = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const body = documents.get(String(piece));
    if (!body) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    return pool.play(String(piece), { ...run, document: body.document, assets: body.assets });
  };
  return { pool, hub: await openHub(replica, DOCS) };
}
const stages = new Map<string, Promise<Stage>>();
export async function stage(plant?: string): Promise<Stage> {
  macOnly();
  const name = plant ?? '';
  if (!stages.has(name)) stages.set(name, opened(plant));
  try {
    return await stages.get(name)!;
  } catch (e) {
    return expect.fail(`the replica starts${plant ? ` with DEEP_DRIVE_PLANT=${plant} (the env-plants build)` : ''}: ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; reply: Obj }
export function runsOf(s: Stage, at: string, from: number, runs: number, grip?: number): RunPlay[] {
  const plays = s.pool.log.slice(from);
  const bot = (p: Played): Obj | undefined => p.call['bot'] as Obj | undefined;
  const ours = (p: Played): boolean => {
    const b = bot(p);
    return !!b && ('policy' in b || ('driver' in b && (grip === undefined || b['driver']?.['grip_use'] === grip)));
  };
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const mine = plays.filter((p) => p.piece === at && p.call['seed'] === seed && ours(p) && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    const longest = mine.sort((a, b) => Number(b.reply['steps']) - Number(a.reply['steps']))[0];
    return longest ? [{ i, seed, reply: longest.reply }] : [];
  });
}

export const positions = (reply: Obj): V3[] => ((reply['values']?.[POS] as unknown[] | undefined) ?? []).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as V3) : (v as V3)));
export const valuesAt = (reply: Obj, path: string): number[] => ((reply['values']?.[path] as unknown[] | undefined) ?? []).map((v) => Number(Array.isArray(v) ? v[0] : v));

export function failureIn(r: Result, test: string, code: string, names: string[]): string | undefined {
  return r.failures.find((f) => f.test === test && f.message.startsWith(code) && names.every((n) => word(n).test(f.message)))?.message;
}
export function namingFailure(r: Result, test: string, names: string[]): string | undefined {
  return r.failures.find((f) => (f.test === test || word(test).test(f.message)) && names.every((n) => word(n).test(f.message)))?.message;
}
export const expectFailed = (r: Result, what: string): void => {
  expect(r.outcome, `${what} doesn't pass: ${shown(r)}`).not.toBe('passed');
  expect(r.failures.length, `${what} says why: ${shown(r)}`).toBeGreaterThan(0);
};

export const inBox = (p: readonly number[], b: Box3): boolean => p[0]! >= b.min[0] && p[0]! <= b.max[0] && p[2]! >= b.min[2] && p[2]! <= b.max[2];

export interface Laps { ends: number[]; next: string; last: string | null }
export function lapsOf(pos: readonly V3[], gates: Record<string, Box3>): Laps {
  let next = 0;
  let last: string | null = null;
  let inside = new Set<string>();
  const ends: number[] = [];
  pos.forEach((p, k) => {
    const now = new Set(GATE_NAMES.filter((g) => inBox(p, gates[g]!)));
    const want = GATE_NAMES[next]!;
    if (now.has(want) && !inside.has(want)) {
      last = want;
      next += 1;
      if (next === GATE_NAMES.length) { ends.push(k); next = 0; }
    }
    inside = now;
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
