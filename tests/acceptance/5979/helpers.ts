import { expect } from 'vitest';
import { arr, bool, entry, num, obj, physics, show, vec3, type JsonObject, type JsonValue, type Planted, type Row, type Vec3 } from '../182/helpers.ts';
import { add, rotate } from '../251/helpers.ts';
import { readNav } from '../271/graph.ts';
import { graphBytes } from '../271/helpers.ts';
import { checkCall, int, obj as obj190, arr as arr190, onHost, show as show190, str as str190 } from '../190/helpers.ts';
import { assemble } from '../939/wat.ts';
import { DOC, Pool, macOnly, openHub, playtestSpec, runCheck, shown, word, type Hub, type Obj, type Result } from '../556/helpers.ts';
import {
  ANCHORS, CAR, CONTROLS, FIRES, FIRE_FIELDS, HALF_HEIGHT, LOOP, NAV_PARAMS, PAD, PIECE, POS, RADIUS, RATE, REGIONS, SEAT, SEATED, SEED, TOWN,
  curveItem, loopLine, townReads, townWorld, type Box3, type Plant, type Quat,
} from './fixtures.ts';
import { ASSETS_AT, WRITES_AT, probeText, ridePiece, type Reads, type Slot } from './programs.ts';

export { TIMEOUT, caught, none, prebuild, rowsOf, show, useTemp, type JsonObject, type JsonValue, type Row, type Vec3 } from '../182/helpers.ts';
export { logicBin, prebuild as prebuildLogic } from '../190/helpers.ts';
export { lockPlay, macOnly, runSeed, shown, word, type Obj, type Result } from '../556/helpers.ts';

export const run = (calls: JsonObject[], plant?: Plant): JsonObject[] => physics(calls, plant ? { planted: plant as unknown as Planted } : {});
export const bakeCall = (world: JsonObject, steps: number, track: JsonObject[], read: string[], extra: JsonObject = {}): JsonObject =>
  ({ call: 'bake', world, steps, track, read, ...extra });
export const board = (step: number, target: string, body = CAR): JsonObject => entry(step, 'board', { body }, target);
export const leave = (step: number, target: string): JsonObject => entry(step, 'leave', {}, target);
export const moveOf = (step: number, target: string, velocity: Vec3): JsonObject => entry(step, 'move', { velocity }, target);
export const jumpOf = (step: number, target: string, height = 1): JsonObject => entry(step, 'jump', { height }, target);
export const carEntry = (step: number, kind: 'drive' | 'brake' | 'steer', value: number, body = CAR): JsonObject =>
  entry(step, kind, kind === 'steer' ? { angle: value } : { force: value }, body);

export interface Posed { pos: Vec3; rot: Quat; linear: Vec3 }
export interface Sitter extends Posed { seated: JsonValue; grounded: boolean; vertical: number; wants: Vec3 }

export function posedOf(reply: JsonObject, id: string, what: string): Posed[] {
  expect(reply['ok'], `${what} ran: ${show(reply)}`).toBe(true);
  return arr(obj(reply['bodies'], `${what}: bodies`)[id], `${what}: bodies.${id}`).map((v, k) => {
    const s = obj(v, `${what}: bodies.${id}[${k}]`);
    return {
      pos: vec3(s['pos'], `${what}: bodies.${id}[${k}].pos`),
      rot: arr(s['rot'], `${what}: bodies.${id}[${k}].rot`).map((x) => num(x, 'rot')) as Quat,
      linear: vec3(s['linear'], `${what}: bodies.${id}[${k}].linear`),
    };
  });
}
export function sittersOf(reply: JsonObject, id: string, what: string): Sitter[] {
  const poses = posedOf(reply, id, what);
  const series = arr(obj(reply['bodies'], `${what}: bodies`)[id], `${what}: bodies.${id}`);
  return poses.map((p, k) => {
    const c = obj(obj(series[k], `${what}: state ${k}`)['character'], `${what}: state ${k}.character`);
    return {
      ...p, seated: c['seated'] ?? null, grounded: bool(c['grounded'], `${what}: state ${k}.grounded`),
      vertical: num(c['vertical'], `${what}: state ${k}.vertical`), wants: vec3(c['wants'], `${what}: state ${k}.wants`),
    };
  });
}

