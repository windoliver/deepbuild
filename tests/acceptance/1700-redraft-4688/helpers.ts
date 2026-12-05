import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const SHOW = 'deep-show';
export const CARGO_ARGS = ['build', '--locked', '--release', '-p', SHOW, '--bin', SHOW];
export const BUILD_MS = 960_000;
const RUN_MS = 60_000;

export const CORES = cpus().length;
export const PLANTED_LOAD = 4 * CORES + 1;
const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
Object.defineProperty(os, 'loadavg', { value: () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD], writable: true, configurable: true, enumerable: true });
syncBuiltinESMExports();
export const oneMinuteLoad = (): number => os.loadavg()[0] ?? Number.NaN;

export interface Load { start: number; end: number }
export interface IdleMark { at: number; ticks: unknown }
export interface Verdict { status: string; reason?: string }
export interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}
export const benchmark = async (): Promise<Benchmark> => (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

export async function fitness(machine: unknown): Promise<Verdict> {
  const { judgeLimit } = await benchmark();
  return judgeLimit({
    limit: 1,
    runs: [0, 0, 0, 0, 0],
    fingerprint: machine,
    loads: Array.from({ length: 5 }, () => ({ start: 0, end: 0 })),
    idle: Array.from({ length: 5 }, () => 1000 * CORES),
  });
}

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export interface Built { bin: string; error: string }
export function buildShow(dir: string): Built {
  const r = spawnSync('cargo', CARGO_ARGS, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    // deadline: a release build that hangs fails the file inside the lane's 20-minute cap instead of holding it
    timeout: BUILD_MS,
    killSignal: 'SIGKILL',
  });
  if (r.error) return { bin: '', error: `cargo ${CARGO_ARGS.join(' ')} could not finish: ${r.error.message}` };
  if (r.status !== 0) {
    const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(l));
    return { bin: '', error: `cargo ${CARGO_ARGS.join(' ')} exited ${String(r.status)}:\n${lines.join('\n').slice(-4000)}` };
  }
  const bin = join(dir, `${SHOW}-release`);
  copyFileSync(join(TARGET, 'release', SHOW), bin);
  return { bin, error: '' };
}

export function tempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}
export function removeDir(dir: string): void {
  if (dir) rmSync(dir, { recursive: true, force: true });
}

export interface Answer { replies: JsonObject[]; failures: string[] }
export function runShow(bin: string, scenario: JsonObject): Answer {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO,
    input: `${JSON.stringify(scenario)}\n`,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024,
    // deadline: a deep-show run that hangs fails its test instead of holding the lane
    timeout: RUN_MS,
    killSignal: 'SIGKILL',
  });
  if (r.error) return { replies: [], failures: [`${SHOW} run did not finish: ${r.error.message}`] };
  const stdout = r.stdout ?? '';
  if (r.status !== 0) return { replies: [], failures: [`${SHOW} run exited ${String(r.status)}: ${stdout.slice(0, 1500)} ${(r.stderr ?? '').slice(-3000)}`] };
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== 1) return { replies: [], failures: [`${SHOW} run printed ${lines.length} lines, not one answer line: ${stdout.slice(0, 1500)}`] };
  const out = JSON.parse(lines[0]!) as JsonValue;
  const list = isObject(out) && out['ok'] === true ? out['replies'] : undefined;
  if (!Array.isArray(list)) return { replies: [], failures: [`${SHOW} run refused the scenario: ${brief(out, 3000)}`] };
  const replies = list.filter(isObject);
  const calls = Array.isArray(scenario['calls']) ? scenario['calls'].length : 0;
  if (replies.length !== calls) return { replies, failures: [`${SHOW} run gave ${replies.length} replies to ${calls} calls: ${brief(out, 3000)}`] };
  return { replies, failures: [] };
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const SESSION = 'sess-alpha';
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];
export const DOC = ulid('01JB17D', 1);
const CLAIM = `claim:${ulid('01JB17C', 1)}`;
const SIZE: [number, number] = [640, 480];

export const TORUS = 'torus';
export const MAJOR = 1;
export const MINOR = 0.25;
export const RING = 100;
export const SEGMENTS = 500;
export const TRIANGLES = 100_000;

export function outline(): [number, number][] {
  return Array.from({ length: RING }, (_, j) => {
    const phi = (2 * Math.PI * j) / RING;
    return [MAJOR + MINOR * Math.cos(phi), MINOR * Math.sin(phi)];
  });
}
export const LIFT = -Math.min(...outline().map((p) => p[1]));

type V3 = [number, number, number];
const det = (a: V3, b: V3, c: V3): number =>
  a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);

export function torusVolume(): number {
  const o = outline();
  const ring = (r: number, y: number, k: number): V3 => {
    const a = 2 * Math.PI * (k / SEGMENTS);
    return [r * Math.cos(a), y, r * Math.sin(a)];
  };
  let six = 0;
  for (let i = 0; i < RING; i++) {
    const [ra, ya] = o[i]!;
    const [rb, yb] = o[(i + 1) % RING]!;
    for (let k = 0; k < SEGMENTS; k++) {
      const p0 = ring(ra, ya, k);
      const q0 = ring(rb, yb, k);
      const p1 = ring(ra, ya, k + 1);
      const q1 = ring(rb, yb, k + 1);
      six += det(p0, q0, q1) + det(p0, q1, p1);
    }
  }
  return Math.abs(six) / 6;
}

