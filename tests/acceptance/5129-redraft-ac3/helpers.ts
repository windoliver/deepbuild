import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 7_200_000;
export const PLANT_FEATURE = 'test-drops-warmstart-impulses';
export const SCENES = ['awake-pile', 'moving'] as const;
const WAIT_MINUTES = '40';
const EXAMPLE = 'acceptance_5129_redraft_ac3';
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

const tilde = (text: string): string => text.split(REPO).join('<repo>').split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const show = (v: unknown): string => tilde(JSON.stringify(v) ?? 'undefined').slice(0, 2000);

function inconclusive(why: string): never {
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
function run(command: string, args: readonly string[], cwd = REPO, extra: NodeJS.ProcessEnv = {}): Ran {
  const r = spawnSync(command, [...args], { cwd, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv(extra) });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ...(r.error ? { error: r.error.message } : {}) };
}
const tail = (r: Ran): string => tilde(`${r.error ?? ''}\n${r.stdout.slice(-1500)}\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').slice(-3000)}`.trim());

function git(args: readonly string[]): string {
  const r = run('git', args);
  expect(r.status, `git ${args.join(' ')}: ${tail(r)}`).toBe(0);
  return r.stdout;
}
const zList = (out: string): string[] => out.split('\0').filter((p) => p !== '');

const made: string[] = [];
function scratch(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-5129-ac3-${prefix}-`));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); }, TIMEOUT);

function unpackHeadWithWorktree(dest: string): string {
  const rev = git(['rev-parse', 'HEAD']).trim();
  const tar = join(scratch('tar'), 'tree.tar');
  git(['archive', '--format=tar', '-o', tar, rev, '--', '.', ':(exclude)docs']);
  const r = run('tar', ['-x', '-f', tar, '-C', dest]);
  expect(r.status, `the archive of ${rev} unpacks: ${tail(r)}`).toBe(0);
  rmSync(tar, { force: true });
  const changed = [...zList(git(['diff', '--name-only', '-z', 'HEAD'])), ...zList(git(['ls-files', '-z', '-o', '--exclude-standard']))];
  for (const path of changed.filter((p) => !p.startsWith('docs/'))) {
    const from = join(REPO, path);
    const to = join(dest, path);
    if (existsSync(from) && lstatSync(from).isFile()) {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
    } else if (!existsSync(from)) rmSync(to, { force: true });
  }
  return rev;
}

export type Side = 'head' | 'plant';
export interface Tree { side: Side; rev: string; bin: string }

function builtProbe(side: Side): Tree {
  const tree = scratch(side);
  const rev = unpackHeadWithWorktree(tree);
  const examples = join(tree, 'crates', 'deep-physics-rapier', 'examples');
  mkdirSync(examples, { recursive: true });
  writeFileSync(join(examples, `${EXAMPLE}.rs`), readFileSync(join(HERE, 'probe.rs')));
  const target = join(REPO, 'target', 'acceptance-5129-redraft-ac3', side);
  const features = side === 'plant' ? ['--features', PLANT_FEATURE] : [];
  const args = ['cargo', 'build', '--locked', '--release', '-p', 'deep-physics-rapier', ...features, '--example', EXAMPLE];
  const r = run(join(REPO, 'scripts', 'lease'), args, tree, { CARGO_TARGET_DIR: target });
  if (/^INCONCLUSIVE no grant/m.test(r.stdout + r.stderr)) inconclusive(`no build grant within ${WAIT_MINUTES} minutes for the ${side} tree (${rev})`);
  expect(r.status, `the probe builds against the ${side} tree ${rev}: scripts/lease ${args.join(' ')}: ${tail(r)}`).toBe(0);
  const bin = join(scratch(`${side}-bin`), EXAMPLE);
  copyFileSync(join(target, 'release', 'examples', EXAMPLE), bin);
  return { side, rev, bin };
}

const probes = new Map<Side, Tree>();
export function probe(side: Side): Tree {
  if (!probes.has(side)) probes.set(side, builtProbe(side));
  return probes.get(side)!;
}

export function restoreFacts(t: Tree, scene: string): Obj {
  const r = run(t.bin, ['facts', scene]);
  expect(r.status, `the ${t.side} probe's facts of the ${scene} scene: ${tail(r)}`).toBe(0);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(last, `the ${t.side} probe prints the ${scene} scene's facts`).toBeDefined();
  const o = JSON.parse(last!) as Obj;
  console.log(`${t.side} ${t.rev.slice(0, 10)} ${scene}: ${show(o)}`);
  return o;
}

export function restoreFailures(facts: Obj, scene: string): string[] {
  return (['fresh', 'rollback'] as const).flatMap((way) => {
    const r = facts[way] as Obj | undefined;
    if (r?.['restored'] !== true) return [`the ${scene} checkpoint restored into a ${way} backend is refused: ${show(r)}`];
    if (r['difference'] !== null) return [`the ${scene} checkpoint restored into a ${way} backend doesn't step on as the straight run bit for bit: ${show(r['difference'])}`];
    return [];
  });
}

export function sleepingBodyFailures(facts: Obj, scene: string): string[] {
  return facts['asleep'] === 0 ? [] : [`${show(facts['asleep'])} of the ${scene} scene's ${show(facts['bodies'])} bodies sleep at its checkpoint, so their contacts aren't solved after a restore`];
}
