import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const ID = { lab: '#172.36bfe3c1', probe: '#172.4780d9da' } as const;
export const TIMEOUT = 3_600_000;

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

export const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 600): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: Json | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: Json | undefined, what: string): Json[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v)}`).toBe(true);
  return v as Json[];
}
export const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
function sorted(v: Json | undefined): Json {
  if (Array.isArray(v)) return v.map(sorted);
  if (isObject(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]));
  return v ?? null;
}
export const canon = (v: Json | undefined): string => JSON.stringify(sorted(v));

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: string, what: string): void {
  expect(failures.length, `${what}: the check fails the wrong program`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(named)), `${what}: a failure names ${named}; the failures: ${failures.slice(0, 8).join(' | ')}`).toBe(true);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function useShow(): () => string {
  let dir = '';
  let bin = '';
  let error = 'deep-show was not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-172r-bin-'));
    const args = ['build', '--locked', '--bin', 'deep-show'];
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env });
    if (r.error) { error = `cargo could not run: ${r.error.message}`; return; }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l));
      error = `cargo ${args.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`;
      return;
    }
    bin = join(dir, 'deep-show');
    copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
    error = '';
  }, TIMEOUT); // deadline: a first build of deep-show takes many minutes on a loaded machine
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, 'deep-show builds').toBe('');
    return bin;
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-172r-')); made.push(d); return d; };
}

export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: TIMEOUT - 600_000, killSignal: 'SIGKILL' }); // deadline: one scenario finishes well inside the test's hour
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  expect(timedOut, `${what}: deep-show run finished within its timeout`).toBe(false);
  expect(r.error?.message ?? '', `${what}: deep-show run ran`).toBe('');
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: deep-show run writes one answer line`).toBe(1);
  let out: Json;
  try { out = JSON.parse(lines[0]!) as Json; } catch { return expect.fail(`${what}: the answer line is not JSON: ${lines[0]!.slice(0, 500)}`); }
  const answer = obj(out, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-show run takes the scenario${sc['planted'] ? ` (planted ${String(sc['planted'])})` : ''}: ${show(answer, 3000)}`).toBe(true);
  const replies = arr(answer['replies'], `${what}: replies`).map((v, i) => obj(v, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return replies;
}

export const DOC = '01JB172W000000000000000001';
const SESSION = 'sess-172';
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
export function scenarioOf(evidence: string, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence, sessions: { [SESSION]: { thread: 'thread-172', name: 'Test agent: the web player', process: { pid: 4100, start: 1_000 } } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}), calls,
  };
}
export const present = (document: JsonObject): JsonObject => ({ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: DOC, document, include: ['issues'] });

export const FLICKS = 705_600_000;
export const STEP_RATE = 60;
export const STEP_FLICKS = FLICKS / STEP_RATE;
export const STEPS = 600;
export const KICKS: readonly number[] = Array.from({ length: 10 }, (_, j) => 10 + 60 * j);
export const SAMPLES: readonly number[] = Array.from({ length: 20 }, (_, i) => 15 + 30 * i);
export const TRACK: JsonObject[] = KICKS.map((k, j) => ({ t: k * STEP_FLICKS, seq: j, control: 'kick', value: 1, writer: 'you', player: 1 }));
export const scoreAt = (k: number): number => KICKS.filter((s) => s <= k).length;
export const WORLD = 'lab';
export const LOGIC = 'score';
export const READOUT = 'readout';
export const SCORE_VALUE = `${LOGIC}.points`;

const uleb = (n: number): number[] => {
  const out: number[] = [];
  let v = n;
  do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b); } while (v);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  let v = n;
  for (;;) {
    const b = v & 0x7f;
    v >>= 7;
    const done = (v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
};
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const label = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'utf8')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const sized = (body: number[]): number[] => [...uleb(body.length), ...body];
export const READS_AT = 1024;
export const WRITES_AT = 65_536;
export function scoreProgram(): Buffer {
  const i32const = (n: number): number[] => [0x41, ...sleb(n)];
  const load = [0x28, 0x02, 0x00];
  const step = [
    0x00,
    ...i32const(0), ...i32const(0), ...load, ...i32const(READS_AT), ...load, 0x6a, 0x36, 0x02, 0x00,
    ...i32const(WRITES_AT), ...i32const(0), ...load, 0xb8, 0x39, 0x03, 0x00,
    0x0b,
  ];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x02, 0x02]])),
    ...section(6, vec([[0x7f, 0x00, ...i32const(READS_AT), 0x0b], [0x7f, 0x00, ...i32const(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...label('memory'), 0x02, 0x00], [...label('reads_at'), 0x03, 0x00], [...label('writes_at'), 0x03, 0x01], [...label('init'), 0x00, 0x00], [...label('step'), 0x00, 0x01]])),
    ...section(10, vec([sized([0x00, 0x0b]), sized(step)])),
  ]);
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #172 acceptance tests.' };
function ordered(items: Record<string, JsonObject>): JsonObject {
  return Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
}
export function labDoc(program: string): JsonObject {
  const world: JsonObject = {
    kind: 'physics.world@1', dimensions: 3, step_rate: STEP_RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 172, mode: 'dynamic',
    capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 16, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    checkpoint: { every: 60 },
    contact_materials: { m: { friction: 0.5, restitution: 0.5, density: 1000 } },
    shapes: { slab: { kind: 'box', half: [4, 0.25, 4] }, ball: { kind: 'sphere', radius: 0.25 } },
    bodies: {
      ground: { kind: 'static', shapes: [{ shape: 'slab', contact_material: 'm' }], pose: { pos: [0, -0.25, 0] } },
      ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [0, 0.25, 0] }, mass: 1, sleep: false },
    },
    inputs: { kick: { kind: 'poke', targets: ['ball'], on: { control: 'kick', each: 'entry' }, push: [0, 3, 0] } },
    outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' } },
  };
  return {
    format: 1, profile: 'scene', title: 'Kick lab', description: 'The #172 acceptance tests\' lab: a ball kicked up from a slab, a logic item that keeps score and a readout of it.',
    size: [640, 360], seed: 172, camera: 'cam', transport: { span: '10s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', input: '^1', physics: '^1', logic: '^1' } },
    worlds: { [WORLD]: world },
    controls: { kick: { kind: 'press', class: 'document', label: 'Kick', role: 'button' } },
    data: { score_shown: { value: 0, source: 'story' } },
    drivers: { score_shown: { target: 'data/score_shown', expr: 'p', vars: { p: SCORE_VALUE } } },
    assets: { score_program: { sha256: program, license: LICENSE } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1.5, 6], target: [0, 0.75, 0], fov: 50, near: 0.1, far: 100 } },
      sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
      floor: { kind: 'mark.box@1', params: { size: [8, 0.5, 8] }, at: { pos: [0, -0.25, 0] } },
      ball: { kind: 'mark.sphere@1', params: { size: [0.5, 0.5, 0.5] }, at: { pos: [0, 0.25, 0] } },
      [LOGIC]: { kind: 'logic@1', params: { program, step_rate: STEP_RATE, reads: ['kick'], writes: { points: { type: 'f64' } } } },
      [READOUT]: { kind: 'text@1', params: { text: { counter: { source: 'score_shown', format: { precision: 0 }, tabular: true } }, font: 'body', size: 24, box: { w: 200, h: 32 } }, at: { pos: [-2.5, 2, 0] } },
    }),
  };
}

export interface Lab { dir: string; evidence: string; program: string }
export function makeLab(dir: string): Lab {
  const evidence = join(dir, 'evidence');
  const bytes = scoreProgram();
  const program = sha256(bytes);
  mkdirSync(join(evidence, program.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, program.slice(0, 2), program.slice(2)), bytes);
  return { dir, evidence, program };
}

export function exportLab(bin: string, lab: Lab, out: string, what: string, planted?: string): JsonObject {
  const calls = [present(labDoc(lab.program)), { call: 'export', doc: DOC, out, video: { codec: 'web' }, track: TRACK }];
  const replies = runShow(bin, scenarioOf(lab.evidence, calls, planted), what);
  const r = replies[1]!;
  expect(r['outcome'], `${what}: the lab is exported with video.codec web; the export answered ${show(r, 2000)}; presenting the lab answered ${show(replies[0], 1500)}`).toBe('exported');
  return obj(r['receipt'], `${what}: receipt`);
}
export function playerPath(receipt: JsonObject, what: string): string {
  const p = obj(receipt['player'], `${what}: receipt.player`)['path'];
  expect(typeof p, `${what}: receipt.player.path names the player file, got ${show(p)}`).toBe('string');
  return p as string;
}

export interface Probe { step: number; step_hash: string; checkpoint_hashes: Record<string, Record<string, string>>; values: JsonObject; backend: string | null; adapter: string | null }
export function probeOf(v: Json | undefined, what: string): Probe | string {
  if (!isObject(v)) return `${what}: probe() gave ${show(v, 300)}, not an object`;
  const step = v['step'];
  if (typeof step !== 'number' || !Number.isSafeInteger(step)) return `${what}: probe().step is ${show(step)}, not a whole number`;
  const hash = v['step_hash'];
  if (typeof hash !== 'string' || !/^[0-9a-f]+$/.test(hash)) return `${what}: probe().step_hash is ${show(hash)}, not lower-case hex`;
  const cps = v['checkpoint_hashes'];
  if (!isObject(cps)) return `${what}: probe().checkpoint_hashes is ${show(cps, 300)}, not an object`;
  const checkpoints: Record<string, Record<string, string>> = {};
  for (const [s, m] of Object.entries(cps)) {
    if (!/^\d+$/.test(s) || !isObject(m)) return `${what}: probe().checkpoint_hashes[${s}] is ${show(m, 300)}, not a step's hashes by ID`;
    const ids: Record<string, string> = {};
    for (const [id, h] of Object.entries(m)) {
      if (typeof h !== 'string' || !/^[0-9a-f]+$/.test(h)) return `${what}: probe().checkpoint_hashes[${s}][${id}] is ${show(h)}, not lower-case hex`;
      ids[id] = h;
    }
    checkpoints[s] = ids;
  }
  const values = v['values'];
  if (!isObject(values)) return `${what}: probe().values is ${show(values, 300)}, not an object`;
  const text = (x: Json | undefined): string | null => (typeof x === 'string' ? x : null);
  return { step, step_hash: hash, checkpoint_hashes: checkpoints, values, backend: text(v['backend']), adapter: text(v['adapter']) };
}

