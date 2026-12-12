import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;

export const MERGE_BASE = '0e7c1cd77';
export const PARTS = 1000;
export const LIMIT_MS = (500 * PARTS) / 1000;

export const show = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
export const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : []);
const tail = (text: string | null | undefined, n: number): string => (text ?? '').slice(-n);

export interface IdleMark { at: number; ticks: unknown }
export interface Verdict { status: string; reason?: string; margin?: number }
export interface Reference { model: string; chip: string; memoryBytes: number }
export interface Load { start: number; end: number }
export interface Budget { id: string; margin: number; limits: Record<string, number>; initialReason?: string }
export interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
  compare(budget: Budget, current: Record<string, number>, base: Record<string, number> | null, keys?: string[]): { status: string };
  references: Reference[];
}

export async function benchmark(): Promise<Benchmark> {
  return (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;
}

export function fitReference(fp: Record<string, unknown>, references: Reference[]): boolean {
  const mac = references.some((r) => fp['model'] === r.model && fp['chip'] === r.chip && fp['memoryBytes'] === r.memoryBytes);
  const build = fp['macosBuild'];
  return mac && fp['power'] === 'ac' && fp['lowPowerMode'] === false && fp['thermalState'] === 'nominal' && typeof build === 'string' && build !== '';
}

const KIT_BUILD = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
const RELEASE_BUILD = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];

function cargo(args: string[], cwd: string, targetDir: string, ledger?: string): string {
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: targetDir, CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  delete env['DEEP_KIT_LEDGER'];
  if (ledger) env['DEEP_KIT_LEDGER'] = ledger;
  const said = `${ledger ? `DEEP_KIT_LEDGER=${ledger} ` : ''}cargo ${args.join(' ')} in ${cwd}`;
  const run = spawnSync('cargo', args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 256 * MIB,
    // deadline: a build of deep-show that runs past 30 minutes is stopped and reported BLOCKED, not waited on
    timeout: 1_800_000,
    killSignal: 'SIGKILL',
  });
  if (run.error) return `${said} could not finish: ${run.error.message}`;
  if (run.status !== 0) return `${said} exited ${run.status}: ${tail(run.stderr, 3000)}`;
  const built = join(targetDir, args.includes('--release') ? 'release' : 'debug', 'deep-show');
  if (!existsSync(built)) return `${said} left no ${built}`;
  return '';
}

function kit(cwd: string, targetDir: string, ledger: string): string {
  const built = cargo(KIT_BUILD, cwd, targetDir);
  if (built !== '') return built;
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3226-redraft-budget-b-kit-'));
  try {
    const r = spawnSync(join(targetDir, 'debug', 'deep-show'), ['run'], {
      cwd,
      input: `${JSON.stringify({ evidence, calls: [{ call: 'kit', ledger }] })}\n`,
      encoding: 'utf8',
      maxBuffer: 1024 * MIB,
      // deadline: the conformance kit over every module that runs past 30 minutes is stopped and reported BLOCKED
      timeout: 1_800_000,
      killSignal: 'SIGKILL',
    });
    if (r.error || r.status !== 0) return `the kit in ${cwd} exited ${r.status} ${r.error?.message ?? ''}: ${tail(r.stderr, 2000)}`;
    const answer = JSON.parse((r.stdout ?? '').trim().split('\n')[0] ?? '') as Json;
    const reply = isObject(answer) ? list(answer['replies'])[0] : undefined;
    if (!isObject(answer) || answer['ok'] !== true || !isObject(reply)) return `the kit in ${cwd} was refused: ${show(answer)}`;
    if (reply['verdict'] !== 'PASS') {
      const off = list(reply['modules']).filter((m) => isObject(m) && m['verdict'] !== 'PASS').map((m) => (isObject(m) ? `${String(m['module'])} ${String(m['verdict'])}` : ''));
      return `the kit in ${cwd} read ${String(reply['verdict'])}, so a release build seals nothing: ${off.join(', ')}`;
    }
    if (!existsSync(ledger)) return `the kit in ${cwd} wrote no ledger at ${ledger}`;
    return '';
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function release(cwd: string, targetDir: string, into: string): string {
  const ledger = join(targetDir, 'acceptance-3226-redraft-budget-b', 'kit-ledger.json');
  const kitted = kit(cwd, targetDir, ledger);
  if (kitted !== '') return kitted;
  const built = cargo(RELEASE_BUILD, cwd, targetDir, ledger);
  if (built === '') copyFileSync(join(targetDir, 'release', 'deep-show'), into);
  return built;
}

function git(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const run = spawnSync('git', args, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * MIB,
    // deadline: a git call that hangs for ten minutes is reported BLOCKED instead of holding the lane
    timeout: 600_000,
    killSignal: 'SIGKILL',
  });
  return { status: run.status, stdout: run.stdout ?? '', stderr: `${run.stderr ?? ''}${run.error ? ` ${run.error.message}` : ''}` };
}

export function headShow(into: string): string {
  return release(REPO, TARGET, into);
}

export function baseShow(into: string): { sha: string; error: string } {
  const resolved = git(['rev-parse', '--verify', `${MERGE_BASE}^{commit}`]);
  const sha = resolved.stdout.trim();
  if (resolved.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) return { sha: '', error: `the merge base ${MERGE_BASE} isn't a commit in this checkout: ${tail(resolved.stderr, 600)}` };
  const tree = join(tmpdir(), `deep-3226-redraft-budget-b-base-${sha.slice(0, 12)}.noindex`);
  const at = existsSync(tree) ? spawnSync('git', ['-C', tree, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() : '';
  if (at !== sha) {
    rmSync(tree, { recursive: true, force: true });
    git(['worktree', 'prune']);
    const added = git(['worktree', 'add', '--detach', tree, sha]);
    if (added.status !== 0) return { sha, error: `git worktree add --detach ${tree} ${sha} failed: ${tail(added.stderr, 600)}` };
  }
  return { sha, error: release(tree, join(tree, 'target'), into) };
}

const SESSION = 'sess-alpha';
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const DOC = ulid('01JB3226B', 1);
export const CLAIM = `claim:${ulid('01JB3226C', 1)}`;
export const REQ = `req:${ulid('01JB3226Q', 1)}`;

type V3 = [number, number, number];
const box = (pos: V3, size: V3): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos } });

