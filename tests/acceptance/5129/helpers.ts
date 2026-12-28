import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const MERGE_BASE_4379 = '9162d8f7b1';
export const TIMEOUT = 7_200_000;
export const WAIT_MINUTES = '40';
export const FIFTH = 5;
export const MOVING_ROUNDTRIP_TIMES = 2;
export const PLANT_FEATURE = 'test-drops-warmstart-impulses';
const EXAMPLE = 'acceptance_5129';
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

const made: string[] = [];
function scratch(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-5129-${prefix}-`));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); }, TIMEOUT);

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

export type Side = 'mergebase' | 'head' | 'plant';
export interface Tree { side: Side; rev: string; bin: string }

function builtTree(side: Side): Tree {
  const rev = side === 'mergebase' ? git(['rev-parse', MERGE_BASE_4379]).trim() : git(['rev-parse', 'HEAD']).trim();
  const tree = scratch(side);
  archived(rev, tree);
  if (side !== 'mergebase') overlaidWithWorktree(tree);
  const examples = join(tree, 'crates', 'deep-physics-rapier', 'examples');
  mkdirSync(examples, { recursive: true });
  writeFileSync(join(examples, `${EXAMPLE}.rs`), readFileSync(join(HERE, 'probe.rs')));
  const target = join(REPO, 'target', 'acceptance-5129', side);
  const features = side === 'plant' ? ['--features', PLANT_FEATURE] : [];
  const args = ['cargo', 'build', '--locked', '--release', '-p', 'deep-physics-rapier', ...features, '--example', EXAMPLE];
  const r = run(join(REPO, 'scripts', 'lease'), args, tree, { CARGO_TARGET_DIR: target });
  if (/^INCONCLUSIVE no grant/m.test(r.stdout + r.stderr)) inconclusive(`no build grant within ${WAIT_MINUTES} minutes for the ${side} tree (${rev})`);
  expect(r.status, `the probe builds against the ${side} tree ${rev}: scripts/lease ${args.join(' ')}: ${tail(r)}`).toBe(0);
  const bin = join(scratch(`${side}-bin`), EXAMPLE);
  copyFileSync(join(target, 'release', 'examples', EXAMPLE), bin);
  return { side, rev, bin };
}

const trees = new Map<Side, Tree>();
export function tree(side: Side): Tree {
  if (!trees.has(side)) trees.set(side, builtTree(side));
  return trees.get(side)!;
}

const factsOf = new Map<string, Obj>();
export function facts(t: Tree, scene: string): Obj {
  const key = `${t.side}:${scene}`;
  if (factsOf.has(key)) return factsOf.get(key)!;
  const r = run(t.bin, ['facts', scene]);
  expect(r.status, `the ${t.side} probe's facts of the ${scene} scene: ${tail(r)}`).toBe(0);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(last, `the ${t.side} probe prints the ${scene} scene's facts`).toBeDefined();
  const o = JSON.parse(last!) as Obj;
  console.log(`${t.side} ${t.rev.slice(0, 10)} ${scene}: ${show(o)}`);
  factsOf.set(key, o);
  return o;
}

export const base64JsonBytes = (bytes: number): number => 4 * Math.ceil(bytes / 3) + 2;

export function sizeFailures(mergeBase: Obj, head: Obj, scene: string): string[] {
  const baseBytes = mergeBase['state_bytes'];
  const headBytes = head['state_bytes'];
  if (typeof baseBytes !== 'number' || typeof headBytes !== 'number' || baseBytes <= 0 || headBytes <= 0)
    return [`the ${scene} checkpoints' sizes aren't byte counts: merge base ${show(baseBytes)}, head ${show(headBytes)}`];
  const out: string[] = [];
  if (head['step'] !== mergeBase['step']) out.push(`the ${scene} head checkpoint is of step ${show(head['step'])}, the merge base's of ${show(mergeBase['step'])}`);
  const reference = base64JsonBytes(baseBytes);
  if (headBytes * FIFTH > reference)
    out.push(`the ${scene} checkpoint is ${headBytes} bytes, ${(reference / headBytes).toFixed(3)}x under the merge base's ${reference} bytes of base64 JSON over ${baseBytes} bytes of bincode 1, not ${FIFTH}x`);
  return out;
}

export function restoreFailures(head: Obj, scene: string): string[] {
  return (['fresh', 'rollback'] as const).flatMap((way) => {
    const r = head[way] as Obj | undefined;
    if (r?.['restored'] !== true) return [`the ${scene} checkpoint restored into a ${way} backend is refused: ${show(r)}`];
    if (r['difference'] !== null) return [`the ${scene} checkpoint restored into a ${way} backend doesn't step on as the straight run bit for bit: ${show(r['difference'])}`];
    return [];
  });
}

export interface Side5 { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[] }
export type Readings = Record<'mergebase_pile' | 'head_pile' | 'mergebase_moving' | 'head_moving' | 'twin_moving', Side5> & { fingerprint: Obj };
let readings: Readings | undefined;
export function measuredRoundtrips(): Readings {
  if (readings) return readings;
  const argv = [process.execPath, join(HERE, 'measure.ts'), tree('mergebase').bin, tree('head').bin];
  const r = run(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', ...argv]);
  if (/^INCONCLUSIVE no grant/m.test(r.stdout + r.stderr)) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so the roundtrips were not timed`);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && last !== undefined, `measure.ts ran under a timed grant: ${tail(r)}`).toBe(true);
  readings = JSON.parse(last!) as Readings;
  return readings;
}

type Verdict = { status: string; reason?: string; margin?: number };
interface Bench { judgeLimit: (o: unknown) => Verdict }
export const bench = (): Promise<Bench> => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as Promise<Bench>;
export const median = (xs: readonly number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };
export function judgedRoundtrip(b: Bench, limit: number, side: Side5, fingerprint: Obj): Verdict {
  return b.judgeLimit({ limit, runs: side.runs, fingerprint, loads: side.loads, idle: side.idle });
}
export const loaded = (side: Side5): boolean => side.idle.some((cores) => cores === null || cores < 1000);
export const verdictText = (name: string, v: Verdict): string => `${name} ${v.status}${v.reason ? `: ${v.reason}` : ''}`;
export const runsText = (name: string, side: Side5): string => `${name} ${side.runs.map((v) => v.toFixed(4)).join(', ')} ms (idle ${JSON.stringify(side.idle)})`;