export function appProbes(bin: string, lab: Lab): Probe[] {
  const what = 'the app\'s probe of the lab';
  const calls = [present(labDoc(lab.program)), { call: 'probe', doc: DOC, track: TRACK, steps: STEPS }];
  const replies = runShow(bin, scenarioOf(lab.evidence, calls), what);
  const r = replies[1]!;
  expect(r['ok'], `${what}: the app answers ${show(r, 1500)}`).toBe(true);
  const list = arr(r['probes'], `${what}: probes`);
  expect(list.length, `${what}: one reading per step`).toBe(STEPS);
  return list.map((v, k) => {
    const p = probeOf(v, `${what} at step ${k}`);
    expect(typeof p === 'string' ? p : '', `${what} at step ${k} reads`).toBe('');
    expect((p as Probe).step, `${what}: reading ${k} is step ${k}`).toBe(k);
    return p as Probe;
  });
}

export function labFailures(app: readonly Probe[]): string[] {
  const f: string[] = [];
  for (const k of SAMPLES) {
    const v = app[k]!.values;
    if (v[SCORE_VALUE] !== scoreAt(k)) f.push(`the app's ${SCORE_VALUE} at step ${k} is ${show(v[SCORE_VALUE])}, not the ${scoreAt(k)} kicks the track holds by then`);
    if (typeof v[READOUT] !== 'string') f.push(`the app's ${READOUT} at step ${k} is ${show(v[READOUT])}, not its text`);
  }
  const distinct = new Set(SAMPLES.map((k) => app[k]!.step_hash)).size;
  if (distinct < 15) f.push(`only ${distinct} distinct step hashes at the 20 sampled steps; the ball is in the air at most of them`);
  const last = app[STEPS - 1]!.checkpoint_hashes;
  for (let s = 60; s < STEPS; s += 60) for (const id of [WORLD, LOGIC]) if (typeof last[String(s)]?.[id] !== 'string') f.push(`the app's reading at step ${STEPS - 1} holds no full-state hash of ${id} at checkpoint ${s}`);
  return f;
}

