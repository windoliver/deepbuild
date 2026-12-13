import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const BIN = 'deep-gpu';

export const AC = {
  1: '#263.75db1aa6', 2: '#263.2628c7c1', 3: '#263.8df0c2c9', 4: '#263.b6540100', 5: '#263.54104235',
  6: '#263.ceb7863c', 7: '#263.c1ec1317', 8: '#263.bf98fcdc', 9: '#263.205bbbdf',
} as const;

export type Planted =
  | 'paint_blends_growing_stamp' | 'paint_stores_last_stamp' | 'paint_coverage_before_order' | 'paint_folds_unconfirmed'
  | 'paint_refold_marks_partial_final' | 'paint_unwrap_padding_4' | 'paint_class_exact';

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export const objs = (v: JsonValue | undefined, what: string): JsonObject[] => arr(v, what).map((x, i) => obj(x, `${what}[${i}]`));
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${shown(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${shown(v)}`).toBe('string');
  return v as string;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function failsNaming(problems: string[], names: (string | RegExp)[], what: string): void {
  expect(problems.length, `${what} fails`).toBeGreaterThan(0);
  const text = problems.join('\n');
  for (const n of names) {
    if (typeof n === 'string') expect(text, `${what}'s failure names ${n}`).toContain(n);
    else expect(text, `${what}'s failure names ${String(n)}`).toMatch(n);
  }
}

function cargoBuild(): string {
  const args = ['build', '--locked', '--bin', BIN];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
export function useBin(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-263-bin-'));
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', BIN), join(dir, BIN));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo build --locked --bin ${BIN}`).toBe('');
    return join(dir, BIN);
  };
}
export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-263-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function run(bin: string, out: string, calls: JsonObject[], planted?: Planted, timeoutMs = 3_000_000): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${bin} ${args.join(' ')}: ${r.error.message}`);
  const stdout = r.stdout ?? '';
  const name = `${BIN} ${args.join(' ')}`;
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  let answer: JsonValue;
  try { answer = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${name}: the answer is JSON: ${lines[0]!.slice(0, 1500)}`); }
  const a = obj(answer, `${name}: the answer`);
  expect(a['ok'], `${name} refused the scenario: ${shown(a)}`).toBe(true);
  const replies = objs(a['replies'], 'run: replies');
  expect(replies.length, 'run: one reply per call').toBe(calls.length);
  return replies;
}
export function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}
export function refusalIssues(reply: JsonObject, what: string): JsonObject[] {
  expect(reply['code'], `${what} is refused at check: ${shown(reply)}`).toBe('refused');
  return objs(reply['issues'], `${what}: issues`);
}

const sh = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
export function requireGpu(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer runs on macOS's Metal device, the reference platform; this is ${process.platform}`);
}
const REFERENCE_MACS = ['Mac15,7', 'Mac15,12'];
export function requireReferenceMac(): string {
  requireGpu();
  let model = '';
  try { model = sh('sysctl', '-n', 'hw.model'); } catch { model = ''; }
  if (!REFERENCE_MACS.includes(model)) inconclusive(`not a reference Mac (Mac15,7 or Mac15,12): hw.model is ${model || 'unread'}`);
  return model;
}
export const loadPerCore = (): number => loadavg()[0]! / cpus().length;
export function judge(name: string, runs: number[], limit: number): void {
  requireReferenceMac();
  expect(runs.length, `${name}: five runs`).toBe(5);
  const margin = Math.max(0.05, (Math.max(...runs) - Math.min(...runs)) / limit);
  const line = `${name}: ${runs.map((r) => r.toFixed(3)).join(', ')} against ${limit} (margin ${(margin * 100).toFixed(0)}%, load ${loadPerCore().toFixed(2)} a core)`;
  console.log(line);
  if (runs.every((r) => r <= limit)) return;
  if (loadPerCore() > 1) inconclusive(`under load: ${line}`);
  expect(runs.every((r) => r > limit * (1 + margin)), `FAIL ${line}`).toBe(false);
  inconclusive(line);
}

export const RATE = 60;
export const LOGIC = 'splats';
export const LIST = `${LOGIC}.occurrences`;
export const LAYER = 'paint';
export const KEY = `${LAYER}.key`;
export const SHAPES = ['blob', 'band', 'drip', 'speck'] as const;

