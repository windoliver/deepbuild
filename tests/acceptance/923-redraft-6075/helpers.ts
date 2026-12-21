import { expect } from 'vitest';
import {
  DOCS, Pool, arr, assemble, checkCall, driveBin, int, logicBin, macOnly, obj, onHost, openHub, playtestSpec, runCheck, runSeed, show, shown, str, word,
  type Hub, type JsonObject, type Obj, type Result,
} from './support.ts';
import {
  BOTTOM, CONTROLS, GATE_NAMES, LINE, PAD, POS, R, RACE, RATE, SEED, SPEED, TOP, WIDTH, WORLD, WORLD_READS, curveItem, ovalLine, trackWorld,
  type Box3, type Start, type V3,
} from './fixtures.ts';
import { ASSETS_AT, WRITES_AT, probeText, raceProgram, type LapRule, type Slot } from './programs.ts';

export { TIMEOUT, prebuild, shown, word, type Obj, type Result } from './support.ts';

export const PLANTS = { ignoresCurvature: 'driver-ignores-curvature', ignoresGripUse: 'driver-ignores-grip-use' } as const;

export function buildAll(): void {
  logicBin();
  driveBin();
  assemble('probe923', probeText());
}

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
  expect(reply!['ok'], `deep-logic check takes the layout probe with its vehicle reads and fires: ${show(reply)}`).toBe(true);
  const l = obj(obj(obj(reply!['items'], 'items')[RACE], `items.${RACE}`)['layout'], 'the probe\'s layout');
  const entries = arr(l['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const read = (name: string, size: number): number => {
    const e = entries.find((x) => x.region === 'reads' && x.name === name);
    if (!e) throw Error(`the probe's layout has no reads entry ${name}: ${JSON.stringify(entries)}`);
    expect(e.size, `the read ${name} takes at least ${size} bytes`).toBeGreaterThanOrEqual(size);
    return e.offset;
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

export interface Kept { piece: string; call: Obj; reply: Obj }
export interface Stage { hub: Hub; plays: Kept[] }
const documents = new Map<string, { document: JsonObject; assets: JsonObject }>();
async function opened(plant?: string): Promise<Stage> {
  const pool = await Pool.open(2, plant);
  const plays: Kept[] = [];
  const hub = await openHub(async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const body = documents.get(String(piece));
    if (!body) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    const reply = await pool.play({ ...run, document: body.document, assets: body.assets });
    plays.push({ piece: String(piece), call: run, reply });
    return reply;
  });
  return { hub, plays };
}
const stages = new Map<string, Promise<Stage>>();
export async function stage(plant?: string): Promise<Stage> {
  macOnly();
  const key = plant ?? '';
  if (!stages.has(key)) stages.set(key, opened(plant));
  try {
    return await stages.get(key)!;
  } catch (e) {
    return expect.fail(`the replicas start${plant ? ` with DEEP_DRIVE_PLANT=${plant} (the env-plants build)` : ''}: ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}

const keys = new Map<string, string>();
export function keep(o: PieceOf): string {
  const key = JSON.stringify(o);
  const known = keys.get(key);
  if (known) return known;
  expect(keys.size, 'this file keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(DOCS.length);
  const at = `${DOCS[keys.size]!}@1`;
  documents.set(at, trackDocument(o));
  keys.set(key, at);
  return at;
}

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; reply: Obj }
export function runsOf(s: Stage, at: string, from: number, runs: number, pick: (bot: Obj) => boolean): RunPlay[] {
  const plays = s.plays.slice(from);
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => p.piece === at && p.call['seed'] === seed && p.call['bot'] && pick(p.call['bot'] as Obj) && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    return run ? [{ i, seed, reply: run.reply }] : [];
  });
}
export const isDriver = (grip: number) => (bot: Obj): boolean => 'driver' in bot && bot['driver']['grip_use'] === grip;
export const isPolicy = (bot: Obj): boolean => 'policy' in bot;

const series = (reply: Obj, path: string): unknown[] => ((reply['values']?.[path] as unknown[] | undefined) ?? []);
export const positions = (reply: Obj): V3[] => series(reply, POS).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as V3) : (v as V3)));
export const speeds = (reply: Obj): number[] => {
  const told = series(reply, SPEED).map((v) => Number(Array.isArray(v) ? v[0] : v));
  if (told.length) return told;
  const pos = positions(reply);
  return pos.map((p, k) => (k ? Math.hypot(p[0] - pos[k - 1]![0], p[2] - pos[k - 1]![2]) * RATE : 0));
};

export function failureOf(r: Result, code: string, names: string[], what: string): Result['failures'][number] {
  const f = r.failures.find((x) => x.message.startsWith(code) && names.every((n) => word(n).test(x.message)));
  expect(f, `${what} fails ${code}, naming ${names.join(' and ')}: ${shown(r)}`).toBeDefined();
  return f!;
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
export const bestLap = (ends: readonly number[]): number => Math.min(...ends.map((e, k) => (e - (k ? ends[k - 1]! : 0)) / RATE));

export function offTrack(p: readonly number[]): boolean {
  const [x, z] = [p[0]!, p[2]!];
  const d = z >= TOP[1] ? Math.abs(Math.hypot(x - TOP[0], z - TOP[1]) - R)
    : z <= BOTTOM[1] ? Math.abs(Math.hypot(x - BOTTOM[0], z - BOTTOM[1]) - R)
      : Math.min(Math.abs(x), Math.abs(x + 2 * R));
  return d > WIDTH / 2;
}
export function bendThird(p: readonly number[]): 'top' | 'bottom' | null {
  const [x, z] = [p[0]!, p[2]!];
  const deg = (a: number): number => (a * 180) / Math.PI;
  if (z > TOP[1]) { const a = deg(Math.atan2(z - TOP[1], x - TOP[0])); return a >= 60 && a <= 120 ? 'top' : null; }
  if (z < BOTTOM[1]) { const a = deg(Math.atan2(BOTTOM[1] - z, x - BOTTOM[0])); return a >= 60 && a <= 120 ? 'bottom' : null; }
  return null;
}

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};