export const anchorAt = (car: Posed, local: Vec3 = SEAT): Vec3 => add(car.pos, rotate(car.rot, local));
export const apart = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
export const flatApart = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
export const speedOf = (p: Posed): number => Math.hypot(...p.linear);
export function turnBetween(a: Quat, b: Quat): number {
  const dot = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]));
  return (2 * Math.acos(dot) * 180) / Math.PI;
}

export function offTheSeat(sitters: Sitter[], cars: Posed[], from: number, what: string): string[] {
  for (let k = from; k < sitters.length; k++) {
    const d = apart(sitters[k]!.pos, anchorAt(cars[k]!));
    if (d > 0.001) return [`${what}: at step ${k} its pose lies ${(d * 1000).toFixed(3)} mm from the seat anchor's world position`];
    const t = turnBetween(sitters[k]!.rot, cars[k]!.rot);
    if (t > 0.01) return [`${what}: at step ${k} its rotation lies ${t.toFixed(4)}° from the car's`];
  }
  return [];
}

export const PAIR_KINDS = ['contact_begin', 'contact_end', 'hit', 'force', 'sensor_enter', 'sensor_exit'];
export function rowsNamingCapsule(rows: Row[], id: string, from: number, vehicle = CAR): string[] {
  return rows.filter((r) => {
    if (!PAIR_KINDS.includes(r.kind) || (r.a !== id && r.b !== id)) return false;
    const other = r.a === id ? r.b : r.a;
    return r.step >= from || (other === vehicle && r.kind !== 'contact_end');
  }).map((r) => {
    const other = r.a === id ? r.b : r.a;
    return `at step ${r.step} a ${r.kind} row names ${id}'s capsule and ${other}${other === vehicle ? ', so it ends the step overlapping the chassis' : ''}`;
  });
}
export const rowOf = (rows: Row[], kind: string, x: string, y: string): Row | undefined =>
  rows.find((r) => r.kind === kind && ((r.a === x && r.b === y) || (r.a === y && r.b === x)));

function boxGap(p: Vec3, b: Box3): number {
  const [y0, y1] = [p[1] - HALF_HEIGHT, p[1] + HALF_HEIGHT];
  const dx = Math.max(0, b.min[0] - p[0], p[0] - b.max[0]);
  const dz = Math.max(0, b.min[2] - p[2], p[2] - b.max[2]);
  const dy = Math.max(0, b.min[1] - y1, y0 - b.max[1]);
  return Math.hypot(dx, dy, dz);
}
export function insideShapes(sitters: Sitter[], id: string, from: number, shapes: Record<string, Box3>): string[] {
  for (let k = from; k < sitters.length; k++) {
    for (const [name, b] of Object.entries(shapes)) {
      const depth = RADIUS - boxGap(sitters[k]!.pos, b);
      if (depth > 0.001) return [`at step ${k} the capsule of ${id} lies ${(depth * 1000).toFixed(1)} mm inside the shape ${name}`];
    }
  }
  return [];
}

export const checkpointsOf = (reply: JsonObject): number[] =>
  arr(reply['checkpoints'], 'the bake\'s checkpoints').map((c, i) => num(obj(c, `checkpoints[${i}]`)['step'], `checkpoints[${i}].step`));
export const hashesOf = (reply: JsonObject): string[] => arr(reply['step_hashes'], 'step_hashes').map(String);
const fieldsOf = (s: Sitter): [string, JsonValue][] => [
  ['pos', s.pos], ['rot', s.rot], ['vertical', s.vertical], ['grounded', s.grounded], ['wants', s.wants], ['seated', s.seated],
];
export function seekDiffers(straight: Sitter[], hashes: string[], from: number, seek: JsonObject, id: string, steps: number): string[] {
  if (seek['from'] !== from) return [`the seek to checkpoint ${from} restored ${show(seek['from'])}, not ${from}`];
  const got = sittersOf(seek, id, `the seek from ${from}`);
  const seekHashes = arr(seek['step_hashes'], `the seek from ${from}: step_hashes`);
  for (let j = 0; j < got.length; j++) {
    const k = from + j;
    const want = fieldsOf(straight[k]!);
    const have = fieldsOf(got[j]!);
    const f = want.findIndex(([, v], n) => JSON.stringify(v) !== JSON.stringify(have[n]![1]));
    if (f >= 0) return [`the seek from checkpoint ${from} first differs at step ${k}, field ${want[f]![0]} (straight ${show(want[f]![1])}, seek ${show(have[f]![1])})`];
    if (seekHashes[j] !== hashes[k]) return [`the seek from checkpoint ${from} first differs at step ${k}, field step_hash`];
  }
  return got.length === steps - from + 1 ? [] : [`the seek from checkpoint ${from} answers ${got.length} states, not ${steps - from + 1}`];
}

