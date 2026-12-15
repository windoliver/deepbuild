import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const AC4 = 'AC4 #4379.dd26862d';
export const TIMEOUT = 7_200_000;
export const WAIT_MINUTES = '40';
export const RATIO = 3.5;
export const ROUNDTRIP_TIMES = 4;
const EXAMPLE = 'acceptance_4379_redraft_ac4';
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>').split(REPO).join('<repo>');
export const show = (v: unknown): string => tilde(JSON.stringify(v) ?? 'undefined').slice(0, 2000);

export function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${tilde(why)}; this is not a pass`);
}

function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|ACCEPTANCE_|CARGO_TARGET_DIR$)/.test(key)) env[key] = value;
  return {
    ...env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
    ...extra,
  };
}

interface Ran { status: number | null; stdout: string; stderr: string; error?: string }
export function run(command: string, args: readonly string[], cwd = REPO, extra: NodeJS.ProcessEnv = {}): Ran {
  const r = spawnSync(command, [...args], { cwd, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv(extra) });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ...(r.error ? { error: r.error.message } : {}) };
}
export const tail = (r: Ran): string => tilde(`${r.error ?? ''}\n${r.stdout.slice(-1500)}\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').slice(-3000)}`.trim());

function git(args: readonly string[]): string {
  const r = run('git', args);
  expect(r.status, `git ${args.join(' ')}: ${tail(r)}`).toBe(0);
  return r.stdout;
}
const zList = (out: string): string[] => out.split('\0').filter((p) => p !== '');

export const mergeBase = (): string => git(['merge-base', 'HEAD', 'origin/main']).trim();

const made: string[] = [];
export function scratch(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-4379-ac4-${prefix}-`));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

function archived(rev: string, dest: string): void {
  const tar = join(scratch('tar'), 'tree.tar');
  git(['archive', '--format=tar', '-o', tar, rev, '--', '.', ':(exclude)docs']);
  const r = run('tar', ['-x', '-f', tar, '-C', dest]);
  expect(r.status, `the archive of ${rev} unpacks: ${tail(r)}`).toBe(0);
  rmSync(tar, { force: true });
}

function overlaidWithWorktree(dest: string): void {
  const changed = [...zList(git(['diff', '--name-only', '-z', 'HEAD'])), ...zList(git(['ls-files', '-z', '-o', '--exclude-standard']))];
  for (const path of changed.filter((p) => !p.startsWith('docs/'))) {
    const from = join(REPO, path);
    const to = join(dest, path);
    if (existsSync(from) && lstatSync(from).isFile()) {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
    } else if (!existsSync(from)) rmSync(to, { force: true });
  }
}

export type Side = 'base' | 'head';
export interface Tree { side: Side; rev: string; bin: string }

export function builtTree(side: Side): Tree {
  const rev = side === 'base' ? mergeBase() : git(['rev-parse', 'HEAD']).trim();
  const tree = scratch(side);
  archived(rev, tree);
  if (side === 'head') overlaidWithWorktree(tree);
  const examples = join(tree, 'crates', 'deep-physics-rapier', 'examples');
  mkdirSync(examples, { recursive: true });
  writeFileSync(join(examples, `${EXAMPLE}.rs`), readFileSync(join(HERE, 'probe.rs')));
  const target = join(REPO, 'target', 'acceptance-4379-redraft-ac4', side);
  const args = ['cargo', 'build', '--locked', '--release', '-p', 'deep-physics-rapier', '--example', EXAMPLE];
  const r = run(join(REPO, 'scripts', 'lease'), args, tree, { CARGO_TARGET_DIR: target });
  if (/^INCONCLUSIVE no grant/m.test(r.stdout + r.stderr)) inconclusive(`no build grant within ${WAIT_MINUTES} minutes for the ${side} tree (${rev})`);
  expect(r.status, `the probe builds against the ${side} tree ${rev}: scripts/lease ${args.join(' ')}: ${tail(r)}`).toBe(0);
  const bin = join(scratch(`${side}-bin`), EXAMPLE);
  copyFileSync(join(target, 'release', 'examples', EXAMPLE), bin);
  return { side, rev, bin };
}

export function probe(tree: Tree, args: readonly string[]): Obj {
  const r = run(tree.bin, args);
  expect(r.status, `the ${tree.side} probe ${args.join(' ')} exits 0: ${tail(r)}`).toBe(0);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(last, `the ${tree.side} probe ${args.join(' ')} prints its facts`).toBeDefined();
  return JSON.parse(last!) as Obj;
}

export const base64JsonBytes = (bytes: number): number => 4 * Math.ceil(bytes / 3) + 2;

export interface Judged { kind: 'size' | 'restore' | 'shape'; what: string }
export function checkpointFailures(base: Obj, head: Obj): Judged[] {
  const out: Judged[] = [];
  const baseBytes = base['state_bytes'];
  const headBytes = head['state_bytes'];
  if (typeof baseBytes !== 'number' || typeof headBytes !== 'number' || headBytes <= 0 || baseBytes <= 0)
    return [{ kind: 'shape', what: `the checkpoints' state sizes aren't byte counts: base ${show(baseBytes)}, head ${show(headBytes)}` }];
  if (head['step'] !== base['step']) out.push({ kind: 'shape', what: `the head checkpoint is of step ${show(head['step'])}, the base's of ${show(base['step'])}` });
  const reference = base64JsonBytes(baseBytes);
  const ratio = reference / headBytes;
  if (ratio < RATIO) out.push({ kind: 'size', what: `the checkpoint is ${headBytes} bytes, ${ratio.toFixed(3)}x under the base's ${reference} bytes of base64 JSON over ${baseBytes} bytes of bincode, not ${RATIO}x` });
  for (const way of ['fresh', 'rollback'] as const) {
    const r = head[way] as Obj | undefined;
    if (r?.['restored'] !== true) out.push({ kind: 'restore', what: `restored into a ${way} backend, the checkpoint is refused: ${show(r)}` });
    else if (r['difference'] !== null) out.push({ kind: 'restore', what: `restored into a ${way} backend, the run doesn't match the straight run bit for bit: ${show(r['difference'])}` });
  }
  return out;
}

