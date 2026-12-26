import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect } from 'vitest';
import {
  REPO, arr, inconclusive, isObject, leasedBuild, none, num, obj, sha256, str, tilde, useBin,
  type JsonObject, type JsonValue,
} from '../526/gpu/helpers.ts';
import { buildLinux, linuxBlocked, runLinux } from '../1636/helpers.ts';

export { REPO, arr, buildLinux, inconclusive, isObject, linuxBlocked, none, num, obj, runLinux, sha256, str, tilde, useBin };
export type { JsonObject, JsonValue };

export const AC = {
  1: 'AC1 #5984.d3063714',
  2: 'AC2 #5984.11f2a9b4',
  3: 'AC3 #5984.616138a0',
  4: 'AC4 #5984.c4a5186e',
  5: 'AC5 #5984.53024836',
  6: 'AC6 #5984.ac25fc90',
  7: 'AC7 #5984.2d48ebd0',
  8: 'AC8 #5984.e682e752',
} as const;
export const TIMEOUT = 7_200_000;
export const FLICKS = 705_600_000;
export const WORLD_HZ = 120;
export const LOGIC_HZ = 60;
export const STEP = FLICKS / WORLD_HZ;
export const LOGIC_STEP = FLICKS / LOGIC_HZ;
export const G = 9.81;
export const REMAP = 'slowmo';
export const LOGIC = 'clock';
export const RATE_ARRAY = `${LOGIC}.rate`;
export const CHILD = `time_remaps/${REMAP}/child`;
export const at = (s: number): number => Math.round(s * FLICKS);
export const secs = (t: number | undefined): string => (t === undefined ? 'no time' : `${(t / FLICKS).toFixed(4)} s`);
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export type Planted =
  | 'world_steps_scaled_length' | 'world_ignores_rate' | 'remap_sums_frame_lengths' | 'world_keeps_one_entry_a_step'
  | 'character_steps_with_world' | 'remap_slows_every_placement' | 'checkpoint_drops_child_time' | 'remap_clamps_rate';

