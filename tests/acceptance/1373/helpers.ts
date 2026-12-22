import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V2 = [number, number];
export type V3 = [number, number, number];
export type Size = [number, number];
export type LonLat = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

export const TIMEOUT = 1_140_000;
const HOOK_TIMEOUT = 300_000;
const RUN_TIMEOUT = 900_000;

export type Planted = 'measure_document_units' | 'rise_keeps_exaggeration' | 'slope_keeps_exaggeration';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`deep-show screen draws the app's window on macOS; this is ${process.platform}`);
}
export const at = (v: JsonValue | undefined, ...keys: string[]): JsonValue | undefined => {
  let cur: JsonValue | undefined = v;
  for (const k of keys) cur = isObject(cur) ? cur[k] : undefined;
  return cur;
};
const num = (v: JsonValue | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const FLICKS = 705_600_000;
export const MS = FLICKS / 1000;
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
const DISPLAY: Size = [2560, 1600];
export const REFERENCE_WINDOW: Size = [1512, 982];
export const REFERENCE_SCALE = 2;
const WINDOW_DISPLAY: Size = [1728, 1117];

const BUILD_ARGS = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
function build(to: string): string {
  const r = spawnSync('cargo', BUILD_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) {
    const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l));
    return `cargo ${BUILD_ARGS.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`;
  }
  copyFileSync(join(TARGET, 'debug', 'deep-show'), to);
  return '';
}
export function useShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1373-bin-'));
    error = build(join(dir, 'deep-show'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `the binary builds: cargo ${BUILD_ARGS.join(' ')}`).toBe('');
    return join(dir, 'deep-show');
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); }, HOOK_TIMEOUT);
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1373-')); made.push(d); return d; };
}

const SESSION = 'sess-1373';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-1373', name: 'Test agent: measure on a map', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
const DOC = (n: number): string => `01JB1373D${String(n).padStart(17, '0')}`;
const PANEL = 'p1';

export interface ScenarioOptions { planted?: Planted; window?: Size }
export function scenario(evidence: string, doc: string, size: Size, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { [PANEL]: { rect: [0, 0, size[0], size[1]] } }, docs: { [doc]: { panel: PANEL } },
    clock: CLOCK, display: o.window ? WINDOW_DISPLAY : DISPLAY, ...(o.window ? { window: o.window } : {}), ...(o.planted ? { planted: o.planted } : {}), calls,
  };
}
export interface Answer { ok: boolean; replies: JsonObject[]; raw: JsonValue }
export function runShow(bin: string, sc: JsonObject, what: string): Answer {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${what}: deep-show run ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? 'did not finish within its timeout' : `could not run: ${r.error.message}`}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let raw: JsonValue;
  try { raw = JSON.parse(lines[lines.length - 1] ?? '') as JsonValue; } catch { throw Error(`${what}: deep-show run wrote no JSON answer (exit ${String(r.status)}, ${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`); }
  const ok = isObject(raw) && raw['ok'] === true;
  const list = isObject(raw) && Array.isArray(raw['replies']) ? raw['replies'].filter(isObject) : [];
  if (ok && list.length !== (sc['calls'] as JsonValue[]).length) throw Error(`${what}: deep-show run answered ${list.length} replies to ${(sc['calls'] as JsonValue[]).length} calls`);
  return { ok, replies: list, raw };
}
export function runScreen(bin: string, sc: JsonObject, out: string, t: number, scale: number, what: string): JsonObject {
  const r = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify({ ...sc, out, t, scale })}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${what}: deep-show screen could not run: ${r.error.message}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let raw: JsonValue;
  try { raw = JSON.parse(lines[lines.length - 1] ?? '') as JsonValue; } catch { throw Error(`${what}: deep-show screen wrote no JSON answer (exit ${String(r.status)}); stderr: ${(r.stderr ?? '').slice(-1500)}`); }
  if (isObject(raw) && raw['code'] === 'unsupported_platform') inconclusive(`${what}: the app's window draws on macOS; this is ${process.platform}`);
  return isObject(raw) ? raw : { ok: false, answer: raw };
}
export function pngSize(b: Uint8Array): Size | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || sig.some((v, i) => b[i] !== v)) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return [view.getUint32(16), view.getUint32(20)];
}

export class Script {
  readonly calls: JsonObject[] = [];
  private t = 0;
  private add(c: JsonObject, gap: number): number {
    this.t += Math.round(gap);
    this.calls.push({ ...c, at: this.t });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 706); }
  input(event: JsonObject, gap = 100 * MS): number { return this.add({ call: 'input', panel: PANEL, event }, gap); }
  measure(on: boolean): number { return this.input({ type: 'control', control: 'measure', value: on }); }
  click(p: V2): number {
    this.input({ type: 'down', pos: p, button: 'primary' }, 200 * MS);
    return this.input({ type: 'up', pos: p, button: 'primary' }, 60 * MS);
  }
  hover(p: V2): number { return this.input({ type: 'move', pos: p }, 120 * MS); }
}