export interface Stamp { step: number; seat: number; team: number; tone: number; pos: [number, number, number]; radius: number; shape: number }
export function stampRows(stamps: Stamp[]): JsonObject[] {
  const sorted = [...stamps].sort((x, y) => x.step - y.step || x.seat - y.seat);
  const seen = new Map<string, number>();
  return sorted.map((s) => {
    const k = `${s.step}:${s.seat}`;
    const b = seen.get(k) ?? 0;
    seen.set(k, b + 1);
    return { t: s.step / RATE, step: s.step, kind: 'splat', a: s.seat, b, team: s.team, tone: s.tone, pos: s.pos, radius: s.radius, shape: s.shape };
  });
}
export function seeded(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const FLOOR = { id: 'floor', size: [12, 0.25, 12] as [number, number, number] };
export const FLOOR_TOP = FLOOR.size[1] / 2;
export function floorStamps(count: number, steps: number, seats: number, seed: number): Stamp[] {
  const r = seeded(seed);
  return Array.from({ length: count }, (_, i) => {
    const seat = i % seats;
    return {
      step: Math.floor(r() * steps), seat, team: seat % 2, tone: Math.round(r() * 1000) / 1000,
      pos: [Math.round((r() - 0.5) * 11 * 1000) / 1000, FLOOR_TOP, Math.round((r() - 0.5) * 11 * 1000) / 1000],
      radius: Math.round((0.2 + r() * 0.4) * 1000) / 1000, shape: Math.floor(r() * SHAPES.length),
    };
  });
}

export interface PaintSpec { id?: string; onto: string[]; density: number; size: 2048 | 4096; shapes?: string[] }
export function paintItem(p: PaintSpec): JsonObject {
  return { kind: 'paint.layer@1', params: { onto: p.onto, density: p.density, size: p.size, stamps: { list: LIST, kind: 'splat' }, shapes: p.shapes ?? [...SHAPES] } };
}
export function splatsItem(): JsonObject {
  return {
    kind: 'logic@1',
    params: {
      step_rate: RATE,
      emits: { splat: { fields: { team: 'i32', tone: 'f64', pos: 'vec3', radius: 'f64', shape: 'i32' }, max_per_step: 1024 } },
    },
  };
}
export interface DocSpec {
  id: string; boxes: { id: string; size: [number, number, number]; pos: [number, number, number] }[]; layers: PaintSpec[]; stamps: Stamp[];
  seconds: number; cls?: string; shapes?: JsonObject | undefined;
}
export function paintDoc(d: DocSpec): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 9, 9], target: [0, 0, 0], fov: 50 } },
  };
  for (const b of d.boxes) items[b.id] = { kind: 'mark.box@1', params: { size: b.size, paint: { fill: { role: 'accent' } } }, at: { pos: b.pos } };
  items[LOGIC] = splatsItem();
  for (const l of d.layers) items[l.id ?? LAYER] = paintItem(l);
  const withIds: JsonObject = {};
  let n = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(n++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id: d.id, profile: 'scene', title: d.id, description: `${d.id}: a #263 acceptance fixture.`, size: [64, 64], camera: 'cam',
    transport: { span: `${d.seconds}s` }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: d.cls ?? 'showpiece' },
    layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items: withIds,
    occurrences: { [LIST]: stampRows(d.stamps) }, ...(d.shapes ? { shapes: d.shapes } : {}),
  };
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const p = join(dir, name);
  writeFileSync(p, JSON.stringify(value));
  return p;
}
export const floorDoc = (id: string, stamps: Stamp[], seconds: number, size: 2048 | 4096 = 2048): JsonObject => paintDoc({
  id, boxes: [{ id: FLOOR.id, size: FLOOR.size, pos: [0, 0, 0] }], layers: [{ onto: [FLOOR.id], density: 80, size }], stamps, seconds,
});

export const LOOK: JsonObject = JSON.parse(readFileSync(join(HERE, 'fixtures', 'look.json'), 'utf8')) as JsonObject;
export const view3dCall = (spec: JsonObject): JsonObject => ({ call: 'view3d', look: LOOK, size: [64, 64], fps: 60, ...spec });