export function probeFailures(where: string, got: Probe, want: Probe, theirs: string, checkpoints: 'equal' | 'subset'): string[] {
  const f: string[] = [];
  if (got.step !== want.step) f.push(`${where}: probe() is at step ${got.step}, ${theirs} at ${want.step}`);
  if (got.step_hash !== want.step_hash) f.push(`${where}: step hash ${got.step_hash}, ${theirs} ${want.step_hash}`);
  const steps = new Set([...Object.keys(got.checkpoint_hashes), ...(checkpoints === 'equal' ? Object.keys(want.checkpoint_hashes) : [])]);
  for (const s of [...steps].sort((a, b) => Number(a) - Number(b))) {
    const g = got.checkpoint_hashes[s];
    const w = want.checkpoint_hashes[s];
    if (!w) { f.push(`${where}: a checkpoint at step ${s} that ${theirs} reading hasn't`); continue; }
    if (!g) { f.push(`${where}: no checkpoint at step ${s}, which ${theirs} reading holds`); continue; }
    for (const id of new Set([...Object.keys(g), ...Object.keys(w)])) {
      if (g[id] !== w[id]) f.push(`${where}: the full-state hash of ${id} at checkpoint ${s} is ${g[id] ?? 'missing'}, ${theirs} ${w[id] ?? 'missing'}`);
    }
  }
  if (canon(got.values) !== canon(want.values)) f.push(`${where}: evaluated data ${show(got.values, 400)}, ${theirs} ${show(want.values, 400)}`);
  return f;
}