export function blocked(why: string): never {
  return expect.fail(`BLOCKED: ${why}; this is not a pass`);
}
export function failsFirstNaming(failures: readonly string[], pattern: RegExp, what: string): void {
  expect(failures.length, `${what} fails the criterion's check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures[0], `${what}: the first failure names ${String(pattern)}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toMatch(pattern);
}
export function failsSomeNaming(failures: readonly string[], pattern: RegExp, what: string): void {
  expect(failures.length, `${what} fails the criterion's check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => pattern.test(f)), `${what}: a failure names ${String(pattern)}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-5984-')); made.push(d); return d; };
}

const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const WAT_DIR = join(REPO, 'tests', 'acceptance', '545', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-5984-wat');
let assembler = '';
function assemblerBin(): string {
  if (assembler) return assembler;
  const error = leasedBuild(['--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, WAT_TARGET);
  if (error) blocked(`#545's assembler (tests/acceptance/545/wat) didn't build: ${error}`);
  assembler = join(WAT_TARGET, 'debug', 'acceptance-545-wat');
  return assembler;
}

export interface Stored { name: string; bytes: Buffer; sha: string }
export type Program = Stored;
export type Schedule = readonly (readonly [number, number])[];
export interface Fire { slot: number; steps: readonly number[]; numbers?: readonly number[] }
export interface Rules { name: string; rates: Schedule; once?: Schedule; fires?: readonly Fire[] }
const WRITES_AT = 4096;
const FIRES_AT = 4352;
const f64 = (v: number): string => (Number.isNaN(v) ? 'nan' : v === Infinity ? 'inf' : v === -Infinity ? '-inf' : String(v));

export function rulesProgram(r: Rules): Program {
  const fires = r.fires ?? [];
  const store = (v: number): string => `(f64.store (i32.const ${WRITES_AT}) (f64.const ${f64(v)}))`;
  const lines = [
    ...r.rates.map(([from, v]) => `(if (i64.ge_u (local.get $k) (i64.const ${from})) (then ${store(v)}))`),
    ...(r.once ?? []).map(([k, v]) => `(if (i64.eq (local.get $k) (i64.const ${k})) (then ${store(v)}))`),
    ...fires.flatMap((f) => f.steps.map((k) => {
      const numbers = (f.numbers ?? []).map((v, i) => `(f64.store (i32.const ${FIRES_AT + f.slot + 4 + 8 * i}) (f64.const ${f64(v)}))`).join(' ');
      return `(if (i64.eq (local.get $k) (i64.const ${k})) (then (i32.store (i32.const ${FIRES_AT + f.slot}) (i32.const 1)) ${numbers}))`;
    })),
  ];
  const text = `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  ${fires.length ? `(global (export "fires_at") i32 (i32.const ${FIRES_AT}))` : ''}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    ${lines.join('\n    ')}))
`;
  const dir = mkdtempSync(join(tmpdir(), 'deep-5984-wat-'));
  try {
    const file = join(dir, `${r.name}.wat`);
    writeFileSync(file, text);
    const ran = spawnSync(assemblerBin(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (ran.status !== 0) blocked(`the assembler refused ${r.name}: ${tilde((ran.stderr ?? '').slice(-2000))}`);
    const bytes = readFileSync(join(dir, `${r.name}.wasm`));
    return { name: r.name, bytes, sha: sha256(bytes) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export function putEvidence(evidence: string, files: readonly Stored[]): void {
  for (const p of files) {
    mkdirSync(join(evidence, p.sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, p.sha.slice(0, 2), p.sha.slice(2)), p.bytes);
  }
}

export const rateAt = (s: Schedule, step: number): number => s.filter(([from]) => from <= step).at(-1)?.[1] ?? 0;
export function childAt(s: Schedule, t: number): number {
  const k = Math.floor(t / LOGIC_STEP);
  let c = 0;
  for (let j = 0; j < k; j++) c += rateAt(s, j) * LOGIC_STEP;
  return Math.floor(c + rateAt(s, k) * (t - k * LOGIC_STEP));
}

export type V3 = [number, number, number];
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Generated by the #5984 acceptance suite' };
export const MATERIALS: JsonObject = {
  ground: { friction: 0.5, restitution: 0, density: 1000 },
  slick: { friction: 0, restitution: 0, density: 1000 },
};
export interface WorldParts { shapes: JsonObject; bodies: JsonObject; inputs?: JsonObject; outputs?: JsonObject; gravity?: V3 }
export function world(p: WorldParts): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: WORLD_HZ, substeps: 4, gravity: p.gravity ?? [0, -G, 0], seed: 5984, mode: 'dynamic',
    capacity: { bodies: 32, shapes: 32, joints: 0, contacts: 256, particles: 0 },
    contact_materials: MATERIALS, shapes: p.shapes, bodies: p.bodies,
    ...(p.inputs ? { inputs: p.inputs } : {}), ...(p.outputs ? { outputs: p.outputs } : {}),
  };
}
export const staticBox = (shape: string, material: string, pos: V3): JsonObject => ({ kind: 'static', shapes: [{ shape, contact_material: material }], pose: { pos } });
export const dynamicBody = (shape: string, material: string, pos: V3, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'dynamic', shapes: [{ shape, contact_material: material }], pose: { pos }, ...extra });
export const poseOut = (body: string, item = body, extra: JsonObject = {}): JsonObject => ({ from: body, read: 'pose', to: `items/${item}/at`, ...extra });
export const camera = (position: V3, target: V3, fov = 45): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov } });
export const markBox = (size: V3, pos: V3 = [0, 0, 0], role?: string): JsonObject =>
  ({ kind: 'mark.box@1', params: { size, ...(role ? { paint: { fill: { role } } } : {}) }, at: { pos } });
export const logicItem = (p: Program, fires?: JsonObject, write: JsonObject = { type: 'f64', count: 1 }): JsonObject =>
  ({ kind: 'logic@1', params: { program: p.sha, step_rate: LOGIC_HZ, writes: { rate: write }, ...(fires ? { fires } : {}) } });
export const logicRemap = (target: string, array = RATE_ARRAY): JsonObject => ({ target, map: { logic: { rate: array } } });

export interface Scene {
  title: string; span: number; fps?: number; items: Record<string, JsonObject>; programs: readonly Program[];
  worlds?: JsonObject; remaps?: JsonObject; clips?: JsonObject; placements?: JsonObject; effects?: boolean; look?: Stored;
}
export function sceneDoc(s: Scene): JsonObject {
  const items: JsonObject = {};
  Object.entries(s.items).forEach(([id, item], k) => { items[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title: s.title, description: `${s.title}: a #5984 acceptance fixture.`, size: [640, 360], camera: 'cam', seed: 5984,
    transport: { span: `${s.span}s`, frame_rate: [s.fps ?? 60, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', logic: '^1', ...(s.effects ? { effects: '^1' } : {}) } },
    ...(s.look ? { look: { asset: `${s.look.name}@1`, theme: 'light' } } : {}),
    assets: {
      ...Object.fromEntries(s.programs.map((p) => [`${p.name}_program`, { sha256: p.sha, license: LICENSE }])),
      ...(s.look ? { [s.look.name]: { sha256: s.look.sha, license: LICENSE } } : {}),
    },
    ...(s.worlds ? { worlds: s.worlds } : {}),
    ...(s.remaps ? { time_remaps: s.remaps } : {}),
    ...(s.clips ? { clips: s.clips } : {}),
    ...(s.placements ? { placements: s.placements } : {}),
    items,
  };
}

export const SESSION = 'sess-5984';
export const docId = (n: number): string => `01JB5984D0${String(n).padStart(16, '0')}`;
export function scenario(evidence: string, docs: readonly string[], calls: JsonObject[], planted?: Planted): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-5984', name: 'Claude Code: slow motion', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: Object.fromEntries(docs.map((_, k) => [`p${k + 1}`, { rect: [0, 360 * k, 640, 360] }])),
    docs: Object.fromEntries(docs.map((d, k) => [d, { panel: `p${k + 1}` }])),
    ...(planted ? { planted } : {}),
    calls,
  };
}
export const showCall = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
export const evalCall = (doc: string, t: number, paths: readonly string[], more: JsonObject = {}): JsonObject => ({ call: 'eval', doc, t, paths: [...paths], ...more });
export const worldCall = (doc: string, w: string): JsonObject => ({ call: 'world', doc, world: w });

export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const label = `${what}: deep-show run${typeof sc['planted'] === 'string' ? ` under ${sc['planted']}` : ''}`;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within 3,000 s`);
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  let answer: JsonValue;
  try { answer = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${label}: its line is JSON: ${lines[0]!.slice(0, 1500)}`); }
  const out = obj(answer, `${label}: the answer`);
  expect(out['ok'], `${label} accepted the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return replies;
}

export function presentedFailures(reply: JsonObject, what: string): string[] {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const notices = Array.isArray(reply['notices']) ? reply['notices'].filter(isObject) : [];
  return [
    ...[...notices, ...issues].filter((n) => n['code'] === 'unknown_kind').map((n) => `${what}: an item is skipped as a kind the build doesn't know: ${brief(n, 600)}`),
    ...issues.filter((i) => i['severity'] === 'error').map((i) => `${what}: the check raises an error: ${brief(i, 600)}`),
    ...(reply['outcome'] === 'presented' ? [] : [`${what}: the outcome is ${brief(reply['outcome'])}, not presented: ${brief(reply, 1500)}`]),
  ];
}
export function refusalFailures(reply: JsonObject, name: string, what: string): string[] {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const errors = issues.filter((i) => i['severity'] === 'error');
  const word = new RegExp(`\\b${name}\\b`);
  if (reply['outcome'] !== 'refused') return [`${what}: the outcome is ${brief(reply['outcome'])}, not refused: ${brief(reply, 1200)}`];
  return errors.some((i) => word.test(JSON.stringify(i))) ? [] : [`${what}: no error issue names ${name}: ${brief(reply['issues'], 1200)}`];
}

export function valuesOf(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 800)}`).toBe('evaluated');
  return obj(reply['values'], `${what}: values`);
}
export function v3Of(values: JsonObject, path: string, what: string): V3 {
  const a = arr(values[path], `${what}: ${path}`);
  expect(a.length, `${what}: ${path} holds three numbers`).toBe(3);
  return [num(a[0], `${what}: ${path}[0]`), num(a[1], `${what}: ${path}[1]`), num(a[2], `${what}: ${path}[2]`)];
}
export function childOf(values: JsonObject, what: string, path = CHILD): number {
  const c = values[path];
  expect(Number.isSafeInteger(c), `${what}: ${path} is a whole number of flicks, got ${brief(c)}`).toBe(true);
  return c as number;
}
export function issueCodes(reply: JsonObject): string[] {
  return (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject).map((i) => String(i['code']));
}

export interface State { pos: V3; linear: V3 }
export interface Row { step: number; kind: string; a: string; b: string | null }
export interface Kept { step: number; kind: string; target: string; input: string; from: string }
export interface Baked { steps: number; hashes: string[]; times: number[]; rows: Row[]; kept: Kept[]; bodies: Record<string, State[]>; raw: JsonObject }
const vec = (v: JsonValue | undefined, what: string): V3 => {
  const a = arr(v, what);
  return [num(a[0], `${what}[0]`), num(a[1], `${what}[1]`), num(a[2], `${what}[2]`)];
};
export function bakedOf(reply: JsonObject, what: string): Baked {
  expect(reply['ok'], `${what}: the world call answers its bake: ${brief(reply)}`).toBe(true);
  const hashes = arr(reply['step_hashes'], `${what}: step_hashes`).map((h, k) => {
    expect(h, `${what}: step_hashes[${k}] is a u64 as 16 hex`).toMatch(/^[0-9a-f]{16}$/);
    return h as string;
  });
  const steps = num(reply['steps'], `${what}: steps`);
  const times = arr(reply['step_times'], `${what}: step_times (each step's document flick)`).map((t, k) => {
    expect(Number.isSafeInteger(t), `${what}: step_times[${k}] is a whole number of flicks, got ${brief(t)}`).toBe(true);
    return t as number;
  });
  expect(times.length, `${what}: one step time per step hash`).toBe(hashes.length);
  const rows = arr(reply['occurrences'], `${what}: occurrences`).map((v, i) => {
    const o = obj(v, `${what}: occurrences[${i}]`);
    return { step: num(o['step'], `${what}: occurrences[${i}].step`), kind: String(o['kind']), a: String(o['a']), b: typeof o['b'] === 'string' ? o['b'] : null };
  });
  const kept = arr(reply['inputs'] ?? [], `${what}: inputs`).map((v, i) => {
    const o = obj(v, `${what}: inputs[${i}]`);
    return { step: num(o['step'], `${what}: inputs[${i}].step`), kind: String(o['kind']), target: String(o['target']), input: String(o['input']), from: String(o['from']) };
  });
  const bodies: Record<string, State[]> = {};
  for (const [id, list] of Object.entries(obj(reply['bodies'], `${what}: bodies`))) {
    bodies[id] = arr(list, `${what}: bodies.${id}`).map((s, k) => {
      const o = obj(s, `${what}: bodies.${id}[${k}]`);
      return { pos: vec(o['pos'], `${what}: bodies.${id}[${k}].pos`), linear: vec(o['linear'], `${what}: bodies.${id}[${k}].linear`) };
    });
  }
  return { steps, hashes, times, rows, kept, bodies, raw: reply };
}
export interface Checkpoint { step: number; hash: string }
export function checkpointsOf(reply: JsonObject, what: string): Checkpoint[] {
  expect(reply['ok'], `${what}: the world call answers its bake: ${brief(reply)}`).toBe(true);
  return arr(reply['checkpoints'], `${what}: checkpoints`).map((c, i) => {
    const o = obj(c, `${what}: checkpoints[${i}]`);
    const hash = str(o['full_hash'], `${what}: checkpoints[${i}].full_hash`);
    expect(hash, `${what}: checkpoints[${i}].full_hash is a SHA-256 as 64 hex`).toMatch(/^[0-9a-f]{64}$/);
    return { step: num(o['step'], `${what}: checkpoints[${i}].step`), hash };
  });
}
export const firstContact = (b: Baked, a: string, other: string): Row | undefined =>
  b.rows.find((r) => r.kind === 'contact_begin' && ((r.a === a && r.b === other) || (r.a === other && r.b === a)));

