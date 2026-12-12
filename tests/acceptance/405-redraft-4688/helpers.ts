import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const ID = '#405.17969a94';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[]; tmpdir: () => string };

export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${brief(v)}`).toBe(true);
  return v as number;
}

export type Machine = { [key: string]: string | number | boolean | null };
export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string }
export interface Bench {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
}

export async function benchmark(): Promise<Bench> {
  return (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
}

export const PLANTED_LOAD = os.cpus().length * 2 + 1;
export function plantLoad(): () => void {
  const real = os.loadavg;
  os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
  syncBuiltinESMExports();
  return () => {
    os.loadavg = real;
    syncBuiltinESMExports();
  };
}
const loadNow = (): number => os.loadavg()[0] ?? Number.NaN;

export function unfit(bench: Bench, m: Machine): string[] {
  const out: string[] = [];
  if (!bench.references.some((r) => r.model === m['model'] && r.chip === m['chip'] && r.memoryBytes === m['memoryBytes']))
    out.push(`model ${brief(m['model'] ?? null)}, chip ${brief(m['chip'] ?? null)}, memory ${brief(m['memoryBytes'] ?? null)}: none of ${bench.references.map((r) => r.name).join(', ')}`);
  if (m['power'] !== 'ac') out.push(`power is ${brief(m['power'] ?? null)}, not mains`);
  if (m['lowPowerMode'] !== false) out.push(`Low Power Mode is ${brief(m['lowPowerMode'] ?? null)}`);
  if (m['thermalState'] !== 'nominal') out.push(`thermal state is ${brief(m['thermalState'] ?? null)}`);
  if (!m['macosBuild']) out.push('the macOS build is missing');
  return out;
}

let built: { bin: string; error: string } | null = null;
let binDir = '';
const folders: string[] = [];

export function showBinary(): string {
  if (!built) {
    binDir = mkdtempSync(join(os.tmpdir(), 'deep-405-redraft-4688-bin-'));
    const args = ['build', '--locked', '--release', '-p', SHOW, '--bin', SHOW];
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: process.env });
    if (r.error) built = { bin: '', error: `cargo could not run: ${r.error.message}` };
    else if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      built = { bin: '', error: `cargo ${args.join(' ')} failed:\n${lines.join('\n').slice(-4000)}` };
    } else {
      const bin = join(binDir, SHOW);
      copyFileSync(join(TARGET, 'release', SHOW), bin);
      built = { bin, error: '' };
    }
  }
  expect(built.error, 'the release binary builds: cargo build --locked --release -p deep-show --bin deep-show').toBe('');
  return built.bin;
}

export function cleanUp(): void {
  for (const d of folders.splice(0)) rmSync(d, { recursive: true, force: true });
  if (binDir) rmSync(binDir, { recursive: true, force: true });
  binDir = '';
  built = null;
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const DOC = ulid('01JB0405D', 1);
export const claimId = (n: number): string => `claim:${ulid('01JB0405C', n)}`;
export const reqId = (n: number): string => `req:${ulid('01JB0405Q', n)}`;
export const SESSION = 'sess-alpha';

export const PARTS = 1000;
export const EDGE = 0.1;
export const SHIFT = 0.05;
export const partId = (k: number): string => `p${String(k).padStart(4, '0')}`;
export const PLANTED_PAIR = [partId(899), partId(999)];
export const BASE_PART = partId(0);

export function figure(): JsonObject {
  const items: JsonObject = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [3, 2.5, 3.5], target: [0.45, 0.5, 0.45], fov: 40 } },
  };
  for (let k = 0; k < PARTS; k++) {
    const [x, y, z] = [Math.floor(k / 100), Math.floor(k / 10) % 10, k % 10];
    const id = partId(k);
    items[id] = {
      id, kind: 'mark.box@1', name: `Part ${k}`, order: `b${String(k).padStart(4, '0')}`,
      params: { size: [EDGE, EDGE, EDGE], paint: { fill: { role: 'accent' } } },
      at: { pos: [x * EDGE - (k === PARTS - 1 ? SHIFT : 0), y * EDGE + EDGE / 2, z * EDGE] },
    };
  }
  return {
    format: 1, profile: 'figure', title: 'A 1,000-part figure', description: 'A cube of 1,000 touching parts: a #405 acceptance fixture.',
    size: [640, 480], camera: 'cam', requires: { modules: { scene3d: '^1' } }, items,
  };
}

export const AUDIT_CHECK: JsonObject = { kind: 'geometry.audit', floating: [BASE_PART] };
export const HASH_CHECK: JsonObject = { kind: 'document.determinism', at_times: ['0s'] };

export function scenario(evidence: string, check: JsonObject, count: number): JsonObject {
  const claims: JsonObject = {};
  const calls: JsonValue[] = [{ call: 'deep_show', session: SESSION, doc: DOC, document: figure(), include: ['issues'] }];
  for (let i = 1; i <= count; i++) {
    claims[claimId(i)] = { session: SESSION, deliverables: [DOC], requirements: [{ id: reqId(i), check }] };
    calls.push({ call: 'verdict', claim: claimId(i) });
  }
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: figure', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main' } },
    claims, calls,
  };
}

export interface Timed { rows: JsonObject[]; idle: number | null; load: Load; wallMs: number }

export function timedRun(bench: Bench, bin: string, check: JsonObject, count: number, what: string): Timed {
  const evidence = mkdtempSync(join(os.tmpdir(), 'deep-405-redraft-4688-'));
  folders.push(evidence);
  const input = `${JSON.stringify(scenario(evidence, check, count))}\n`;
  const start = loadNow();
  const mark = bench.idleMark();
  const t0 = performance.now();
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: one deep-show process auditing or hashing a 1,000-part figure a few times; 10 minutes is far past any run
    timeout: 600_000,
  });
  const wallMs = performance.now() - t0;
  const idle = bench.idleSince(mark);
  const end = loadNow();
  rmSync(evidence, { recursive: true, force: true });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${SHOW} run: ${r.error.message}`);
  expect(timedOut, `${what}: ${SHOW} run finished within its timeout`).toBe(false);
  expect(r.status, `${what}: ${SHOW} run exits 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: ${SHOW} run answers ok: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((v, i) => obj(v, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(count + 1);
  expect(replies[0]!['outcome'], `${what}: the figure is presented: ${brief(replies[0])}`).toBe('presented');
  const rows = replies.slice(1).map((v, i) => {
    const list = arr(v['requirements'], `${what}: verdict ${i + 1}: requirements`).filter(isObject);
    const row = list.find((x) => x['id'] === reqId(i + 1));
    expect(row, `${what}: verdict ${i + 1} has a row for ${reqId(i + 1)}: ${brief(v)}`).toBeDefined();
    return row!;
  });
  return { rows, idle, load: { start, end }, wallMs };
}

export function judged(bench: Bench, what: string, limit: number, runs: number[], timed: Timed[], skip: (note: string) => never): void {
  const machine = bench.fingerprint();
  const idle = timed.map((t) => t.idle);
  const loads = timed.map((t) => t.load);
  const v = bench.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const shown = `${what}: judgeLimit read ${v.status} on runs ${brief(runs)} against ${limit}, with idle ${brief(idle)} thousandths of a core and the planted loads ${brief(loads)} (each run's wall time ${brief(timed.map((t) => Math.round(t.wallMs)))} ms): ${v.reason ?? ''}`;
  if (v.status === 'BLOCKED') throw Error(`BLOCKED: ${shown}`);
  if (v.status === 'INCONCLUSIVE') {
    const off = unfit(bench, machine);
    const loaded = idle.flatMap((i, k) => (i === null || i < 1000 ? [`run ${k + 1} left ${i === null ? 'unread' : i / 1000} cores idle`] : []));
    if (off.length || loaded.length) skip(`INCONCLUSIVE: ${[...off, ...loaded].join('; ')}: ${shown}`);
  }
  expect(v.status, `a fit reference Mac whose every run left one core or more idle decides the budget: ${shown}`).not.toBe('INCONCLUSIVE');
  expect(v.status, shown).toBe('PASS');
}
