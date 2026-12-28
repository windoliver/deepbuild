import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CITY_ITEMS = 5_000;
export const NAMING = 600;
export const CAP = 400;
export const LIMIT_MS = 50;
export const EXTRA_QUERIES = 100;
export const SHARED = 'shared_mat';
export const DOC = '01JB1801R00000000000000001';
const SESSION = 'sess-alpha';
const BOXES = CITY_ITEMS - 5;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
const CORES = cpus().length;
export const PINNED_LOAD = 4 * CORES;
os.loadavg = (): number[] => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();
export const cores = (): number => CORES;
export const oneMinuteLoad = (): number => os.loadavg()[0] ?? Number.NaN;

export interface IdleMark { at: number; ticks: unknown }
export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string }
export interface Bench {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}
export const benchmark = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

export function fitReferenceMac(bench: Bench, machine: unknown): Verdict {
  return bench.judgeLimit({
    limit: 1,
    runs: [0, 0, 0, 0, 0],
    fingerprint: machine,
    loads: [0, 1, 2, 3, 4].map(() => ({ start: 0, end: 0 })),
    idle: [0, 1, 2, 3, 4].map(() => CORES * 1000),
  });
}

export function folder(): { path: string; done: () => void } {
  const path = mkdtempSync(join(tmpdir(), 'deep-1801-redraft-'));
  return { path, done: () => rmSync(path, { recursive: true, force: true }) };
}

export function releaseShow(dir: string): string {
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const args = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  const r = spawnSync('cargo', args, {
    cwd: REPO,
    env: { ...process.env, RUSTC_WRAPPER: '' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // deadline: one release build of deep-show, a no-op when target/release holds a fresh one
    timeout: 590_000,
  });
  if (r.error || r.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-3000)}`);
  const path = join(dir, 'deep-show-release');
  copyFileSync(join(target, 'release', 'deep-show'), path);
  return path;
}

export const namers = (): string[] => Array.from({ length: NAMING }, (_, j) => `b${String(Math.floor((j * BOXES) / NAMING)).padStart(4, '0')}`);

export function cityDoc(): JsonObject {
  const sharing = new Set(namers());
  const items: JsonObject = {};
  let order = 0;
  const add = (id: string, item: JsonObject): void => {
    items[id] = { id, name: id, order: `a${String(order++).padStart(5, '0')}`, layer: 'main', ...item };
  };
  add('cam', { kind: 'camera@1', params: { projection: 'perspective', position: [800, 60, -200], target: [800, 0, 800], fov: 60, near: 0.1, far: 5000 } });
  add('sky', { kind: 'sky@1', params: { top: [0.35, 0.5, 0.75, 1], low: [0.75, 0.82, 0.9, 1], ambient_top: [0.25, 0.3, 0.35], ambient_low: [0.1, 0.1, 0.1] } });
  add('sun', { kind: 'light.sun@1', at: { rot: [-40, 30, 0] }, params: { illuminance: 3, color: [1, 1, 1], shadow: false } });
  add(SHARED, { kind: 'material@1', params: { base_color: [0.62, 0.55, 0.48, 1], roughness: 0.9 } });
  add('plain_mat', { kind: 'material@1', params: { base_color: [0.5, 0.52, 0.56, 1], roughness: 0.9 } });
  for (let k = 0; k < BOXES; k++) {
    const id = `b${String(k).padStart(4, '0')}`;
    const h = 10 + (k % 7) * 3;
    add(id, { kind: 'mark.box@1', params: { size: [20, h, 20] }, at: { pos: [(k % 50) * 32 + 16, h / 2, Math.floor(k / 50) * 32 + 16] }, material: sharing.has(id) ? SHARED : 'plain_mat' });
  }
  return {
    format: 1, profile: 'scene', title: 'City', description: 'A city of 5,000 items, 600 of them in one shared material.', size: [1280, 720], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent:thread-alpha', title: 'Main', order: 'a0' } }, items,
  };
}

export const refsTo = (): JsonObject => ({ call: 'deep_query', session: SESSION, doc: DOC, what: 'refs_to', target: SHARED, cap: CAP });

export function scenario(evidence: string, city: JsonObject, queries: number): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: city', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main', document: city } },
    calls: Array.from({ length: queries }, () => refsTo()),
  };
}

export interface Ran { ms: number; replies: JsonObject[]; problem: string }

export function runShow(bin: string, input: string, calls: number): Ran {
  const at = performance.now();
  const r = spawnSync(bin, ['run'], {
    cwd: REPO,
    input,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    killSignal: 'SIGKILL',
    // deadline: one deep-show run of a 5,000-item city and its queries
    timeout: 50_000,
  });
  const ms = performance.now() - at;
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  if (r.error || r.status !== 0 || lines.length !== 1) return { ms, replies: [], problem: `deep-show run exited ${String(r.status)} (${r.error?.message ?? 'no error'}), ${lines.length} lines: ${(r.stderr ?? '').slice(-2000)}` };
  let answer: JsonValue;
  try {
    answer = JSON.parse(lines[0] ?? '') as JsonValue;
  } catch {
    return { ms, replies: [], problem: `the answer line isn't JSON: ${(lines[0] ?? '').slice(0, 1500)}` };
  }
  const list = isObject(answer) && answer['ok'] === true ? answer['replies'] : undefined;
  if (!Array.isArray(list)) return { ms, replies: [], problem: `deep-show refused the scenario: ${brief(answer)}` };
  const replies = list.filter(isObject);
  if (replies.length !== calls) return { ms, replies, problem: `${replies.length} replies to ${calls} calls` };
  return { ms, replies, problem: '' };
}

export interface Read { rows: JsonObject[]; coverage: JsonObject }

export function readOf(reply: JsonObject): Read | string {
  const rows = reply['rows'];
  const coverage = reply['coverage'];
  if (!Array.isArray(rows) || !isObject(coverage)) return `refs_to answered no rows and coverage block: ${brief(reply)}`;
  return { rows: rows.filter(isObject), coverage };
}

export function wrongRows(read: Read): string[] {
  const named = new Set(namers().map((id) => `items/${id}`));
  const seen = new Set<string>();
  const wrong: string[] = [];
  for (const r of read.rows) {
    const row = typeof r['row'] === 'string' ? r['row'] : '';
    if (!named.has(row)) wrong.push(`a row that doesn't name ${SHARED}: ${brief(r, 300)}`);
    else if (r['path'] !== `${row}/material` || r['kind'] !== 'material') wrong.push(`${row}: not its material field of kind material: ${brief(r, 300)}`);
    if (seen.has(row)) wrong.push(`${row} twice`);
    seen.add(row);
  }
  return wrong;
}

export function capped(reply: JsonObject | undefined): string {
  if (reply === undefined) return 'no reply';
  const read = readOf(reply);
  if (typeof read === 'string') return read;
  const wrong = wrongRows(read);
  if (read.rows.length !== CAP || read.coverage['rows_total'] !== NAMING || wrong.length) {
    return `${read.rows.length} rows, coverage ${brief(read.coverage, 400)}; ${wrong.slice(0, 5).join('; ')}`;
  }
  return '';
}