const WRITES: JsonObject = {
  pos: { type: 'vec3' }, yaw: { type: 'f64' }, speed: { type: 'f64' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' },
  seated: { type: 'i32' }, at: { type: 'vec3' }, rows: { type: 'i32', count: 21 }, count: { type: 'i32' },
};

interface Layout { writes: Record<string, Slot>; reads: Reads }
const layouts = new Map<string, Layout>();
function layoutOf(vehicle: string): Layout {
  const known = layouts.get(vehicle);
  if (known) return known;
  const probe = assemble('probe5979', probeText());
  const reads = townReads(vehicle);
  const p: JsonObject = {
    seed: SEED, controls: CONTROLS, world_reads: reads,
    items: { [PIECE]: { kind: 'logic@1', params: { program: probe.sha, writes: WRITES, reads: [PAD, ...reads], fires: { [TOWN]: FIRE_FIELDS }, step_rate: RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe, its world reads and its fires: ${show190(reply)}`).toBe(true);
  const l = obj190(obj190(obj190(reply!['items'], 'items')[PIECE], `items.${PIECE}`)['layout'], 'the probe\'s layout');
  const entries = arr190(l['entries'], 'layout.entries').map((e, k) => {
    const x = obj190(e, `layout.entries[${k}]`);
    return { region: str190(x['region'], 'region'), name: str190(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const read = (name: string, size: number): number => {
    const e = entries.find((x) => x.region === 'reads' && x.name === name);
    if (!e) throw Error(`the probe's layout has no reads entry ${name}: ${JSON.stringify(entries)}`);
    expect(e.size, `the read ${name} takes ${size} bytes`).toBeGreaterThanOrEqual(size);
    return e.offset;
  };
  const writes = Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }]));
  expect([writes['pos']?.size, writes['at']?.size], 'pos and at are three f64 each').toEqual([24, 24]);
  expect(Math.max(...Object.values(writes).map((x) => x.at + x.size)), 'the writes end before the assets').toBeLessThanOrEqual(ASSETS_AT);
  const out: Layout = {
    writes,
    reads: { pad: read(PAD, 16), walkerPos: read(reads[0]!, 24), seated: read(reads[1]!, 4), carPos: read(reads[2]!, 24), carYaw: read(reads[3]!, 8), carSpeed: read(reads[4]!, 8) },
  };
  layouts.set(vehicle, out);
  return out;
}

export interface Graphed { graph: Buffer; graphSha: string }
const graphs = new Map<string, Promise<Graphed>>();
export function graphed(vehicle = CAR): Promise<Graphed> {
  if (!graphs.has(vehicle)) {
    graphs.set(vehicle, (async () => {
      const graph = await graphBytes(NAV_PARAMS, townWorld({ vehicle }));
      return { graph, graphSha: readNav(graph).sha };
    })());
  }
  return graphs.get(vehicle)!;
}

export interface PieceOf { vehicle?: string; seatless?: boolean }
export async function townDocument(o: PieceOf = {}): Promise<{ document: JsonObject; assets: JsonObject; graphSha: string }> {
  const vehicle = o.vehicle ?? CAR;
  const g = await graphed(vehicle);
  const l = layoutOf(vehicle);
  const program = assemble(`ride5979_${vehicle}`, ridePiece(l.writes, l.reads));
  const { seat: _seat, ...exits } = ANCHORS;
  const document: JsonObject = {
    seed: SEED, controls: CONTROLS,
    worlds: { [TOWN]: townWorld({ vehicle, ...(o.seatless ? { anchors: exits } : {}) }) },
    items: {
      [PIECE]: {
        kind: 'logic@1',
        params: { program: program.sha, writes: WRITES, reads: [PAD, ...townReads(vehicle)], fires: { [TOWN]: FIRES }, step_rate: RATE, assets: [g.graphSha], budget: { memory: 16 } },
      },
      [LOOP]: curveItem(loopLine()),
    },
  };
  return { document, assets: { [program.sha]: program.b64, [g.graphSha]: g.graph.toString('base64') }, graphSha: g.graphSha };
}

