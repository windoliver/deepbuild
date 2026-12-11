import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const ID = '#210.91594eec';
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 5_400_000;
export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const RUNS = 5;

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;

export const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function int(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isSafeInteger(v), `${what} is an integer, got ${show(v)}`).toBe(true);
  return v as number;
}

const work = mkdtempSync(join(tmpdir(), 'deep-210-4688b-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function git(args: string[]): { ok: boolean; out: string } {
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB });
  return { ok: run.status === 0, out: `${run.stdout ?? ''}${run.stderr ?? ''}`.trim() };
}

function leasedBuild(cwd: string, bin: string, env: NodeJS.ProcessEnv): string {
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), 'cargo', 'build', '--locked', '--release', '--bin', bin], {
    cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...env },
  });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo build --locked --release --bin ${bin} in ${cwd} exited ${run.status}: ${(run.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking|Finished|Downloaded/.test(l)).join('\n').slice(-3000)}`;
  return '';
}

const builtHere = new Map<string, string>();
export function headBin(bin: 'deep-show' | 'deep-logic'): string {
  const known = builtHere.get(bin);
  if (known) return known;
  const error = leasedBuild(REPO, bin, {});
  if (error) throw Error(`BLOCKED: this checkout's release ${bin} doesn't build: ${error}`);
  const to = join(work, `${bin}-head`);
  copyFileSync(join(TARGET, 'release', bin), to);
  builtHere.set(bin, to);
  return to;
}

let baseSha = '';
export function mergeBase(): string {
  if (baseSha) return baseSha;
  const mb = git(['merge-base', 'HEAD', 'origin/main']);
  if (!mb.ok || !/^[0-9a-f]{40}$/.test(mb.out)) throw Error(`BLOCKED: no merge base of HEAD and origin/main: ${mb.out}`);
  baseSha = mb.out;
  return baseSha;
}

const SOURCE_PATHS = ['crates', 'vendor', 'Cargo.toml', 'Cargo.lock', '.cargo'];

let baseShow = '';
export function mergeBaseShow(): { bin: string; how: string } {
  const sha = mergeBase();
  const same = spawnSync('git', ['diff', '--quiet', sha, '--', ...SOURCE_PATHS], { cwd: REPO });
  if (same.status === 0) return { bin: headBin('deep-show'), how: `the checkout's sources equal the merge base ${sha.slice(0, 12)}'s, so its deep-show is the merge base's` };
  if (!baseShow) {
    const tree = join(work, 'base');
    const added = git(['worktree', 'add', '--detach', tree, sha]);
    if (!added.ok) throw Error(`BLOCKED: the merge base ${sha} can't be checked out: ${added.out}`);
    afterAll(() => { git(['worktree', 'remove', '--force', tree]); });
    const error = leasedBuild(tree, 'deep-show', { CARGO_TARGET_DIR: join(tree, 'target') });
    if (error) throw Error(`BLOCKED: the merge base ${sha}'s release deep-show doesn't build: ${error}`);
    baseShow = join(work, 'deep-show-base');
    copyFileSync(join(tree, 'target', 'release', 'deep-show'), baseShow);
  }
  return { bin: baseShow, how: `built at the merge base ${sha.slice(0, 12)} in its own checkout` };
}

export interface Ran { lines: JsonObject[]; ms: number }
export function runLines(bin: string, args: string[], inputs: JsonValue[]): Ran {
  const at = performance.now();
  const run = spawnSync(bin, args, { cwd: REPO, input: `${inputs.map((v) => JSON.stringify(v)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT / 6, killSignal: 'SIGKILL' });
  const ms = performance.now() - at;
  expect([run.error?.message ?? null, run.status], `${bin} ${args.join(' ')} exits 0; stderr: ${(run.stderr ?? '').slice(-1500)}`).toEqual([null, 0]);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l, i) => obj(JSON.parse(l) as JsonValue, `${bin} reply ${i}`));
  expect(lines.length, `${bin}: one reply per input line`).toBe(inputs.length);
  return { lines, ms };
}

export const COUNTER_HEX = '0061736d0100000001050160017e0003030200000504010101010617047f004180080b7f004180100b7f0141000b7f0141000b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a290202000b2400230241016a240223034180082802006a2403418010230236020041881023033602000b0028046e616d65020e020001000473656564010100016b07110202057374657073030770726573736573';
export const COUNTER = Buffer.from(COUNTER_HEX, 'hex');
export const COUNTER_SHA = createHash('sha256').update(COUNTER).digest('hex');
export const COUNTER_WRITES: JsonObject = { steps: { type: 'i32' }, presses: { type: 'i32' } };

export function evidenceStore(): string {
  const root = mkdtempSync(join(work, 'evidence-'));
  mkdirSync(join(root, COUNTER_SHA.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, COUNTER_SHA.slice(0, 2), COUNTER_SHA.slice(2)), COUNTER);
  return root;
}

export interface Benchmark {
  fingerprint(): unknown;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): { status: string; reason?: string };
}

export async function judged(name: string, limit: number, unit: string, reading: () => number): Promise<void> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  reading();
  const idle: (number | null)[] = [];
  const loads: { start: number; end: number }[] = [];
  const runs = Array.from({ length: RUNS }, () => {
    const start = loadavg()[0]!;
    const mark = bench.idleMark();
    const x = reading();
    idle.push(bench.idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
    return x;
  });
  const v = bench.judgeLimit({ limit, runs, fingerprint: bench.fingerprint(), loads, idle });
  const cores = idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');
  const told = `${name}: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} ${unit} against ${limit} ${unit}, cores idle over each ${cores}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(told);
  expect(v.status, told).not.toBe('FAIL');
  if (v.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
}

export const percentile = (xs: number[], p: number): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
};