export function notPresented(reply: JsonObject | undefined): string {
  if (!reply) return 'no reply';
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const errors = issues.filter((i) => i['severity'] === 'error').map((i) => `${String(i['code'])} at ${String(i['path'])}`);
  if (reply['outcome'] !== 'presented') return `outcome ${show(reply['outcome'])}${errors.length ? `, errors: ${errors.join('; ')}` : `: ${show(reply, 800)}`}`;
  return errors.length ? `presented with errors: ${errors.join('; ')}` : '';
}

export interface Placed { item: string; point: V3 }
export interface Geo { lon: number | null; lat: number | null; elevation_m: number | null; slope_deg: number | null; aspect_deg: number | null }
export interface Reading { km: number | null; rise_m: number | null; geo: Geo | null; why: string | null }
export interface Measure { on: boolean | null; a: Placed | null; b: Placed | null; reading: Reading | null; raw: JsonValue | undefined }
const v3Of = (v: JsonValue | undefined): V3 | null =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[] as V3) : null;
function placedOf(v: JsonValue | undefined): Placed | null {
  const point = v3Of(at(v, 'point'));
  const item = at(v, 'item');
  return point && typeof item === 'string' ? { item, point } : null;
}
const GEO_FIELDS = ['lon', 'lat', 'elevation_m', 'slope_deg', 'aspect_deg'] as const;
function geoOf(v: JsonValue | undefined): Geo | null {
  if (!isObject(v)) return null;
  return { lon: num(v['lon']), lat: num(v['lat']), elevation_m: num(v['elevation_m']), slope_deg: num(v['slope_deg']), aspect_deg: num(v['aspect_deg']) };
}
function measureOf(v: JsonValue | undefined): Measure {
  const r = at(v, 'reading');
  const why = at(r, 'why');
  return {
    on: typeof at(v, 'on') === 'boolean' ? (at(v, 'on') as boolean) : null,
    a: placedOf(at(v, 'a')), b: placedOf(at(v, 'b')),
    reading: isObject(r) ? { km: num(r['km']), rise_m: num(r['rise_m']), geo: geoOf(r['geo']), why: typeof why === 'string' && why.trim() !== '' ? why : null } : null,
    raw: v,
  };
}
export const measureIn = (reply: JsonObject | undefined): Measure => measureOf(at(reply, 'state', 'measure'));
export const numbersIn = (g: Geo | null): string[] => (g ? GEO_FIELDS.filter((k) => g[k] !== null) : []);
export const readingText = (m: Measure): string => `state.measure is ${show(m.raw, 1200)}`;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export const fmt = (p: readonly number[]): string => `(${p.map((v) => v.toFixed(3)).join(', ')})`;

export interface Above { position: V3; target: V3; viewWidth: number; size: Size }
export function toScreen(c: Above, p: V3): V2 {
  const f = unit(sub(c.target, c.position));
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const d = sub(p, c.position);
  const k = c.size[0] / c.viewWidth;
  return [Math.round((c.size[0] / 2 + dot(d, r) * k) * 64) / 64, Math.round((c.size[1] / 2 - dot(d, u) * k) * 64) / 64];
}
export const metresPerPx = (c: Above): number => c.viewWidth / c.size[0];

const R_KM = 6371.0088;
const DEG = Math.PI / 180;
export function geoKm([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const h = Math.sin(((lat2 - lat1) * DEG) / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(((lon2 - lon1) * DEG) / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}
export type MapKind = 'albers' | 'mercator';
export interface MapSpec { kind: MapKind; center: LonLat; parallels: [number, number]; mPerKm: number }
export function onPlate(m: MapSpec, [lon, lat]: LonLat): V2 {
  const dl = (lon - m.center[0]) * DEG;
  if (m.kind === 'mercator') {
    const c = Math.cos(m.center[1] * DEG);
    const y = c * (Math.asinh(Math.tan(lat * DEG)) - Math.asinh(Math.tan(m.center[1] * DEG)));
    return [m.mPerKm * R_KM * c * dl, -m.mPerKm * R_KM * y];
  }
  const [s1, s2] = m.parallels.map((p) => Math.sin(p * DEG)) as [number, number];
  const n = (s1 + s2) / 2;
  const k = Math.cos(m.parallels[0] * DEG) ** 2 + 2 * n * s1;
  const r0 = Math.sqrt(k - 2 * n * Math.sin(m.center[1] * DEG)) / n;
  const rho = Math.sqrt(k - 2 * n * Math.sin(lat * DEG)) / n;
  return [m.mPerKm * R_KM * rho * Math.sin(n * dl), -m.mPerKm * R_KM * (r0 - rho * Math.cos(n * dl))];
}
export interface Plate { size: Size; spacing: number }
export function snapClearance(p: Plate, [x, z]: V2): number {
  const half = p.spacing / 2;
  const off = (v: number, origin: number): number => { const q = (((v - origin) % half) + half) % half; return Math.min(q, half - q); };
  return Math.hypot(off(x, -p.size[0] / 2), off(z, -p.size[1] / 2));
}
export const aspectApart = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

const ordered = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }]));
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 35, 0] } };
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.45, 0.6, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } };
const STONE: JsonObject = { kind: 'material@1', params: { base_color: [0.62, 0.6, 0.55, 1], roughness: 0.8, double_sided: true } };
export const RELIEF = 3;
const RELIEF_NOTE: JsonObject = { kind: 'overlay.text@1', params: { anchor: 'corner', role: 'caption', template: 'heights drawn {factor}× real', show: true } };