export interface Kept { piece: string | null; call: Obj; reply: Obj }
export interface Stage { pool: Pool; hub: Hub; plays: Kept[] }
const documents = new Map<string, { document: JsonObject; assets: JsonObject }>();
async function opened(n: number, plant?: string): Promise<Stage> {
  const pool = await Pool.open(n, plant ? { plant } : {});
  const plays: Kept[] = [];
  const play = async (r: Obj, piece: string | null): Promise<Obj> => {
    const reply = await pool.play(r, piece);
    const { document: _d, assets: _a, ...call } = r;
    plays.push({ piece, call, reply });
    return reply;
  };
  const hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...r } = c;
    const body = documents.get(String(piece));
    if (!body) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    return play({ ...r, document: body.document, assets: body.assets }, String(piece));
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
const keys = new Map<string, { at: string; graphSha: string }>();
export async function keep(o: PieceOf = {}): Promise<{ at: string; graphSha: string }> {
  const key = JSON.stringify(o);
  const known = keys.get(key);
  if (known) return known;
  expect(keys.size, 'this file keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(docs.length);
  const at = `${docs[keys.size]!}@1`;
  const d = await townDocument(o);
  documents.set(at, { document: d.document, assets: d.assets });
  keys.set(key, { at, graphSha: d.graphSha });
  return keys.get(key)!;
}

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; run: Kept }
export function runsOf(s: Stage, at: string, from: number, seeds: number[]): RunPlay[] {
  const plays = s.plays.slice(from);
  return seeds.flatMap((seed, i) => {
    const r = plays.find((p) => p.piece === at && p.call['seed'] === seed && p.call['bot'] && 'walker' in p.call['bot'] && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    return r ? [{ i, seed, run: r }] : [];
  });
}
export const stepped = (s: Stage, from: number): Kept[] => s.plays.slice(from).filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0);
export const botEntries = (reply: Obj): Obj[] => ((reply['entries'] as Obj[] | undefined) ?? []).filter((e) => e['writer'] === 'bot');
export const isPressOf = (index: number) => (e: Obj): boolean => e['control'] === PAD && e['value']?.['action'] === index;
export const positions = (reply: Obj): Vec3[] => ((reply['values']?.[POS] as unknown[] | undefined) ?? []).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as Vec3) : (v as Vec3)));
export const seatedSeries = (reply: Obj): number[] => ((reply['values']?.[SEATED] as unknown[] | undefined) ?? []).map((v) => Number(Array.isArray(v) ? v[0] : v));

export const inBox = (p: readonly number[], b: Box3): boolean => p.every((v, k) => v >= b.min[k]! && v <= b.max[k]!);
export interface Course { gates: number[]; goal: number; boarded: number; left: number }
export function courseOf(pos: readonly Vec3[], seated: readonly number[], gates: string[]): Course {
  const out: Course = { gates: [], goal: -1, boarded: seated.findIndex((v) => v !== 0), left: -1 };
  out.left = out.boarded < 0 ? -1 : seated.findIndex((v, k) => k > out.boarded && v === 0);
  pos.forEach((p, k) => {
    const next = gates[out.gates.length];
    if (next !== undefined && inBox(p, REGIONS[next]!)) out.gates.push(k);
    if (out.goal < 0 && out.gates.length === gates.length && inBox(p, REGIONS['goal']!)) out.goal = k;
  });
  return out;
}

export function refusedBeforeAnyRun(r: Result, s: Stage, from: number, what: string): string {
  expect(r.outcome, `${what} doesn't pass: ${shown(r)}`).not.toBe('passed');
  expect(r.testsRun, `${what} counts no run: ${shown(r)}`).toBe(0);
  expect(stepped(s, from).map((p) => p.call['seed']), `${what}: no replica call played a step`).toEqual([]);
  expect(r.failures.length, `${what} says why: ${shown(r)}`).toBeGreaterThan(0);
  return r.failures.map((f) => f.message).join(' | ');
}
export function failureNaming(r: Result, code: string, test: string | undefined, names: RegExp[], what: string): string {
  const f = r.failures.find((x) => x.message.startsWith(code) && (test === undefined || x.test === test) && names.every((n) => n.test(x.message)));
  expect(f, `${what} fails ${code}${test ? ` in [${test}]` : ''}, naming ${names.map(String).join(' and ')}: ${shown(r)}`).toBeDefined();
  return f!.message;
}
export const legNamed = (body: string): RegExp[] => [word('drive'), word(body)];
