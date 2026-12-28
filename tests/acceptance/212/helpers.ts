import { spawn, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect } from 'vitest';
import type { Program } from './programs.ts';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const CRITERIA = {
  1: '#212.2e74d234', 2: '#212.8e179ad7', 3: '#212.49e5a098', 4: '#212.c9042d2e', 5: '#212.2d7c9aa4',
  6: '#212.a2b12840', 7: '#212.7cd7099a', 8: '#212.a2c4377c', 9: '#212.bc3751ef', 10: '#212.1a73f422',
} as const;
export const titlePrefix = (n: keyof typeof CRITERIA): string => `AC${n} ${CRITERIA[n]}`;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
export function expectNoProblems(problems: readonly string[], what: string): void {
  expect(problems, `${what}: ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}\n  ${problems.slice(0, 20).join('\n  ')}\n`).toEqual([]);
}
export function expectProblemsNaming(problems: readonly string[], names: readonly string[], what: string): void {
  expect(problems.length, `${what}: the judge that passes the work must fail this wrong program, and it found nothing`).toBeGreaterThan(0);
  const first = problems[0]!;
  for (const name of names) expect(first, `${what}: the judge's first finding names ${name}`).toContain(name);
}

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
const wholeNumber = (v: unknown): number | null => (Number.isSafeInteger(v) ? (v as number) : null);
const wholeNumbers = (v: unknown): number[] | null => (Array.isArray(v) && v.every((x) => Number.isSafeInteger(x)) ? (v as number[]) : null);

export type Verdict = 'one_instance' | 'copy_on_write';
export const VERDICTS: readonly Verdict[] = ['one_instance', 'copy_on_write'];
export const otherVerdict = (v: Verdict): Verdict => (v === 'one_instance' ? 'copy_on_write' : 'one_instance');
export interface SpikeRecord { stored: unknown; byRule: Verdict }
export async function spikeRecord(): Promise<SpikeRecord> {
  const record: unknown = JSON.parse(readFileSync(join(REPO, 'spikes', '245', 'record.json'), 'utf8'));
  const rule = (await import(join(REPO, 'spikes', '245', 'rule.mjs'))) as { verdict(record: unknown): Verdict };
  return { stored: isObject(record) ? record['verdict'] : undefined, byRule: rule.verdict(record) };
}
export async function storedVerdict(): Promise<Verdict> {
  const record = await spikeRecord();
  expect(record.stored, 'spikes/245/record.json stores the verdict its own numbers give by spikes/245/rule.mjs').toBe(record.byRule);
  return record.byRule;
}