export const BALL = 'ball';
export const FLOOR = 'floor';
export const RADIUS = 0.1;
export const DROP = 4.905;
export const LAB = 'lab';
export function dropWorld(): JsonObject {
  return world({
    shapes: { slab: { kind: 'box', half: [5, 0.5, 5] }, sphere: { kind: 'sphere', radius: RADIUS } },
    bodies: { [FLOOR]: staticBox('slab', 'ground', [0, -0.5, 0]), [BALL]: dynamicBody('sphere', 'ground', [0, DROP + RADIUS, 0], { mass: 1, sleep: false }) },
    outputs: { [BALL]: poseOut(BALL) },
  });
}
export function dropDoc(p: Program, span: number, title = 'A ball dropped under a logic time remap'): JsonObject {
  return sceneDoc({
    title, span, programs: [p],
    items: { cam: camera([0, 3, 12], [0, 2, 0]), [BALL]: markBox([2 * RADIUS, 2 * RADIUS, 2 * RADIUS], [0, DROP + RADIUS, 0]), [LOGIC]: logicItem(p) },
    worlds: { [LAB]: dropWorld() },
    remaps: { [REMAP]: logicRemap(LAB) },
  });
}

export const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
};

export const HERO = 'hero';
export const CAPSULE_RADIUS = 0.3;
export const HALF_HEIGHT = 0.6;
export const OFFSET = 0.01;
export const STANDING = OFFSET + HALF_HEIGHT + CAPSULE_RADIUS;
export const heroBody = (pos: V3, character: JsonObject): JsonObject =>
  ({ kind: 'character', shapes: [{ shape: 'capsule', contact_material: 'slick' }], pose: { pos }, character });