export interface Chart { item: string; face: string; rect: [number, number, number, number] }
export interface Probe { face: string; texel: [number, number]; key: number }
export interface PaintRow { step: number; settling: boolean; canonical: boolean; settleMs: number | null; foldMs: number | null; bytes: JsonObject | null; charts: Chart[]; probes: Probe[] }
export interface Read { file: string; count: number | null }
export interface V3Frame { index: number; frame: number; final: string | null; read: Map<string, Read>; paint: PaintRow | null; raw: JsonObject }

function paintRow(v: JsonValue | undefined, at: string): PaintRow | null {
  if (!isObject(v)) return null;
  const charts = Array.isArray(v['charts']) ? objs(v['charts'], `${at}.charts`).map((c, i) => {
    const rect = arr(c['rect'], `${at}.charts[${i}].rect`).map((x, j) => num(x, `${at}.charts[${i}].rect[${j}]`));
    return { item: str(c['item'], `${at}.charts[${i}].item`), face: str(c['face'], `${at}.charts[${i}].face`), rect: rect as [number, number, number, number] };
  }) : [];
  const probes = Array.isArray(v['probes']) ? objs(v['probes'], `${at}.probes`).map((p, i) => {
    const texel = arr(p['texel'], `${at}.probes[${i}].texel`).map((x, j) => num(x, `${at}.probes[${i}].texel[${j}]`));
    return { face: str(p['face'], `${at}.probes[${i}].face`), texel: texel as [number, number], key: num(p['key'], `${at}.probes[${i}].key`) };
  }) : [];
  return {
    step: num(v['step'], `${at}.step`), settling: v['settling'] === true, canonical: v['canonical'] === true,
    settleMs: typeof v['settle_ms'] === 'number' ? v['settle_ms'] : null, foldMs: typeof v['fold_ms'] === 'number' ? v['fold_ms'] : null,
    bytes: isObject(v['bytes']) ? v['bytes'] : null, charts, probes,
  };
}
export function view3dFrames(reply: JsonObject, what: string, layer = LAYER): V3Frame[] {
  answered(reply, what);
  return objs(reply['frames'], `${what}: frames`).map((f, index) => {
    const at = `${what}: frames[${index}]`;
    const read = new Map(Object.entries(isObject(f['read']) ? f['read'] : {}).map(([k, v]) => {
      const r = obj(v, `${at}.read.${k}`);
      return [k, { file: str(r['file'], `${at}.read.${k}.file`), count: typeof r['count'] === 'number' ? r['count'] : null }];
    }));
    const paint = isObject(f['paint']) ? paintRow(f['paint'][layer], `${at}.paint.${layer}`) : null;
    return { index, frame: num(f['frame'], `${at}.frame`), final: typeof f['final'] === 'string' ? f['final'] : null, read, paint, raw: f };
  });
}
export const framesNumbered = (frames: V3Frame[], n: number): V3Frame[] => frames.filter((f) => f.frame === n);
export function paintOn(f: V3Frame, what: string): PaintRow {
  expect(f.paint, `${what}: frame ${f.frame} (reply entry ${f.index}) reports paint.${LAYER}: ${shown(f.raw)}`).not.toBeNull();
  return f.paint!;
}

export interface Layer { hash: string; keys: Uint32Array }
export function layerOf(out: string, f: V3Frame, what: string, read = KEY): Layer {
  const r = f.read.get(read);
  expect(r, `${what}: frame ${f.frame} (reply entry ${f.index}) read ${read}`).toBeDefined();
  expect(r!.file, `${what}: the key file is named by its SHA-256`).toMatch(SHA);
  const b = readFileSync(join(out, `${r!.file}.u32`));
  expect(sha256(b), `${what}: the key file's SHA-256 is its name`).toBe(r!.file);
  return { hash: r!.file, keys: new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) };
}
export const stampOf = (key: number): number => key >>> 8;
export const coverageOf = (key: number): number => key & 0xff;
export const painted = (l: Layer): number => l.keys.reduce((n, k) => n + (k !== 0 ? 1 : 0), 0);
export function firstDifference(a: Layer, b: Layer, side: number): string {
  let n = 0;
  let first = -1;
  for (let i = 0; i < a.keys.length; i++) if (a.keys[i] !== b.keys[i]) { n++; if (first < 0) first = i; }
  if (first < 0) return a.keys.length === b.keys.length ? 'no texel differs' : `${a.keys.length} texels against ${b.keys.length}`;
  const ka = a.keys[first]!; const kb = b.keys[first]!;
  return `${n} texels differ; first at texel (${first % side}, ${Math.floor(first / side)}): stamp ${stampOf(ka)} at coverage ${coverageOf(ka)} against stamp ${stampOf(kb)} at coverage ${coverageOf(kb)}`;
}

