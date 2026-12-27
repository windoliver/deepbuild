import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { sorterProgram, tickerProgram, type Program } from './programs.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000;
const BUILD_TIMEOUT = 7_200_000;
export const WINDOW = 120;
export const STEP_RATE = 60;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

export const show = (v: unknown): string => { const s = JSON.stringify(v) ?? String(v); return s.length > 1500 ? `${s.slice(0, 1500)}…` : s; };
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v)}`).toBe('string');
  return v as string;
}

const SHOW_BUILD = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
let built: { bin: string; error: string } | null = null;
let binDir = '';
function buildShow(): { bin: string; error: string } {
  if (built) return built;
  const run = spawnSync('cargo', SHOW_BUILD, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB,
    env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}) },
  });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') blocked('cargo is not on this machine');
  const error = run.error ? `cargo could not run: ${run.error.message}` : run.status !== 0 ? `cargo ${SHOW_BUILD.join(' ')} failed:\n${(run.stderr ?? '').slice(-4000)}` : '';
  binDir = mkdtempSync(join(tmpdir(), 'deep-5876-bin-'));
  const bin = join(binDir, 'deep-show');
  if (error === '') copyFileSync(join(TARGET, 'release', 'deep-show'), bin);
  built = { bin, error };
  return built;
}
export function useShowBuild(): void {
  beforeAll(() => { buildShow(); }, BUILD_TIMEOUT);
  afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); binDir = ''; built = null; });
}
export function showBin(): string {
  const b = buildShow();
  expect(b.error, `the release deep-show builds (cargo ${SHOW_BUILD.join(' ')})`).toBe('');
  return b.bin;
}

export function useEvidence(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-5876-ev-')); made.push(d); return d; };
}
export function putEvidence(evidence: string, p: Program): string {
  mkdirSync(join(evidence, p.sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, p.sha.slice(0, 2), p.sha.slice(2)), p.bytes);
  return p.sha;
}
export const evidenceBytes = (evidence: string, sha: string): Buffer | null => {
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
};

export const SESSION = 'sess-5876';
export const DOC = (n: number): string => `01JB5876D${String(n).padStart(17, '0')}`;
export function scenario(evidence: string, doc: string, calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-5876', name: 'Claude Code: frame cost', process: { pid: 5876, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 5876, ppid: 1, start: 1_000 }],
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [doc]: { panel: 'main' } },
    calls,
  };
}
export interface Answer { ok: boolean; code: JsonValue; replies: JsonObject[]; text: string }
export function runShow(sc: JsonObject, what: string): Answer {
  const r = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish in time`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: deep-show run answers in one line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  const replies = Array.isArray(out['replies']) ? out['replies'].map((x, i) => obj(x, `${what}: replies[${i}]`)) : [];
  return { ok: out['ok'] === true, code: out['code'] ?? null, replies, text: lines[0]! };
}

