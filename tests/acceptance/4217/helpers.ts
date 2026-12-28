import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
const BUILD_TIMEOUT = 7_200_000;

export const AC = {
  1: 'AC1 #4217.504e70f0',
  2: 'AC2 #4217.c4df9627',
  3: 'AC3 #4217.87990cc5',
  4: 'AC4 #4217.78ee9ad7',
} as const;

export const tilde = (text: string): string => text.split(homedir()).join('~');
export const shown = (v: unknown, n = 1500): string => tilde(JSON.stringify(v)?.slice(0, n) ?? 'undefined');
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${shown(v, 200)}`).toBe(true);
  return v as number;
}
export function canon(v: JsonValue | undefined): string {
  if (v === undefined) return 'undefined';
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObject(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
export const load = (): number => loadavg()[0]!;

const quiet = (stderr: string): string =>
  tilde(stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n')).slice(-4000);
const cargoEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  ...process.env,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...extra,
});
const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

function buildChange(): { bin: string; error: string } {
  const run = spawnSync('cargo', ['build', '--release', '--locked', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv() });
  const bin = join(REPO, 'target', 'release', 'deep-show');
  if (run.error) return { bin, error: `cargo could not run: ${run.error.message}` };
  if (run.status !== 0) return { bin, error: `cargo build --release --locked --bin deep-show failed in the checkout:\n${quiet(run.stderr)}` };
  return { bin, error: '' };
}

export function mergeBase(): string {
  const r = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
  const commit = (r.stdout ?? '').trim();
  if (r.status !== 0 || !/^[0-9a-f]{40}$/.test(commit)) blocked(`this checkout has no merge base with origin/main: ${(r.stderr ?? '').trim().split('\n')[0] ?? ''}`);
  return commit;
}

function archive(commit: string, into: string): Promise<string> {
  return new Promise((resolve) => {
    const from = spawn('git', ['archive', '--format=tar', commit], { cwd: REPO, env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    const to = spawn('tar', ['-x', '-C', into], { stdio: ['pipe', 'ignore', 'pipe'] });
    let errors = '';
    const codes: (number | null)[] = [];
    const ended = (code: number | null): void => {
      codes.push(code);
      if (codes.length === 2) resolve(codes.every((c) => c === 0) ? '' : `git archive ${commit} | tar -x exited ${codes.join(' and ')}: ${errors.slice(0, 2000)}`);
    };
    from.stderr.on('data', (d: Buffer) => { errors += d.toString(); });
    to.stderr.on('data', (d: Buffer) => { errors += d.toString(); });
    to.stdin.on('error', () => { errors += 'tar closed its input early\n'; });
    from.on('error', (e) => resolve(`git could not run: ${e.message}`));
    to.on('error', (e) => resolve(`tar could not run: ${e.message}`));
    from.on('close', ended);
    to.on('close', ended);
    from.stdout.pipe(to.stdin);
  });
}

export const BASE_ROOT = join(REPO, 'target', 'acceptance-4217-base');

async function buildBase(): Promise<{ bin: string; commit: string; error: string }> {
  let commit = '';
  try { commit = mergeBase(); } catch (e) { return { bin: '', commit, error: (e as Error).message }; }
  const tree = join(BASE_ROOT, `${commit}-tree`);
  const target = join(BASE_ROOT, commit);
  const bin = join(target, 'release', 'deep-show');
  if (!existsSync(join(tree, 'Cargo.lock'))) {
    const partial = `${tree}.partial`;
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(partial, { recursive: true });
    const said = await archive(commit, partial);
    if (said) return { bin, commit, error: `the merge base's tree at ${commit.slice(0, 9)} is written from git archive: ${said}` };
    renameSync(partial, tree);
  }
  const run = spawnSync('cargo', ['build', '--release', '--locked', '--bin', 'deep-show'], { cwd: tree, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv({ CARGO_TARGET_DIR: target }) });
  if (run.error) return { bin, commit, error: `cargo could not run to build the merge base's deep-show: ${run.error.message}` };
  if (run.status !== 0) return { bin, commit, error: `the merge base's deep-show at ${commit.slice(0, 9)} doesn't build:\n${quiet(run.stderr)}` };
  return { bin, commit, error: '' };
}

export interface Bins { change: () => string; base: () => string; baseCommit: () => string }
export function useBins(withBase: boolean): Bins {
  let change = { bin: '', error: 'not built' };
  let base = { bin: '', commit: '', error: 'not built' };
  beforeAll(async () => {
    change = buildChange();
    if (withBase) base = await buildBase();
  }, BUILD_TIMEOUT);
  return {
    change: () => { expect(change.error, 'the change\'s release deep-show builds').toBe(''); return change.bin; },
    base: () => { expect(base.error, 'the merge base\'s release deep-show builds').toBe(''); return base.bin; },
    baseCommit: () => base.commit,
  };
}

export function useDirs(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-4217-')); made.push(d); return d; };
}