export const changedSuitePaths = ['2009', '1918', '1919', '1921', '4039'].map((n) => `:(glob)tests/acceptance/${n}*/**`);
export function changedSuiteFiles(from: string, to: string | null): string[] {
  const diffed = zList(git(['diff', '--name-only', '-z', from, ...(to ? [to] : []), '--', ...changedSuitePaths]));
  const untracked = to ? [] : zList(git(['ls-files', '-z', '-o', '--exclude-standard', '--', ...changedSuitePaths]));
  return [...diffed, ...untracked];
}
export const lastCommitTouching = (path: string, before: string): string => git(['log', '-1', '--format=%H', before, '--', path]).trim();

export interface Side5 { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[] }
export interface Readings { base: Side5; head: Side5; twin: Side5; fingerprint: Obj }
export function measuredRoundtrips(base: Tree, head: Tree): Readings {
  const argv = [process.execPath, join(HERE, 'measure.ts'), base.bin, head.bin];
  const r = run(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', ...argv]);
  if (/^INCONCLUSIVE no grant/m.test(r.stdout + r.stderr)) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so the roundtrips were not timed`);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && last !== undefined, `measure.ts ran under a timed grant: ${tail(r)}`).toBe(true);
  return JSON.parse(last!) as Readings;
}

type Verdict = { status: string; reason?: string; margin?: number };
interface Bench { judgeLimit: (o: unknown) => Verdict }
export const bench = (): Promise<Bench> => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as Promise<Bench>;
export const median = (xs: readonly number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };
export function judgedRoundtrip(b: Bench, limit: number, side: Side5, fingerprint: Obj): Verdict {
  return b.judgeLimit({ limit, runs: side.runs, fingerprint, loads: side.loads, idle: side.idle });
}