export const CAPSULE: JsonObject = { kind: 'capsule', half_height: HALF_HEIGHT, radius: CAPSULE_RADIUS };

export const ARENA = 'arena';
export const SPARKS = 'sparks';
export const DEBRIS = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5'] as const;
export const FIXTURE_SPAN = 20;
export const FIXTURE_RATES: Schedule = [[0, 1], [180, 0.25], [300, 1], [480, 0.25], [600, 1], [660, 0], [720, 1], [840, 0.25], [960, 1]];
export const SPARKS_REMAP = 'slowmo_sparks';
export function fixtureProgram(): Program {
  return rulesProgram({
    name: 'focus', rates: FIXTURE_RATES,
    fires: [{ slot: 0, steps: [0] }, { slot: 4, steps: [240, 540, 900], numbers: [1] }, { slot: 16, steps: [170, 470, 830], numbers: [0] }],
  });
}
const LOOK_ID = 'arena-dusk';
const LOOK_BYTES = Buffer.from(JSON.stringify({
  id: LOOK_ID, description: 'A night arena: amber sparks, pale stone chunks and a blue hero on a dark floor.',
  palette: { night: '#0d0f16', chalk: '#e8eaf0', ash: '#8b90a0', amber: '#ffb347', slate: '#2c3242', azure: '#37b6ff', bone: '#d9d4c7' },
  roles: { ground: 'night', ink: 'chalk', muted: 'ash', accent: 'amber', floor: 'slate', hero: 'azure', stone: 'bone' },
}));
export const FIXTURE_LOOK: Stored = { name: LOOK_ID, bytes: LOOK_BYTES, sha: sha256(LOOK_BYTES) };
export function fixtureDoc(p: Program): JsonObject {
  const shapes: JsonObject = { ground: { kind: 'box', half: [40, 0.5, 6] }, capsule: CAPSULE, chunk: { kind: 'box', half: [0.2, 0.2, 0.2] } };
  const bodies: JsonObject = { [FLOOR]: staticBox('ground', 'ground', [10, -0.5, 0]), [HERO]: heroBody([-6, STANDING, 0], { rate: 'document' }) };
  DEBRIS.forEach((id, i) => { bodies[id] = dynamicBody('chunk', 'ground', [-2 + 3 * i, 0.2, -2.5], { mass: 1 }); });
  const inputs: JsonObject = {
    walk: { kind: 'move', targets: [HERO], on: { logic: LOGIC }, velocity: [1.5, 0, 0] },
    hop: { kind: 'jump', targets: [HERO], on: { logic: LOGIC } },
    burst: { kind: 'launch', targets: [...DEBRIS], on: { logic: LOGIC }, linear: [0.6, 7, -0.4], angular: [240, 90, 150] },
  };
  const outputs: JsonObject = { [HERO]: poseOut(HERO), ...Object.fromEntries(DEBRIS.map((id) => [id, poseOut(id)])) };
  const items: Record<string, JsonObject> = {
    cam: camera([5.25, 5, 10.9], [5.25, 1, -1], 76),
    ground_mark: markBox([80, 0.1, 12], [10, -0.05, 0], 'floor'),
    [HERO]: markBox([0.6, 1.8, 0.6], [-6, STANDING, 0], 'hero'),
    ...Object.fromEntries(DEBRIS.map((id, i) => [id, markBox([0.4, 0.4, 0.4], [-2 + 3 * i, 0.2, -2.5], 'stone')])),
    [SPARKS]: {
      kind: 'particles@1', at: { pos: [5.25, 0.1, 2] },
      params: { count: 256, life: 1.2, emit: { rate: 60 }, motion: { ballistic: { v0: [2, 5], gravity: [0, -G, 0], drag: 0.3 } }, draw: 'spark', size: 14, opacity: 1, color: [{ at: 0, role: 'accent' }, { at: 1, role: 'accent' }] },
    },
    [LOGIC]: logicItem(p, { [ARENA]: ['walk', 'hop', 'burst'] }),
  };
  return sceneDoc({
    title: 'Slow spans and a hold in a sword-and-shadow arena', span: FIXTURE_SPAN, fps: 30, programs: [p], effects: true, look: FIXTURE_LOOK, items,
    worlds: { [ARENA]: world({ shapes, bodies, inputs, outputs }) },
    remaps: { [REMAP]: logicRemap(ARENA), [SPARKS_REMAP]: logicRemap(SPARKS) },
  });
}
export const FIXTURE_PATHS: readonly string[] = [CHILD, `items/${HERO}/at/pos`, ...DEBRIS.map((id) => `items/${id}/at/pos`)];

export const TASTE = join(REPO, 'tests', 'acceptance', '5984', 'TASTE.json');
export const readTaste = (): JsonValue | null => (existsSync(TASTE) ? (JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue) : null);