const suppliedBinDir = process.env['DEEP_BIN_DIR'];
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cargoEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  delete env['CARGO_TARGET_DIR'];
  return env;
}
function executable(path: string, from: string): string {
  try { accessSync(path, constants.X_OK); } catch { blocked(`${path.slice(path.lastIndexOf('/') + 1)} is missing or not executable (${from})`); }
  return path;
}
const built = new Set<string>();
function cargoBuilt(key: string, args: string[], profile: 'debug' | 'release', name: string): string {
  if (!built.has(key)) {
    const run = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.error || run.status !== 0) blocked(`cargo ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
    built.add(key);
  }
  return executable(join(REPO, 'target', profile, name), `target/${profile}`);
}
const debugBinary = (name: 'deep-logic' | 'deep-show'): string => (suppliedBinDir !== undefined
  ? executable(join(resolve(suppliedBinDir), name), 'DEEP_BIN_DIR')
  : cargoBuilt('debug', ['build', '--locked', '--bin', 'deep-logic', '--bin', 'deep-show'], 'debug', name));
export const logicDebug = (): string => debugBinary('deep-logic');
export const showDebug = (): string => debugBinary('deep-show');
export const logicRelease = (): string => cargoBuilt('release', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], 'release', 'deep-logic');
const FIRST_BUILD_LIMIT_MS = 90 * 60_000;
export function prebuild(build: () => string): void {
  beforeAll(() => { try { build(); } catch {} }, FIRST_BUILD_LIMIT_MS);
}

export interface Startup { planted?: string; verdict?: Verdict }
const startupArgs = (s: Startup): string[] => [...(s.verdict ? ['--verdict', s.verdict] : []), ...(s.planted ? ['--planted', s.planted] : [])];
const startupInWords = (bin: string, s: Startup): string => [bin, ...startupArgs(s)].join(' ');
function answersOf(bin: string, args: string[], lines: JsonObject[], ms: number, what: string): JsonObject[] {
  const ran = spawnSync(bin, args, { cwd: REPO, input: `${lines.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2048 * 1024 * 1024, timeout: ms, killSignal: 'SIGKILL' });
  const code = (ran.error as NodeJS.ErrnoException | undefined)?.code;
  if (ran.error && code !== 'ETIMEDOUT' && code !== 'EPIPE') blocked(`${what} couldn't run: ${ran.error.message}`);
  const stdout = ran.stdout ?? '';
  const replies = stdout.split('\n').filter((l) => l !== '').map((l): Json => { try { return JSON.parse(l) as Json; } catch { return l; } });
  if (code === 'ETIMEDOUT') inconclusive(`${what} didn't end within ${Math.round(ms / 1000)} s and was stopped; it had answered ${replies.length} of ${lines.length} lines`);
  expect(ran.status, `${what} exits 0 (${ran.signal ?? 'no signal'}); its last output: ${stdout.slice(-600)}; stderr: ${(ran.stderr ?? '').slice(-1500)}`).toBe(0);
  expect(replies.length, `${what} answers each line once`).toBe(lines.length);
  return replies.map((r, i) => {
    expect(isObject(r), `${what}: reply ${i} is a JSON object, got ${brief(r)}`).toBe(true);
    return r as JsonObject;
  });
}
export const LOGIC_RUN_LIMIT_MS = 8 * 60_000;
export const logicAnswers = (calls: JsonObject[], startup: Startup = {}, ms = LOGIC_RUN_LIMIT_MS, bin = logicDebug()): JsonObject[] =>
  answersOf(bin, startupArgs(startup), calls, ms, startupInWords('deep-logic', startup));