export function torusDocument(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [3, 2.5, 3], target: [0, LIFT, 0], fov: 40 } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.3, 0.3, 1], low: [0.3, 0.3, 0.3, 1], ambient_top: [0.4, 0.4, 0.4], ambient_low: [0.2, 0.2, 0.2] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1] }, at: { rot: [-40, 25, 0] } },
    clay: { kind: 'material@1', params: { base_color: [0.7, 0.7, 0.7], roughness: 0.6 } },
    [TORUS]: { kind: 'lathe@1', params: { outline: outline(), closed: true, segments: SEGMENTS }, at: { pos: [0, LIFT, 0] }, material: 'clay' },
  };
  const ordered: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { ordered[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title: 'A torus of 100,000 triangles',
    description: 'One closed part: a torus of radius 1 m and tube radius 0.25 m, turned from a 100-point ring in 500 segments, resting on the ground.',
    size: SIZE, camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1' } }, items: ordered,
  };
}

export interface Reading { name: string; reading: JsonValue; expect: JsonValue | null }
export function readings(): Reading[] {
  const volume = torusVolume();
  const half = Math.PI / SEGMENTS;
  return [
    { name: 'parts', reading: 'parts', expect: 1 },
    { name: 'closed', reading: 'closed', expect: true },
    { name: 'holes', reading: 'holes', expect: 1 },
    { name: 'volume', reading: 'volume', expect: [volume * (1 - 1e-9), volume * (1 + 1e-9)] },
    { name: 'section', reading: { section: { axis: 'y', at: LIFT + 0.1 } }, expect: 2 },
    { name: 'probe', reading: { probe: { from: [MAJOR * Math.cos(half), LIFT + 1, MAJOR * Math.sin(half)], dir: [0, -1, 0] } }, expect: true },
    { name: 'tips', reading: { tips: { axis: 'y' } }, expect: null },
    { name: 'rests', reading: { rests: { on: 'ground' } }, expect: true },
  ];
}

export interface Requirement { id: string; reading: Reading }
export function requirements(repeats: number): Requirement[] {
  const list = readings();
  const out: Requirement[] = [];
  for (let r = 0; r < repeats; r++) for (const reading of list) out.push({ id: `req:${ulid('01JB17Q', out.length + 1)}`, reading });
  return out;
}

export function scenarioOf(evidence: string, reqs: Requirement[], geometry: boolean): JsonObject {
  const check = (q: Requirement): JsonObject => {
    const c: JsonObject = { kind: 'geometry.shape', of: TORUS, readings: [q.reading.reading] };
    if (q.reading.expect !== null) c['expect'] = { [q.reading.name]: q.reading.expect };
    return c;
  };
  const calls: JsonObject[] = [
    { call: 'deep_show', session: SESSION, doc: DOC, document: torusDocument(), include: ['issues'], size: SIZE },
    { call: 'verdict', claim: CLAIM },
  ];
  if (geometry) calls.push({ call: 'geometry', doc: DOC, items: [TORUS], t: '0s' });
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: torus', process: { pid: 4100, start: 1_000 } } },
    processes: PROCESSES,
    panels: { main: { rect: [0, 0, SIZE[0], SIZE[1]] } },
    docs: { [DOC]: { panel: 'main' } },
    claims: { [CLAIM]: { session: SESSION, deliverables: [DOC], requirements: reqs.map((q) => ({ id: q.id, check: check(q) })) } },
    calls,
  };
}

export interface Timed { name: string; ms: number }
export function readRows(replies: JsonObject[], reqs: Requirement[]): { timed: Timed[]; failures: string[] } {
  const failures: string[] = [];
  const shown = replies[0];
  if (!shown || shown['outcome'] !== 'presented') failures.push(`the agent's deep_show of the torus is not presented: ${brief(shown, 3000)}`);
  const verdict = replies[1];
  const rows = verdict && Array.isArray(verdict['requirements']) ? verdict['requirements'].filter(isObject) : [];
  const timed: Timed[] = [];
  for (const q of reqs) {
    const row = rows.find((r) => r['id'] === q.id);
    if (!row) { failures.push(`the verdict has no row for ${q.id}, the ${q.reading.name} reading: ${brief(verdict)}`); continue; }
    const want = q.reading.expect === null ? 'INCONCLUSIVE' : 'PASS';
    if (row['result'] !== want) failures.push(`the ${q.reading.name} reading of the torus reads ${brief(row['result'])}, not ${want}: ${brief(row, 3000)}`);
    const results = Array.isArray(row['results']) ? row['results'].filter(isObject) : [];
    if (!results.some((x) => x['reading'] === q.reading.name)) failures.push(`the ${q.reading.name} row holds no result for its reading: ${brief(row, 3000)}`);
    const timing = row['timing'];
    const ms = isObject(timing) ? timing['check_ms'] : undefined;
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) failures.push(`the ${q.reading.name} row reports no timing.check_ms: ${brief(timing)}`);
    else timed.push({ name: q.reading.name, ms });
  }
  return { timed, failures };
}

export function trianglesOf(reply: JsonObject | undefined): string[] {
  const rows = reply && Array.isArray(reply['items']) ? reply['items'].filter(isObject) : [];
  const row = rows.find((r) => r['id'] === TORUS);
  const indices = row && Array.isArray(row['indices']) ? row['indices'] : null;
  if (!indices) return [`the geometry call gives no indices for the torus: ${brief(reply)}`];
  return indices.length === 3 * TRIANGLES ? [] : [`the torus holds ${indices.length / 3} triangles, not ${TRIANGLES}`];
}
