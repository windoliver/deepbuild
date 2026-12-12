import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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

const BUILD = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];

function cargo(cwd: string, targetDir: string): string {
  const run = spawnSync('cargo', BUILD, {
    cwd,
    env: { ...process.env, CARGO_TARGET_DIR: targetDir },
    encoding: 'utf8',
    maxBuffer: 256 * MIB,
    // deadline: a release build of deep-show that runs past 30 minutes is stopped and reported BLOCKED, not waited on
    timeout: 1_800_000,
    killSignal: 'SIGKILL',
  });
  if (run.error) return `cargo ${BUILD.join(' ')} in ${cwd} could not finish: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${BUILD.join(' ')} in ${cwd} exited ${run.status}: ${tail(run.stderr, 3000)}`;
  const built = join(targetDir, 'release', 'deep-show');
  if (!existsSync(built)) return `cargo ${BUILD.join(' ')} in ${cwd} left no ${built}`;
  return '';
}

function git(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const run = spawnSync('git', args, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * MIB,
    // deadline: a git call that hangs for two minutes is reported BLOCKED instead of holding the lane
    timeout: 120_000,
    killSignal: 'SIGKILL',
  });
  return { status: run.status, stdout: run.stdout ?? '', stderr: `${run.stderr ?? ''}${run.error ? ` ${run.error.message}` : ''}` };
}

export function headShow(into: string): string {
  const error = cargo(REPO, TARGET);
  if (error === '') copyFileSync(join(TARGET, 'release', 'deep-show'), into);
  return error;
}

export function baseShow(into: string): { sha: string; error: string } {
  const resolved = git(['rev-parse', '--verify', `${MERGE_BASE}^{commit}`]);
  const sha = resolved.stdout.trim();
  if (resolved.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) return { sha: '', error: `the merge base ${MERGE_BASE} isn't a commit in this checkout: ${tail(resolved.stderr, 600)}` };
  const root = join(TARGET, 'acceptance-3226-redraft-budget-b-base');
  const tree = join(root, sha.slice(0, 12));
  const done = join(tree, '.exported');
  if (!existsSync(done)) {
    rmSync(tree, { recursive: true, force: true });
    mkdirSync(tree, { recursive: true });
    const tar = join(root, `${sha.slice(0, 12)}.tar`);
    const archived = git(['archive', '--format=tar', '-o', tar, sha]);
    if (archived.status !== 0) return { sha, error: `git archive ${sha} failed: ${tail(archived.stderr, 600)}` };
    const unpacked = spawnSync('tar', ['-xf', tar, '-C', tree], {
      encoding: 'utf8',
      // deadline: unpacking the merge base's tree for more than five minutes is reported BLOCKED, not waited on
      timeout: 300_000,
      killSignal: 'SIGKILL',
    });
    rmSync(tar, { force: true });
    if (unpacked.status !== 0) return { sha, error: `tar -xf of the merge base ${sha} failed: ${tail(unpacked.stderr, 600)}` };
    writeFileSync(done, `${sha}\n`);
  }
  const targetDir = join(root, 'target');
  const error = cargo(tree, targetDir);
  if (error === '') copyFileSync(join(targetDir, 'release', 'deep-show'), into);
  return { sha, error };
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