export interface Fingerprint { os: string; gpu: string; driver: string; wgpu: string }
export interface Golden { verdict: string; reason: string | null; cls: string | null; fingerprint: Fingerprint; recorded: Fingerprint | null; numbers: JsonObject | null; raw: JsonObject }
export const blessState = (store: string, fixture: string, state: string): JsonObject =>
  ({ call: 'decide', via: 'you', store, decision: { bless: { fixture, state } } });
export const goldenState = (store: string, fixture: string, view3d: JsonObject, environment?: Partial<Fingerprint>): JsonObject =>
  ({ call: 'golden', store, fixture, oracle: 'hash', view3d, read: KEY, ...(environment ? { environment } : {}) });
export function goldenReply(reply: JsonObject, what: string): Golden {
  answered(reply, what);
  const fp = (v: JsonValue | undefined, w: string): Fingerprint => {
    const o = obj(v, w);
    return { os: str(o['os'], `${w}.os`), gpu: str(o['gpu'], `${w}.gpu`), driver: str(o['driver'], `${w}.driver`), wgpu: str(o['wgpu'], `${w}.wgpu`) };
  };
  const g = isObject(reply['golden']) ? reply['golden'] : null;
  return {
    verdict: str(reply['verdict'], `${what}: verdict`), reason: typeof reply['reason'] === 'string' ? reply['reason'] : null,
    cls: typeof reply['class'] === 'string' ? reply['class'] : null, fingerprint: fp(reply['fingerprint'], `${what}: fingerprint`),
    recorded: g && isObject(g['fingerprint']) ? fp(g['fingerprint'], `${what}: golden.fingerprint`) : null,
    numbers: isObject(reply['numbers']) ? reply['numbers'] : null, raw: reply,
  };
}

function chunks(png: Buffer, what: string): { type: string; data: Buffer }[] {
  expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${what} is a PNG`).toBe(true);
  const out: { type: string; data: Buffer }[] = [];
  for (let o = 8; o < png.length;) {
    const len = png.readUInt32BE(o);
    out.push({ type: png.toString('latin1', o + 4, o + 8), data: png.subarray(o + 8, o + 8 + len) });
    o += 12 + len;
  }
  return out;
}
function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), body])) >>> 0, 0);
  return Buffer.concat([head, body, crc]);
}
export function apng(frames: Buffer[], fps: number, what: string): Buffer {
  const parsed = frames.map((f, i) => chunks(f, `${what}: frame ${i}`));
  const ihdr = parsed[0]!.find((c) => c.type === 'IHDR')!.data;
  parsed.forEach((p, i) => expect(p.find((c) => c.type === 'IHDR')?.data.equals(ihdr), `${what}: frame ${i} has the first frame's size and format`).toBe(true));
  const width = ihdr.readUInt32BE(0); const height = ihdr.readUInt32BE(4);
  const actl = Buffer.alloc(8); actl.writeUInt32BE(frames.length, 0);
  const extra = parsed[0]!.filter((c) => !['IHDR', 'IDAT', 'IEND', 'acTL', 'fcTL', 'fdAT'].includes(c.type)).map((c) => chunk(c.type, c.data));
  const parts: Buffer[] = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), ...extra, chunk('acTL', actl)];
  let seq = 0;
  parsed.forEach((p, i) => {
    const fctl = Buffer.alloc(26);
    fctl.writeUInt32BE(seq++, 0); fctl.writeUInt32BE(width, 4); fctl.writeUInt32BE(height, 8); fctl.writeUInt16BE(1, 20); fctl.writeUInt16BE(fps, 22);
    parts.push(chunk('fcTL', fctl));
    const data = Buffer.concat(p.filter((c) => c.type === 'IDAT').map((c) => c.data));
    if (i === 0) parts.push(chunk('IDAT', data));
    else { const s = Buffer.alloc(4); s.writeUInt32BE(seq++, 0); parts.push(chunk('fdAT', Buffer.concat([s, data]))); }
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