const SIDE = 0.4;
const LEVELS = 3;
const COLUMNS = 19;
const SHIFT = 0.05;

export function stacksDoc(): JsonObject {
  const raw: Record<string, JsonObject> = { floor: box([0, -0.1, 0], [24, 0.2, 24]) };
  const stacks = (PARTS - 1) / LEVELS;
  for (let s = 0; s < stacks; s++) {
    const x = (s % COLUMNS) - (COLUMNS - 1) / 2;
    const z = Math.floor(s / COLUMNS) - 9;
    for (let l = 0; l < LEVELS; l++) raw[`box${s * LEVELS + l}`] = box([x + SHIFT * l, SIDE / 2 + SIDE * l, z], [SIDE, SIDE, SIDE]);
  }
  const items: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(raw)) items[id] = { id, name: id, order: `a${String(k++).padStart(4, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title: 'Stacked boxes', description: 'A floor and 333 stacks of three boxes: a #3226 budget fixture of 1,000 parts.',
    size: [640, 480], requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, items,
  };
}

export const CHECK: JsonObject = { kind: 'geometry.audit', scope: 'scene', support: { gravity: [0, -1, 0], floating: ['floor'] } };

export function scenario(evidence: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: stacks', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main' } },
    claims: { [CLAIM]: { session: SESSION, deliverables: [DOC], requirements: [{ id: REQ, check: CHECK }] } },
    calls: [{ call: 'deep_show', session: SESSION, doc: DOC, document: stacksDoc() }, { call: 'verdict', claim: CLAIM }],
  };
}

export interface Audited { checkMs: number; result: string; issues: number }

export function audit(bin: string, line: JsonObject, side: string): Audited {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO,
    input: `${JSON.stringify(line)}\n`,
    encoding: 'utf8',
    maxBuffer: 1024 * MIB,
    // deadline: one deep-show process presenting the stacks and judging one claim; a hang fails BLOCKED here
    timeout: 300_000,
    killSignal: 'SIGKILL',
  });
  if (r.error || r.status !== 0) throw Error(`BLOCKED: ${side} deep-show run exited ${r.status} ${r.error?.message ?? ''}: ${tail(r.stderr, 2000)}`);
  const last = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
  const answer = JSON.parse(last) as Json;
  if (!isObject(answer) || answer['ok'] !== true) throw Error(`BLOCKED: ${side} deep-show refused the scenario: ${last.slice(0, 1500)}`);
  const [shown, judged] = list(answer['replies']);
  if (!isObject(shown) || shown['outcome'] !== 'presented') throw Error(`BLOCKED: ${side} deep-show didn't present the stacks: ${show(shown)}`);
  const row = list(isObject(judged) ? judged['requirements'] : undefined).find((x) => isObject(x) && x['id'] === REQ);
  if (!isObject(row)) throw Error(`BLOCKED: ${side} verdict has no row for the audit: ${show(judged)}`);
  const result = String(row['result']);
  if (result !== 'PASS' && result !== 'FAIL') throw Error(`BLOCKED: ${side} audit decided nothing, it reads ${result}: ${show(row)}`);
  const timing = row['timing'];
  const ms = isObject(timing) ? timing['check_ms'] : undefined;
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) throw Error(`BLOCKED: ${side} audit row has no timing.check_ms: ${show(row)}`);
  return { checkMs: ms, result, issues: list(row['issues']).length };
}