export async function referenceMac(): Promise<void> {
  if (process.platform !== 'darwin') inconclusive(`platform ${process.platform}: the criterion compares the player with the app on a reference Mac`);
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as {
    fingerprint(): Record<string, unknown>;
    judgeLimit(a: unknown): { status: string; reason?: string };
  };
  const m = bench.fingerprint();
  const machine = { ...m, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: m['macosBuild'] ?? 'unread' };
  const j = bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: Array.from({ length: 5 }, () => ({ start: 0, end: 0 })) });
  if (j.status !== 'PASS') inconclusive(`this machine is not a reference Mac: ${j.reason ?? j.status}`);
}

export interface BundleRead { failures: string[]; files: Map<string, string>; player: string }
function walk(dir: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  if (!existsSync(dir)) return out;
  const visit = (d: string): void => {
    for (const e of readdirSync(d).sort()) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) visit(p); else out.set(relative(dir, p).split(sep).join('/'), readFileSync(p));
    }
  };
  visit(dir);
  return out;
}
export function readBundle(out: string, receipt: JsonObject): BundleRead {
  const failures: string[] = [];
  const files = new Map<string, string>();
  const listed = receipt['files'];
  if (!Array.isArray(listed)) failures.push(`the receipt lists no files: receipt.files is ${show(listed)}`);
  else for (const e of listed) {
    if (!isObject(e) || typeof e['path'] !== 'string' || typeof e['sha256'] !== 'string') { failures.push(`a receipt file entry is ${show(e)}, not {path, sha256}`); continue; }
    files.set(e['path'] as string, e['sha256'] as string);
  }
  const p = receipt['player'];
  let player = '';
  if (!isObject(p)) failures.push(`the receipt has no player: ${show(p)}`);
  else {
    for (const k of ['core_version', 'module_set_digest', 'hash', 'path']) if (typeof p[k] !== 'string' || p[k] === '') failures.push(`the receipt's player.${k} is ${show(p[k])}`);
    if (typeof p['path'] === 'string') player = p['path'] as string;
  }
  const disk = walk(out);
  for (const [path, want] of files) {
    const bytes = disk.get(path);
    if (!bytes) failures.push(`${path}: named by the receipt, missing from the bundle`);
    else if (sha256(bytes) !== want) failures.push(`${path}: its bytes hash to ${sha256(bytes)}, the receipt's hash is ${want}`);
  }
  for (const path of disk.keys()) if (!files.has(path)) failures.push(`${path}: in the bundle, not in the receipt`);
  if (!disk.has('index.html') || !files.has('index.html')) failures.push('index.html: the bundle\'s index page is missing or not in the receipt');
  if (player && isObject(p)) {
    const bytes = disk.get(player);
    if (!files.has(player)) failures.push(`${player}: the player file is not among the receipt's files`);
    if (!bytes) failures.push(`${player}: the player file is missing from the bundle`);
    else if (sha256(bytes) !== p['hash']) failures.push(`${player}: the player file's bytes hash to ${sha256(bytes)}, the receipt's player hash is ${show(p['hash'])}`);
    if (files.has(player) && files.get(player) !== p['hash']) failures.push(`${player}: the receipt lists the player file at ${files.get(player)}, its player hash is ${show(p['hash'])}`);
  }
  return { failures, files, player };
}

