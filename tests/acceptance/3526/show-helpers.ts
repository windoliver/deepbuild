import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));

export const ID = {
  ac3: '#3526.27dd3d72',
  ac4: '#3526.21cc6071',
  ac5: '#3526.b8ebab93',
} as const;

export const FLICKS = 705_600_000;
export const DIRT_IMAGE_BYTES = 256 * 256 * 4 * 8;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const short = (v: unknown, n = 600): string => {
  const s = JSON.stringify(v) ?? String(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export function none(problems: string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.join('\n  ')}`).toEqual([]);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMacos(what: string): void {
  if (process.platform !== 'darwin') inconclusive(`${what} draws on Metal, on macOS only; this is ${process.platform}`);
}

const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-show', '--bin', 'deep-gpu'];

export function useBins(): (name: 'deep-show' | 'deep-gpu') => string {
  let dir = '';
  let error = 'not built: the binaries draw on Metal and are built on macOS only';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${CARGO_ARGS.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading|Finished|scripts\/lease/.test(l)).join('\n').slice(0, 4000)}`;
    else {
      dir = mkdtempSync(join(tmpdir(), 'd3526-bin-'));
      for (const name of ['deep-show', 'deep-gpu']) copyFileSync(join(targetDir(), 'debug', name), join(dir, name));
      error = '';
    }
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return (name) => {
    expect(error, `it builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, name);
  };
}

const made: string[] = [];
export function scratch(prefix = 'd3526-'): string {
  const dir = realpathSync(mkdtempSync(join(existsSync('/tmp') ? '/tmp' : tmpdir(), prefix)));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

export function store(evidence: string, bytes: Uint8Array | string): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export const SESSION = 'sess-3526';
export const docId = (n: number): string => `01JB3526D0${String(n).padStart(16, '0')}`;

export function showScenario(evidence: string, docs: string[], calls: JsonObject[]): JsonObject {
  const panels: JsonObject = {};
  const map: JsonObject = {};
  docs.forEach((d, i) => {
    panels[`p${i + 1}`] = { rect: [0, 0, 640, 360] };
    map[d] = { panel: `p${i + 1}` };
  });
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-3526', name: 'Test agent: holders', process: { pid: 4352, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4352, ppid: 1, start: 1_000 }],
    panels,
    docs: map,
    calls,
  };
}

export function runShow(bin: string, scenario: JsonObject, what: string): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 5_400_000, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`${what}: deep-show run: ${run.error.message}`);
  expect(run.status, `${what}: deep-show run exits 0 (${run.signal ?? 'no signal'}); stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line for the one scenario line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true && Array.isArray(answer['replies']), `${what}: deep-show answers the scenario ok with its replies: ${short(answer, 2000)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'] as JsonValue[];
  expect(replies.length, `${what}: one reply per call`).toBe((scenario['calls'] as JsonValue[]).length);
  if (/"(unsupported_platform|gpu_unavailable|no_device)"/.test(lines[0]!)) inconclusive(`${what}: this machine could not draw it`);
  return replies.map((r) => (isObject(r) ? r : {}));
}

export const showCall = (doc: string, document: JsonObject, size: [number, number]): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'], size });
export const renderBack = (doc: string, rev: number, size: [number, number]): JsonObject =>
  ({ call: 'render_back', session: SESSION, doc, t: 0, rev, size });
export const FOOTPRINT: JsonObject = { call: 'footprint' };

export function snapshotSha(reply: JsonObject): string | null {
  const snaps = reply['snapshots'];
  const first = Array.isArray(snaps) ? snaps[0] : undefined;
  return isObject(first) && typeof first['sha256'] === 'string' && /^[0-9a-f]{64}$/.test(first['sha256']) ? first['sha256'] : null;
}

export interface Gauge { name: string; bytes: number; entries: number | null; bound: { entries: number; bytes: number } | null }
export interface Reading { heap: number | null; gauges: Gauge[] }

export function readingOf(reply: JsonObject | undefined, what: string): Reading {
  const r = reply?.['reading'];
  expect(isObject(r) && Array.isArray(r['gauges']), `${what}: {"call": "footprint"} answers the process's reading with its gauges: ${short(reply)}`).toBe(true);
  const reading = r as JsonObject;
  const gauges = (reading['gauges'] as JsonValue[]).filter(isObject).map((g) => {
    const b = g['bound'];
    return {
      name: String(g['name']),
      bytes: Number(g['bytes']),
      entries: typeof g['entries'] === 'number' ? g['entries'] : null,
      bound: isObject(b) && typeof b['entries'] === 'number' && typeof b['bytes'] === 'number' ? { entries: b['entries'], bytes: b['bytes'] } : null,
    };
  });
  return { heap: typeof reading['heap'] === 'number' ? reading['heap'] : null, gauges };
}

export function holderProblems(reading: Reading, name: string, churned: number, what: string): string[] {
  const g = reading.gauges.find((x) => x.name === name);
  if (!g) return [`${name}: the reading after ${churned} ${what} has no gauge for it; its gauges are ${short(reading.gauges.map((x) => x.name))}`];
  if (g.entries === null || g.bound === null) return [`${name}: its gauge row lacks its entries or its declared bounds: ${short(g)}`];
  const problems: string[] = [];
  if (g.bound.entries >= churned) problems.push(`${name}: its declared entry bound is ${g.bound.entries}, at or past the ${churned} ${what} the merge base keeps`);
  if (g.entries > g.bound.entries) problems.push(`${name}: ${g.entries} entries after ${churned} ${what}, past its declared entry bound of ${g.bound.entries}`);
  if (g.bytes > g.bound.bytes) problems.push(`${name}: ${g.bytes} B after ${churned} ${what}, past its declared byte bound of ${g.bound.bytes} B`);
  if (g.entries < 1) problems.push(`${name}: 0 entries, though the last of the ${churned} ${what} was just used`);
  return problems;
}

export const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };

export function look(id: string, extra: JsonObject = {}): JsonObject {
  return {
    id, format: 1, basis: 'drawing', license: 'Apache-2.0', description: 'An acceptance look for the holders of issue 3526.',
    palette: { paper: '#f2f0ea', ink: '#22252b', slate: '#8a9099', coal: '#14161a', brick: '#7a1f1f', sand: '#e0c060' },
    roles: { ground: 'paper', ink: 'ink', muted: 'slate', accent: 'brick', slate: 'slate', coal: 'coal', sand: 'sand' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto', ...extra,
  };
}

export function scene(title: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const ordered: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { ordered[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title, description: `${title}: an acceptance fixture for the holders of issue 3526.`,
    size, camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1' } }, ...extra, items: ordered,
  };
}

export const WRITER = 'agent:sess-3526';

export function runGpu(bin: string, out: string, calls: JsonObject[], what: string): { replies: JsonObject[]; peakFootprint: number } {
  const run = spawnSync('/usr/bin/time', ['-l', bin, 'run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 3_600_000, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`${what}: deep-gpu run: ${run.error.message}`);
  const stderr = run.stderr ?? '';
  expect(run.status, `${what}: deep-gpu run exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${stderr.slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l.startsWith('{'));
  expect(lines.length, `${what}: one answer line for the one input line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  const replies = isObject(answer) && answer['ok'] === true && Array.isArray(answer['replies']) ? answer['replies'] : null;
  expect(replies, `${what}: deep-gpu answers the scenario ok with its replies: ${short(answer, 2000)}`).not.toBeNull();
  expect(replies!.length, `${what}: one reply per call`).toBe(calls.length);
  const peak = /(\d+)\s+peak memory footprint/.exec(stderr);
  expect(peak, `${what}: /usr/bin/time -l reports the process's peak memory footprint: ${stderr.slice(-1500)}`).not.toBeNull();
  return { replies: replies!.map((r) => (isObject(r) ? r : {})), peakFootprint: Number(peak![1]) };
}

export const writeJson = (dir: string, name: string, value: JsonValue): string => {
  const p = join(dir, `${name}.json`);
  writeFileSync(p, JSON.stringify(value));
  return p;
};
export const readJson = (path: string): JsonValue => JSON.parse(readFileSync(path, 'utf8')) as JsonValue;