export interface Scenario extends Startup { threads?: number; record?: JsonObject }
export const SHOW_SESSION = 'sess-212';
export const SHOW_DOC = '01JB87D0000000000000000001';
export function showAnswers(calls: JsonObject[], scenario: Scenario = {}, ms = LOGIC_RUN_LIMIT_MS): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-212-evidence-'));
  try {
    const line: JsonObject = {
      evidence,
      sessions: { [SHOW_SESSION]: { thread: 'thread-212', name: 'step blocks', process: { pid: 4100, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }],
      panels: { p1: { rect: [0, 0, 800, 600] } },
      docs: { [SHOW_DOC]: { panel: 'p1' } },
      ...(scenario.threads === undefined ? {} : { threads: scenario.threads }),
      ...(scenario.record === undefined ? {} : { record: scenario.record }),
      calls,
    };
    const what = startupInWords('deep-show run', scenario);
    const [out] = answersOf(showDebug(), ['run', ...startupArgs(scenario)], [line], ms, what);
    expect(out!['ok'], `${what} took the scenario: ${brief(out)}`).toBe(true);
    const replies = Array.isArray(out!['replies']) ? out!['replies'] : [];
    expect(replies.length, `${what} answers each call once: ${brief(out)}`).toBe(calls.length);
    return replies.map((r, i) => {
      expect(isObject(r), `${what}: reply ${i} is a JSON object, got ${brief(r)}`).toBe(true);
      return r as JsonObject;
    });
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export interface ItemParams { program: Program; [field: string]: Json | Program }
export function pieceOf(items: Record<string, ItemParams>, piece: { seed?: number; class?: string } = {}): JsonObject {
  const assets: JsonObject = {};
  const out: JsonObject = {};
  for (const [id, { program, ...params }] of Object.entries(items)) {
    assets[program.sha] = program.b64;
    out[id] = { kind: 'logic@1', params: { program: program.sha, ...(params as JsonObject) } };
  }
  return { seed: piece.seed ?? 212, ...(piece.class ? { class: piece.class } : {}), assets, items: out };
}
export type BlockOrder = 'ascending' | 'descending' | { shuffle: number };
export type ItemOrder = 'forward' | 'reverse' | 'concurrent';
export interface Host { threads?: number; block_order?: BlockOrder; item_order?: ItemOrder }
export const checkCall = (piece: JsonObject): JsonObject => ({ call: 'check', piece });
export const bakeCall = (piece: JsonObject, steps: number, host: Host = {}, more: JsonObject = {}): JsonObject => ({ call: 'bake', piece, track: [], steps, ...(host as JsonObject), ...more });
export const webPlanCall = (piece: JsonObject, steps: number, more: JsonObject = {}): JsonObject => ({ call: 'web_plan', piece, track: [], steps, ...more });
export const budgetCall = (piece: JsonObject, steps: number, on: string[]): JsonObject => ({ call: 'budget', piece, track: [], steps, fuel_share: 1, on });

export interface StepRow { hash: string | null; fuel: number | null; failed: boolean; blocks: number[] | null; order: number[] | null; raw: JsonObject }
export interface Trap { item: string; step: number | null; kind: string; block: number | null; offset: number | null; function: number | null; raw: JsonObject }
export interface Baked {
  what: string;
  host: JsonObject;
  rows: Map<number, Record<string, StepRow>>;
  arrays: Map<number, JsonObject>;
  checkpoints: Record<string, Map<number, string>>;
  traps: Trap[];
  peeks: string[];
}
const trapOf = (t: JsonObject): Trap => ({
  item: String(t['item']), step: wholeNumber(t['step']), kind: String(t['kind']), block: wholeNumber(t['block']), offset: wholeNumber(t['offset']), function: wholeNumber(t['function']), raw: t,
});
export function bakedOf(reply: JsonObject, what: string): Baked {
  expect(reply['ok'], `${what} bakes: ${brief(reply)}`).toBe(true);
  const rows = new Map<number, Record<string, StepRow>>();
  const arrays = new Map<number, JsonObject>();
  for (const record of Array.isArray(reply['steps']) ? reply['steps'] : []) {
    if (!isObject(record) || !Number.isSafeInteger(record['step']) || !isObject(record['items'])) continue;
    const items: Record<string, StepRow> = {};
    for (const [id, row] of Object.entries(record['items'])) {
      if (!isObject(row)) continue;
      items[id] = { hash: typeof row['hash'] === 'string' ? row['hash'] : null, fuel: wholeNumber(row['fuel']), failed: row['failed'] === true, blocks: wholeNumbers(row['blocks']), order: wholeNumbers(row['order']), raw: row };
    }
    rows.set(record['step'] as number, items);
    arrays.set(record['step'] as number, isObject(record['arrays']) ? record['arrays'] : {});
  }
  const checkpoints: Record<string, Map<number, string>> = {};
  for (const [id, list] of Object.entries(isObject(reply['checkpoints']) ? reply['checkpoints'] : {})) {
    checkpoints[id] = new Map((Array.isArray(list) ? list : []).filter(isObject).map((c): [number, string] => [Number(c['step']), String(c['deep_hash'])]));
  }
  return {
    what,
    host: isObject(reply['host']) ? reply['host'] : {},
    rows,
    arrays,
    checkpoints,
    traps: (Array.isArray(reply['traps']) ? reply['traps'] : []).filter(isObject).map(trapOf),
    peeks: (Array.isArray(reply['peeks']) ? reply['peeks'] : []).filter(isObject).map((p) => String(p['hex'])),
  };
}
export function hostProblems(baked: Baked, want: JsonObject): string[] {
  return Object.entries(want).filter(([key, value]) => JSON.stringify(baked.host[key]) !== JSON.stringify(value))
    .map(([key, value]) => `${baked.what}: the bake says it ran under ${key} ${brief(baked.host[key] ?? null)}, not ${brief(value)}`);
}
const ascending = (n: number): number[] => Array.from({ length: n }, (_, b) => b);
export function everyBlockRanProblems(baked: Baked, item: string, steps: number, blocks: number, order: BlockOrder): string[] {
  const out: string[] = [];
  let shuffled = false;
  for (let k = 0; k < steps; k++) {
    const row = baked.rows.get(k)?.[item];
    if (!row) { out.push(`${baked.what}, step ${k}: the bake holds no record of ${item}`); continue; }
    if (row.failed) { out.push(`${baked.what}, step ${k}: ${item} failed`); continue; }
    if (row.blocks?.length !== blocks || row.blocks.some((fuel) => !(fuel > 0))) out.push(`${baked.what}, step ${k}: the bake keeps each of the document's ${blocks} blocks' fuel, above 0, and holds ${brief(row.blocks)}`);
    const ran = row.order ?? [];
    const want = order === 'ascending' ? ascending(blocks) : order === 'descending' ? ascending(blocks).reverse() : null;
    if (JSON.stringify([...ran].sort((a, b) => a - b)) !== JSON.stringify(ascending(blocks))) out.push(`${baked.what}, step ${k}: the blocks ran in the order ${brief(row.order)}, which isn't each of 0 to ${blocks - 1} once`);
    else if (want && JSON.stringify(ran) !== JSON.stringify(want)) out.push(`${baked.what}, step ${k}: the blocks ran in the order ${brief(ran)}, not ${brief(want)}`);
    shuffled ||= JSON.stringify(ran) !== JSON.stringify(ascending(blocks));
  }
  if (typeof order === 'object' && !out.length && !shuffled) out.push(`${baked.what}: the seeded shuffle ran every step's blocks in ascending order`);
  return out;
}
export function sameBitsProblems(reference: Baked, other: Baked, item: string, steps: number): string[] {
  const out: string[] = [];
  for (const trap of other.traps) out.push(`${other.what}: ${trap.item} trapped ${trap.kind} at step ${trap.step}`);
  for (let k = 0; k < steps; k++) {
    const [want, got] = [reference.rows.get(k)?.[item]?.hash ?? null, other.rows.get(k)?.[item]?.hash ?? null];
    if (want === null || got !== want) { out.push(`${other.what}, step ${k}: its step hash is ${got}, and ${reference.what} has ${want}`); break; }
  }
  const [wanted, held] = [reference.checkpoints[item] ?? new Map<number, string>(), other.checkpoints[item] ?? new Map<number, string>()];
  if (wanted.size < 2) out.push(`${reference.what}: the bake holds ${wanted.size} checkpoints of ${item}, too few to compare deep hashes`);
  for (const step of [...new Set([...wanted.keys(), ...held.keys()])].sort((a, b) => a - b)) {
    if (wanted.get(step) !== held.get(step)) { out.push(`${other.what}, step ${step}: its deep hash is ${held.get(step) ?? 'none (no checkpoint)'}, and ${reference.what} has ${wanted.get(step) ?? 'none (no checkpoint)'}`); break; }
  }
  return out;
}
export function firstDifferingByte(left: string, right: string): number | null {
  const bytes = Math.max(left.length, right.length) / 2;
  for (let at = 0; at < bytes; at++) if (left.slice(2 * at, 2 * at + 2) !== right.slice(2 * at, 2 * at + 2)) return at;
  return null;
}
export const int32sOf = (bytes: Uint8Array): number[] => Array.from({ length: bytes.length / 4 }, (_, i) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getInt32(4 * i, true));
export function arrayProblems(baked: Baked, path: string, want: readonly (readonly number[])[]): string[] {
  for (let k = 0; k < want.length; k++) {
    const got = baked.arrays.get(k)?.[path];
    const at = want[k]!.findIndex((value, i) => !Array.isArray(got) || got[i] !== value);
    if (at >= 0 || !Array.isArray(got) || got.length !== want[k]!.length) return [`${baked.what}, step ${k}: ${path}[${Math.max(at, 0)}] is ${brief(Array.isArray(got) ? got[Math.max(at, 0)] : got)}, and the program run block by block in Node's own engine leaves ${want[k]![Math.max(at, 0)]}`];
  }
  return [];
}
export function criticalPath(stepAndJoin: number, blocks: readonly number[], threads: number): number {
  const dealt = Array.from({ length: threads }, () => 0);
  blocks.forEach((fuel, b) => { dealt[b % threads]! += fuel; });
  return stepAndJoin + Math.max(...dealt);
}
export const parallelOf = (blocks: number, out: [string, number][], scratch: [string, number][], fuel: number): JsonObject =>
  ({ blocks, out: out.map(([at, stride]) => ({ at, stride })), scratch: scratch.map(([at, bytes]) => ({ at, bytes })), fuel });

export const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PAGE_HTML = `<!doctype html><meta charset="utf-8"><title>#212 web runner</title><script type="module">
const post = (body) => fetch('/results', { method: 'POST', body: JSON.stringify(body) });
try {
  const runner = await import('/runner.mjs');
  const requests = await (await fetch('/requests.json')).json();
  const replies = [];
  for (const request of requests) {
    try {
      const reply = await runner.bake(request);
      for (const step of Array.isArray(reply.steps) ? reply.steps : []) step.arrays = {};
      replies.push(reply);
    } catch (e) { replies.push({ ok: false, code: 'runner_threw', message: String((e && e.stack) || e) }); }
  }
  await post({ replies });
} catch (e) { await post({ error: String((e && e.stack) || e) }); }
</script>`;
export async function bakeInHeadlessChrome(source: string, requests: Json[], ms: number): Promise<JsonObject[]> {
  if (!existsSync(CHROME)) blocked(`no headless Chrome at ${CHROME} (set CHROME_BIN); the web player's engine runs there`);
  const profile = mkdtempSync(join(tmpdir(), 'deep-212-chrome-'));
  let settle: (v: JsonObject) => void = () => undefined;
  const posted = new Promise<JsonObject>((res) => { settle = res; });
  const server = createServer((req, res) => {
    const url = req.url ?? '/';
    if (req.method === 'POST' && url === '/results') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (c: string) => { body += c; });
      req.on('end', () => { res.end('ok'); try { settle(JSON.parse(body) as JsonObject); } catch { settle({ error: `unreadable post: ${body.slice(0, 500)}` }); } });
      return;
    }
    const send = (type: string, text: string): void => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (url === '/' || url === '/index.html') send('text/html', PAGE_HTML);
    else if (url === '/runner.mjs') send('text/javascript', source);
    else if (url === '/requests.json') send('application/json', JSON.stringify(requests));
    else { res.writeHead(404); res.end(); }
  });
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
  const port = (server.address() as AddressInfo).port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update',
    `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { detached: true, stdio: 'ignore' });
  let timer: NodeJS.Timeout | undefined;
  try {
    // deadline: only turns a page that never posts its replies into a result that says so.
    const late = new Promise<JsonObject>((res) => { timer = setTimeout(() => res({ late: true }), ms); });
    const out = await Promise.race([posted, late]);
    if (out['late'] === true) inconclusive(`headless Chrome posted no reply within ${Math.round(ms / 1000)} s and was stopped`);
    expect(out['error'] ?? null, 'the web runner page runs in headless Chrome').toBeNull();
    const replies = Array.isArray(out['replies']) ? out['replies'] : [];
    expect(replies.length, `the page posts one reply a request: ${brief(out)}`).toBe(requests.length);
    return replies.map((r) => (isObject(r) ? r : { ok: false, code: 'bad_output', reply: r }));
  } finally {
    if (timer) clearTimeout(timer);
    if (chrome.pid) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch {} }
    await new Promise<void>((res) => server.close(() => res()));
    rmSync(profile, { recursive: true, force: true });
  }
}
export async function bakedInTheWebPlayer(pieces: { piece: JsonObject; steps: number; more?: JsonObject; what: string }[], ms: number): Promise<Baked[]> {
  const calls = [{ call: 'web_runner' } as JsonObject, ...pieces.map((p) => webPlanCall(p.piece, p.steps, p.more ?? {}))];
  const [runner, ...plans] = logicAnswers(calls);
  const requests = plans.map((plan, i) => {
    expect(plan['ok'], `web_plan takes ${pieces[i]!.what}: ${brief(plan)}`).toBe(true);
    return plan['request'] as Json;
  });
  expect(typeof runner!['source'], 'deep-logic serves the web runner').toBe('string');
  const replies = await bakeInHeadlessChrome(runner!['source'] as string, requests, ms);
  return replies.map((reply, i) => bakedOf(reply, `${pieces[i]!.what} in the web player`));
}

export interface JudgedLimit { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; runs?: number[] }
export interface Load { start: number; end: number }
export interface Benchmark {
  judgeLimit(reading: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[] }): JudgedLimit;
  fingerprint(): unknown;
  validateBudgets(current: unknown, base: unknown): unknown;
}
export const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;
export const oneMinuteLoad = (): number => loadavg()[0]!;
export interface BudgetTask { id: string; file: string; targets: Record<string, number> }
export async function budgetTaskProblems(task: BudgetTask, criterion: string): Promise<string[]> {
  const out: string[] = [];
  const budgets: unknown = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json')));
  const tasks = isObject(budgets) && Array.isArray(budgets['tasks']) ? budgets['tasks'].filter(isObject) : [];
  const held = tasks.find((t) => t['id'] === task.id);
  const command = ['node', 'benchmarks/canvas-world.mjs', task.file];
  if (!held) out.push(`benchmarks/budgets.json has no task ${task.id}, which the budget window compares with the merge base`);
  else {
    if (JSON.stringify(held['command']) !== JSON.stringify(command)) out.push(`${task.id}.command is ${brief(held['command'])}, not ${brief(command)}`);
    if (held['margin'] !== 0.5) out.push(`${task.id}.margin is ${brief(held['margin'])}, not 0.5`);
    if (JSON.stringify(held['targets']) !== JSON.stringify(task.targets)) out.push(`${task.id}.targets is ${brief(held['targets'])}, not ${brief(task.targets)}`);
    if (!(Array.isArray(held['criteria']) && held['criteria'].includes(criterion))) out.push(`${task.id}.criteria doesn't name ${criterion}`);
    if (!(typeof held['initialReason'] === 'string' && held['initialReason'].includes('#212'))) out.push(`${task.id}.initialReason doesn't name #212`);
  }
  try { (await benchmark()).validateBudgets(budgets, { tasks: [] }); } catch (error) { out.push(`the lane's validator refuses benchmarks/budgets.json: ${error instanceof Error ? error.message : String(error)}`); }
  const lanes = (await import(join(REPO, 'scripts', 'lanes.mjs'))) as { timed: string[] };
  if (!lanes.timed.includes(task.file)) out.push(`scripts/lanes.mjs doesn't list ${task.file} in timed`);
  const usage = spawnSync(process.execPath, ['benchmarks/canvas-world.mjs'], { cwd: REPO, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });
  if (!`${usage.stderr ?? ''}`.includes(task.file)) out.push(`node benchmarks/canvas-world.mjs doesn't name ${task.file} among the files it runs`);
  return out;
}
export const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length % 2 ? sorted[(sorted.length - 1) / 2]! : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2;
};
export function readingsOf(baked: Baked, item: string, field: string, fromStep: number, steps: number): number[] {
  const out: number[] = [];
  for (let k = fromStep; k < steps; k++) {
    const value = baked.rows.get(k)?.[item]?.raw[field];
    expect(Number.isSafeInteger(value) && (value as number) >= 0, `${baked.what}, step ${k}: ${item}.${field} is a whole number of nanoseconds or bytes, got ${brief(value ?? null)}`).toBe(true);
    out.push(value as number);
  }
  return out;
}