export interface Served { path: string; status: number; sha256: string }
export interface BundleServer { origin: string; log: Served[]; close(): Promise<void> }
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
export async function serve(folder: string): Promise<BundleServer> {
  const root = resolve(folder);
  const log: Served[] = [];
  const server = createServer((req, res) => {
    let rel = '';
    try { const name = decodeURIComponent(new URL(req.url ?? '/', 'http://bundle').pathname); rel = name === '/' ? 'index.html' : name.replace(/^\/+/, ''); } catch { rel = req.url ?? ''; }
    const file = resolve(root, rel);
    if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()) {
      const bytes = readFileSync(file);
      log.push({ path: rel, status: 200, sha256: sha256(bytes) });
      res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(bytes);
    } else {
      log.push({ path: rel, status: 404, sha256: '' });
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { origin: `http://127.0.0.1:${port}`, log, close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
}
export function servedFailures(log: readonly Served[], bundle: BundleRead): string[] {
  const f: string[] = [];
  for (const s of log) {
    if (s.path === 'favicon.ico' && !bundle.files.has(s.path)) continue;
    const want = bundle.files.get(s.path);
    if (want === undefined) f.push(`${s.path}: the page requested a file the receipt doesn't name (status ${s.status})`);
    else if (s.status !== 200 || s.sha256 !== want) f.push(`${s.path}: served ${s.status} with hash ${s.sha256 || 'none'}, the receipt's ${want}`);
  }
  if (!log.some((s) => s.path === bundle.player && s.status === 200)) f.push(`${bundle.player}: the page never loaded the player file the receipt names`);
  return f;
}

export const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--window-size=1280,720', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu',
  '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP * ~NOTFOUND',
];
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms)); // deadline: the fixed pause each poll below names