export interface Answer { ok: boolean; out: JsonObject; replies: JsonObject[] }
export function runScenario(bin: string, sc: JsonObject, what: string): Answer {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2048 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.error, `${what}: deep-show run ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '');
  let parsed: JsonValue = null;
  try { parsed = JSON.parse(lines[0] ?? 'null') as JsonValue; } catch { parsed = lines[0] ?? null; }
  expect(isObject(parsed), `${what}: deep-show run answers one JSON object (exit ${r.status}); stdout: ${shown(stdout, 800)}; stderr: ${tilde((r.stderr ?? '').slice(-1500))}`).toBe(true);
  const out = parsed as JsonObject;
  const ok = out['ok'] === true;
  const replies = ok ? arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`)) : [];
  if (ok) {
    expect(r.status, `${what}: deep-show run exits 0`).toBe(0);
    expect(replies.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  }
  return { ok, out, replies };
}

export const SESSION = 'sess-4217';
export const DOC = '01JB4217D00000000000000001';
export const SIZE: [number, number] = [320, 200];
export const ITEMS = 10_000;
export const FRAMES = 60;
export const WARM_UP = 10;
export const UI_LIMIT_MS = 1;
export const PLANTED = 'frames_reports_nodes_in_ui_ms';

export const rect = (id: string, box: number[], order: string, role: string): JsonObject =>
  ({ id, kind: 'rect@1', name: `Rect ${id}`, order, params: { box, paint: { fill: { role } } } });

export function stillBoard(): JsonObject {
  const items = Array.from({ length: ITEMS }, (_, i) => rect(`r${i}`, [(i % 100) * 3.2, Math.floor(i / 100) * 2, 2.4, 1.5], `a${String(i).padStart(5, '0')}`, i % 7 === 0 ? 'ink' : 'muted'));
  return {
    format: 1, profile: 'board', seed: 4217, title: 'Ten thousand still rects',
    description: 'A still board of 10,000 rects, drawn by a test agent through deep_show for the #4217 acceptance tests.',
    size: SIZE, items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}

export function stillScenario(evidence: string, planted?: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-4217', name: 'Claude Code: still board', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { p1: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'p1' } },
    ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOC, document: stillBoard(), include: ['issues'] },
      { call: 'frames', doc: DOC, count: FRAMES },
    ],
  };
}

export interface Still { frame: number; ran: number; allocs: number; ui_ms: number }
export interface StillRun { frames: Still[]; load: number }

export function stillRun(bin: string, evidence: string, planted?: string): StillRun {
  const what = planted ? `the still board under the planted ${planted}` : 'the still board';
  const a = runScenario(bin, stillScenario(evidence, planted), what);
  expect(a.ok, `${what}: deep-show run takes the scenario${planted ? ` and its planted ${planted}` : ''}; got ${shown(a.out)}`).toBe(true);
  const [showReply, framesReply] = a.replies as [JsonObject, JsonObject];
  expect(showReply['outcome'], `${what}: the 10,000-rect board is presented: ${shown(showReply)}`).toBe('presented');
  const list = arr(framesReply['frames'], `${what}: frames (${shown(framesReply, 600)})`);
  expect(list.length, `${what}: one entry per frame`).toBe(FRAMES);
  const frames = list.map((v, i) => {
    const f = obj(v, `${what}: frames[${i}]`);
    return { frame: i, ran: num(f['ran'], `frames[${i}].ran`), allocs: num(f['allocs'], `frames[${i}].allocs`), ui_ms: num(f['ui_ms'], `frames[${i}].ui_ms`) };
  });
  return { frames, load: load() };
}

export function countFailures(run: StillRun): string[] {
  const out: string[] = [];
  for (const f of run.frames.slice(1)) {
    if (f.ran !== 0) out.push(`frame ${f.frame} ran ${f.ran} nodes on a still board`);
    if (f.frame >= WARM_UP && f.allocs !== 0) out.push(`frame ${f.frame} made ${f.allocs} heap allocations on a still board`);
  }
  return out;
}

export function uiFailures(run: StillRun): string[] {
  return run.frames.slice(1).filter((f) => f.ui_ms > UI_LIMIT_MS)
    .map((f) => `frame ${f.frame} reads ui_ms ${f.ui_ms.toFixed(3)} ms, over ${UI_LIMIT_MS} ms on a still board of ${ITEMS.toLocaleString('en-US')} rects (ran ${f.ran}, allocs ${f.allocs}, load ${run.load.toFixed(2)})`);
}

export function worst(run: StillRun): Still {
  return run.frames.slice(1).reduce((w, f) => (f.ui_ms > w.ui_ms ? f : w));
}

export function judgeWorst(runs: StillRun[]): void {
  expect(runs.length, 'five runs').toBe(5);
  const values = runs.map((r) => worst(r).ui_ms);
  const margin = Math.max(0.05, (Math.max(...values) - Math.min(...values)) / UI_LIMIT_MS);
  const told = runs.map((r, i) => { const w = worst(r); return `run ${i + 1}: frame ${w.frame} reads ui_ms ${w.ui_ms.toFixed(3)} ms at load ${r.load.toFixed(2)}`; }).join('; ');
  const line = `the worst frame after the first, ${told}; against ${UI_LIMIT_MS} ms (margin ${(margin * 100).toFixed(0)}%)`;
  console.log(line);
  if (values.every((v) => v <= UI_LIMIT_MS)) return;
  expect(values.every((v) => v > UI_LIMIT_MS * (1 + margin)), `FAIL ${line}`).toBe(false);
  inconclusive(line);
}