export const showCall = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
export function presented(reply: JsonObject | undefined, what: string): void {
  expect(reply?.['outcome'], `${what} is presented: ${show(reply?.['issues'] ?? reply)}`).toBe('presented');
  const errors = (Array.isArray(reply!['issues']) ? reply!['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(errors, `${what} is presented with no error`).toEqual([]);
}

const rect = (id: string, order: string, size: [number, number]): JsonObject =>
  ({ id, kind: 'rect@1', name: id, order, params: { box: [0, 0, size[0], size[1]], paint: { fill: { role: 'ground' } } } });
const logicItem = (id: string, order: string, sha: string, writes: string[], fuel?: number): JsonObject => ({
  id, kind: 'logic@1', name: id, order,
  params: {
    program: sha, step_rate: STEP_RATE,
    writes: Object.fromEntries(writes.map((w) => [w, { type: 'i32' }])),
    ...(fuel === undefined ? {} : { budget: { fuel } }),
  },
});
const board = (title: string, items: JsonObject[], budget?: JsonObject): JsonObject => ({
  format: 1, profile: 'board', seed: 5876, title, description: `${title}: a #5876 acceptance fixture.`, size: [320, 180],
  transport: { span: '4s', frame_rate: [60, 1] },
  ...(budget ? { budget } : {}),
  items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
});

export const SORTER = 'sorter';
export const PACER = 'pacer';
export const FUEL_BUDGET = 10_000_000;
export const SORTING_CLASS = 'data_view';
export function sortingGame(evidence: string): JsonObject {
  const sorter = putEvidence(evidence, sorterProgram());
  const pacer = putEvidence(evidence, tickerProgram());
  return board('Sorting game', [
    rect('floor', 'a0', [320, 180]),
    logicItem(PACER, 'a1', pacer, ['steps']),
    logicItem(SORTER, 'a2', sorter, ['head', 'tail'], FUEL_BUDGET),
  ], { class: SORTING_CLASS });
}
export const tickerIds = (n: number): string[] => Array.from({ length: n }, (_, i) => `tick${String(i).padStart(3, '0')}`);
export function tickerCrowd(evidence: string, n: number): JsonObject {
  const sha = putEvidence(evidence, tickerProgram());
  return board('Ticker crowd', [rect('floor', 'a0', [320, 180]), ...tickerIds(n).map((id, i) => logicItem(id, `b${String(i).padStart(3, '0')}`, sha, ['steps']))]);
}

export const frameCostCall = (doc: string, extra: JsonObject = {}): JsonObject =>
  ({ call: 'deep_query', session: SESSION, doc, what: 'frame_cost', of: { t: '0s' }, at: 'step', window: WINDOW, ...extra });

export function frameCostRead(evidence: string, doc: string, document: JsonObject, extra: JsonObject = {}): JsonObject {
  const answer = runShow(scenario(evidence, doc, [showCall(doc, document), frameCostCall(doc, extra)]), 'the frame_cost read');
  expect(answer.ok, `deep-show run takes deep_query what: frame_cost {of: {t: "0s"}, at: step, window: ${WINDOW}${Object.keys(extra).length ? `, ${show(extra)}` : ''}} and answers it; got ${answer.text.slice(0, 800)}`).toBe(true);
  presented(answer.replies[0], 'the fixture beside the read');
  return obj(answer.replies[1], 'the frame_cost read\'s reply');
}

interface MachineJudge { fingerprint: () => JsonObject; judgeMachine: (m: JsonObject) => { status: string; reason?: string } }
export async function onlyOnTheReferenceMac(reply: JsonObject): Promise<void> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as MachineJudge;
  const judged = bench.judgeMachine(bench.fingerprint());
  if (judged.status !== 'PASS') inconclusive(`the frame_cost read is judged only on the reference Mac under the GPU lease, and ${judged.reason ?? 'this machine is not one'}; the read answered ${show(reply)}`);
  if ((JSON.stringify(reply) ?? '').includes('INCONCLUSIVE')) inconclusive(`the frame_cost read says it is INCONCLUSIVE on this reference Mac: ${show(reply)}`);
  expect(reply['code'], `the frame_cost read answers on the reference Mac, not refuses: ${show(reply)}`).toBeUndefined();
  expect(reply['machine'] ?? null, `the read names the machine its times came from: ${show(reply)}`).not.toBeNull();
  expect(reply['profile'] ?? null, `the read names the build profile its times came from: ${show(reply)}`).not.toBeNull();
}

export interface Row { kind: string; id: string; cpu_ms: number | null; gpu_ms: number | null; fuel: JsonValue; raw: JsonObject }
const msOrNull = (v: JsonValue | undefined, what: string): number | null => (v === null || v === undefined ? null : num(v, what));
export function rowsOf(reply: JsonObject): Row[] {
  return arr(reply['rows'], 'the read\'s rows').map((r, i) => {
    const o = obj(r, `rows[${i}]`);
    return { kind: str(o['kind'], `rows[${i}].kind`), id: str(o['id'], `rows[${i}].id`), cpu_ms: msOrNull(o['cpu_ms'], `rows[${i}].cpu_ms`), gpu_ms: msOrNull(o['gpu_ms'], `rows[${i}].gpu_ms`), fuel: o['fuel'] ?? null, raw: o };
  });
}
export function frameCpuP50(reply: JsonObject): number {
  const frame = obj(reply['frame'], 'the read\'s frame');
  const cpu = frame['cpu_ms'];
  if (isObject(cpu)) return num(cpu['p50'], 'frame.cpu_ms.p50');
  return num(obj(frame['p50'], 'frame.p50 (with no frame.cpu_ms.p50)')['cpu_ms'], 'frame.p50.cpu_ms');
}