type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Message;
      if (m.id === undefined) return;
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.error) p?.fail(Error(m.error.message)); else p?.done(m.result ?? {});
    });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  send(method: string, params: Record<string, unknown> = {}, session = '', timeoutMs = 60_000): Promise<Record<string, unknown>> { // deadline: a DevTools command answers within a minute unless its caller names longer
    const id = ++this.n;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${timeoutMs} ms`)); }, timeoutMs); // deadline: a DevTools command that never answers fails, naming it
      this.pending.set(id, { done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  close(): void { this.ws.close(); }
}

const PLAYER = `document.querySelector('deep-player')`;
export interface PlayRun { readings: Json[]; final: Json; why: string | null }
export class WebPage {
  constructor(private readonly cdp: Protocol, private readonly session: string) {}
  async evaluate<T>(expression: string, timeoutMs = 60_000): Promise<T> { // deadline: a page script answers within a minute unless its caller names longer
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, this.session, timeoutMs);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  async whenReady(what: string): Promise<string | null> {
    const until = Date.now() + 120_000; // deadline: the lab reaches ready within two minutes in any run, far past its 3 s budget
    while (Date.now() < until) {
      const ready = await this.evaluate<boolean>(`(() => { const p = ${PLAYER}; return !!p && p.ready === true; })()`).catch(() => false);
      if (ready) return null;
      await sleep(100); // deadline: polls ready every 100 ms
    }
    const state = await this.evaluate<string>(`(() => { const p = ${PLAYER}; return p ? 'ready is ' + String(p.ready) : 'the page has no deep-player element'; })()`).catch((e: Error) => e.message);
    return `${what}: the player is not ready within 120 s (${state})`;
  }
  webgpu(): Promise<string> {
    return this.evaluate<string>(`(async () => { if (!navigator.gpu) return 'navigator.gpu is missing in headless Chrome'; const a = await navigator.gpu.requestAdapter(); return a ? '' : 'headless Chrome offers no WebGPU adapter'; })()`);
  }
  async play(calls: boolean, what: string): Promise<PlayRun> {
    const started = await this.evaluate<string>(`(() => {
      const p = ${PLAYER};
      if (!p) return 'the page has no deep-player element';
      if (typeof p.play !== 'function') return 'the player has no play()';
      const rec = { readings: [], ended: false, on: ${calls ? 'true' : 'false'}, error: '' };
      window.__deep172 = rec;
      p.addEventListener('ended', () => { rec.ended = true; });
      p.addEventListener('timeupdate', () => { if (!rec.on) return; try { rec.readings.push(p.probe()); } catch (e) { rec.error = String(e); } });
      const r = p.play();
      if (r && typeof r.catch === 'function') r.catch((e) => { rec.error = 'play() rejected: ' + String(e); });
      return '';
    })()`);
    if (started) return { readings: [], final: null, why: `${what}: ${started}` };
    const until = Date.now() + 300_000; // deadline: the 10 s lab plays to its end within five minutes in any run
    let ended = false;
    while (!ended && Date.now() < until) {
      await sleep(200); // deadline: polls the ended event every 200 ms
      ended = await this.evaluate<boolean>(`window.__deep172.ended === true`).catch(() => false);
    }
    const rec = await this.evaluate<{ readings: Json[]; error: string; final: Json; finalError: string }>(`(() => {
      const rec = window.__deep172; rec.on = false;
      let final = null, finalError = '';
      try { final = ${PLAYER}.probe(); } catch (e) { finalError = String(e); }
      return { readings: rec.readings, error: rec.error, final, finalError };
    })()`, 300_000); // deadline: 600 readings come back over the protocol within five minutes
    if (!ended) return { readings: rec.readings, final: rec.final, why: `${what}: the player fired no ended event within 300 s of play()${rec.error ? ` (${rec.error})` : ''}` };
    if (rec.error) return { readings: rec.readings, final: rec.final, why: `${what}: ${rec.error}` };
    if (rec.finalError) return { readings: rec.readings, final: rec.final, why: `${what}: probe() after the end threw ${rec.finalError}` };
    return { readings: rec.readings, final: rec.final, why: null };
  }
  async seek(step: number, what: string): Promise<Probe | string> {
    const t = (step + 0.5) / STEP_RATE;
    try {
      const v = await this.evaluate<Json>(`new Promise((done) => {
        const p = ${PLAYER};
        p.addEventListener('timeupdate', () => done(p.probe()), { once: true });
        p.currentTime = ${t};
      })`, 60_000); // deadline: a seek lands and fires timeupdate within a minute
      return probeOf(v, `${what}, seeked to ${t} s`);
    } catch (e) {
      return `${what}: the seek to ${t} s (step ${step}) failed: ${(e as Error).message}`;
    }
  }
}

export class Headless {
  private constructor(private readonly chrome: ChildProcess, private readonly cdp: Protocol, private readonly profile: string) {}
  static async open(): Promise<Headless> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME} (set CHROME_BIN); the lab plays in headless Chrome`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-172r-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore' });
    const portFile = join(profile, 'DevToolsActivePort');
    const until = Date.now() + 60_000; // deadline: Chrome opens its DevTools port within a minute
    while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
      if (Date.now() > until || chrome.exitCode !== null) { stop(chrome, profile); blocked(`${CHROME} opened no DevTools port within 60 s (exit ${String(chrome.exitCode)})`); }
      await sleep(100); // deadline: polls the port file every 100 ms
    }
    const [port, path] = readFileSync(portFile, 'utf8').split('\n');
    let cdp: Protocol;
    try { cdp = await Protocol.connect(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`); } catch (e) { stop(chrome, profile); return blocked((e as Error).message); }
    return new Headless(chrome, cdp, profile);
  }
  async open(url: string): Promise<WebPage> {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    await this.cdp.send('Page.enable', {}, sessionId);
    await this.cdp.send('Runtime.enable', {}, sessionId);
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
    await this.cdp.send('Page.navigate', { url }, sessionId);
    return new WebPage(this.cdp, sessionId);
  }
  async close(): Promise<void> {
    await this.cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined); // deadline: Chrome closes within 5 s or is stopped by its PID
    this.cdp.close();
    stop(this.chrome, this.profile);
  }
}
function stop(chrome: ChildProcess, profile: string): void {
  if (chrome.pid && chrome.exitCode === null) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { rmSync(profile, { recursive: true, force: true }); return; } }
  rmSync(profile, { recursive: true, force: true });
}

export async function withBrowser(out: string, body: (browser: Headless, server: BundleServer) => Promise<string[]>): Promise<string[]> {
  const server = await serve(out);
  try {
    const browser = await Headless.open();
    try { return await body(browser, server); } finally { await browser.close(); }
  } finally { await server.close(); }
}

export async function openLab(browser: Headless, server: BundleServer, what: string): Promise<WebPage | string> {
  const page = await browser.open(`${server.origin}/index.html`);
  const ready = await page.whenReady(what);
  if (ready) return ready;
  const gpu = await page.webgpu();
  if (gpu) blocked(gpu);
  return page;
}

export function byStep(readings: readonly Json[], what: string): { steps: Map<number, Probe>; failures: string[] } {
  const steps = new Map<number, Probe>();
  const failures: string[] = [];
  readings.forEach((v, i) => {
    const p = probeOf(v, `${what}, reading ${i}`);
    if (typeof p === 'string') { if (failures.length < 20) failures.push(p); return; }
    const seen = steps.get(p.step);
    if (!seen) steps.set(p.step, p);
    else failures.push(...probeFailures(`${what}: probe() read twice at step ${p.step}`, p, seen, 'the first reading\'s', 'equal'));
  });
  return { steps, failures };
}

export function backendFailures(p: Probe, where: string): string[] {
  const f: string[] = [];
  if (!p.backend || !/webgpu/i.test(p.backend)) f.push(`${where}: probe().backend is ${show(p.backend)}, not the WebGPU backend`);
  if (!p.adapter) f.push(`${where}: probe().adapter is ${show(p.adapter)}, not the adapter's name`);
  return f;
}