export interface Fixture { id: string; size: Size; cam: Above; map: MapSpec; plate: Plate; document: JsonObject }
interface Spec { n: number; title: string; cam: Above; map: MapSpec; plate: Plate; height: string; tile: number; extra?: Record<string, JsonObject> }
function geoScene(s: Spec): Fixture {
  const id = DOC(s.n);
  const camera: JsonObject = { kind: 'camera@1', params: { projection: 'orthographic', position: s.cam.position, target: s.cam.target, view_width: s.cam.viewWidth, near: 1, far: 20_000 } };
  const projection: JsonObject = {
    kind: 'projection@1',
    params: {
      kind: s.map.kind, center: s.map.center, ...(s.map.kind === 'albers' ? { parallels: s.map.parallels } : {}), scale: s.map.mPerKm,
      placement: { plate: { plate: 'ground', scale: s.map.mPerKm, exaggerate: { factor: RELIEF, disclose: 'relief_note' } } },
    },
  };
  const ground: JsonObject = { kind: 'plate@1', params: { terrain: { height: s.height, size: s.plate.size, spacing: s.plate.spacing, tile: s.tile, lod_levels: 1 } } };
  const document: JsonObject = {
    format: 1, id, profile: 'scene', title: s.title, description: `${s.title}: a fixture of the map measure's acceptance tests.`, size: s.cam.size, seed: 1373, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1', input: '^1' } },
    viewer_tools: { measure: true },
    items: ordered({ cam: camera, sky: SKY, sun: SUN, stone: STONE, ground, map: projection, relief_note: RELIEF_NOTE, ...(s.extra ?? {}) }),
  };
  return { id, size: s.cam.size, cam: s.cam, map: s.map, plate: s.plate, document };
}

export const PICKS: [LonLat, LonLat] = [[108, 34], [112, 34]];
export const EXPECTED_KM = 368.7;
const FLAT_PLATE: Plate = { size: [6400, 4800], spacing: 800 };
const mapOf = (kind: MapKind, mPerKm: number): MapSpec => ({ kind, center: [110, 35.25], parallels: [25, 47], mPerKm });
const flatCam = (size: Size): Above => ({ position: [0, 9000, 9], target: [0, 0, 0], viewWidth: 7200, size });
export function flatMap(n: number, kind: MapKind, size: Size = [1200, 900]): Fixture {
  return geoScene({ n, title: `A flat plate on ${kind} at 10 m a km`, cam: flatCam(size), map: mapOf(kind, 10), plate: FLAT_PLATE, height: '0', tile: 1600 });
}
export const TERRACE = { low: [-2000, 600, 0] as V3, high: [2000, -600, 0] as V3, rise: 300 };
export function terraces(n: number): Fixture {
  return geoScene({
    n, title: 'Two terraces 300 m apart in height, drawn three times taller', cam: flatCam([1200, 900]), map: mapOf('albers', 10), plate: FLAT_PLATE,
    height: `${TERRACE.rise} * min(1, max(0, (position.x + 800) / 1600))`, tile: 1600,
  });
}
export const CONE = { radius: 800, slope: 30, probe: 400 };
const CONE_PLATE: Plate = { size: [2000, 2000], spacing: 5 };
export const BLOCK = { size: [300, 100, 300] as V3, pos: [1300, 0, 0] as V3 };
export function cone(n: number, size: Size = [900, 900]): Fixture {
  const k = Math.tan((CONE.slope * Math.PI) / 180);
  return geoScene({
    n, title: 'A cone of real slope 30° drawn three times taller', cam: { position: [0, 9000, 9], target: [0, 0, 0], viewWidth: 3600, size }, map: mapOf('albers', 1000), plate: CONE_PLATE,
    height: `${k} * max(0, ${CONE.radius} - length(position))`, tile: 500,
    extra: { block: { kind: 'slab@1', role: 'part', params: { size: BLOCK.size }, at: { pos: BLOCK.pos }, material: 'stone' } },
  });
}
export const FLANKS = { north: 0, east: 90, south: 180, west: 270, northeast: 45, southwest: 225 } as const;
export function flankPoint(aspect: number, r = CONE.probe): V3 {
  const a = (aspect * Math.PI) / 180;
  return [r * Math.sin(a), 0, -r * Math.cos(a)];
}
export const BLOCK_TOP: V3 = [BLOCK.pos[0], BLOCK.size[1], BLOCK.pos[2]];
