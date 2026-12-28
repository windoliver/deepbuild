import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../2009/helpers.ts';

const BASE_TOOL = 'packages/jobs/asset-tools/nav';
const BASE_BUILD = ['Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml', '.cargo', 'crates', 'vendor', 'packages/contracts', 'brand', 'packs'];
const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

function gitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return env;
}

export function mergeBase(): string {
  const run = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
  if (run.status !== 0) inconclusive(`no merge base to compare with (git merge-base HEAD origin/main): ${run.stderr.trim()}`);
  return run.stdout.trim();
}

function exported(sha: string, what: string, paths: string[]): string {
  const dir = join(tmpdir(), `deep-271-base-${sha.slice(0, 12)}`, what);
  const done = join(dir, '.exported');
  if (existsSync(done)) return dir;
  mkdirSync(dir, { recursive: true });
  const tar = spawnSync('git', ['archive', '--format=tar', sha, ...paths], { cwd: REPO, maxBuffer: 4 << 30, env: gitEnv() });
  if (tar.status !== 0) inconclusive(`git archive of the merge base ${sha} failed: ${String(tar.stderr).slice(-800)}`);
  const put = spawnSync('tar', ['-x', '-C', dir], { input: tar.stdout, maxBuffer: 1 << 26 });
  if (put.status !== 0) inconclusive(`the merge base's files didn't unpack: ${String(put.stderr).slice(-800)}`);
  writeFileSync(done, `${sha}\n`);
  return dir;
}

export function baseNavEntry(): string {
  const sha = mergeBase();
  const entry = join(exported(sha, 'tool', [BASE_TOOL]), BASE_TOOL, 'run-navigate.mjs');
  if (!existsSync(entry)) inconclusive(`the merge base ${sha} has no navigate tool at ${BASE_TOOL}/run-navigate.mjs`);
  return entry;
}

export function basePhysicsBin(): string {
  const sha = mergeBase();
  const dir = exported(sha, 'cargo', BASE_BUILD);
  const target = join(dir, 'target');
  const bin = join(target, 'debug', 'deep-physics');
  if (existsSync(bin)) return bin;
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-physics'], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 26, env });
  if (run.status !== 0 || !existsSync(bin)) inconclusive(`the merge base's deep-physics didn't build in its own target folder: ${(run.stderr ?? '').slice(-1500)}`);
  return bin;
}

export function physicsWith(bin: string, calls: object[]): Record<string, unknown>[] {
  const run = spawnSync(bin, [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (run.status !== 0) throw Error(`${bin} exits ${run.status}: ${(run.stderr ?? '').slice(-1500)}`);
  return run.stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Record<string, unknown>);
}
