import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../2009/helpers.ts';

export const BASE = '8c99c18c9812ee7355723df4bc688573f6d109cb';
const BASE_TOOL = 'packages/jobs/asset-tools/nav';
const BASE_BUILD = ['Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml', '.cargo', 'crates', 'vendor', 'packages/contracts', 'brand', 'packs'];
const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

function gitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return env;
}

function exported(what: string, paths: string[]): string {
  const dir = join(tmpdir(), `deep-272-base-${BASE.slice(0, 12)}`, what);
  const done = join(dir, '.exported');
  if (existsSync(done)) return dir;
  const known = spawnSync('git', ['cat-file', '-e', `${BASE}^{commit}`], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
  if (known.status !== 0) inconclusive(`the merge base ${BASE} isn't in this repository: ${known.stderr.trim()}`);
  mkdirSync(dir, { recursive: true });
  const tar = spawnSync('git', ['archive', '--format=tar', BASE, ...paths], { cwd: REPO, maxBuffer: 4 << 30, env: gitEnv() });
  if (tar.status !== 0) inconclusive(`git archive of the merge base ${BASE} failed: ${String(tar.stderr).slice(-800)}`);
  const put = spawnSync('tar', ['-x', '-C', dir], { input: tar.stdout, maxBuffer: 1 << 26 });
  if (put.status !== 0) inconclusive(`the merge base's files didn't unpack: ${String(put.stderr).slice(-800)}`);
  writeFileSync(done, `${BASE}\n`);
  return dir;
}

export function baseNavEntry(): string {
  const entry = join(exported('tool', [BASE_TOOL]), BASE_TOOL, 'run-navigate.mjs');
  if (!existsSync(entry)) inconclusive(`the merge base ${BASE} has no navigate tool at ${BASE_TOOL}/run-navigate.mjs`);
  return entry;
}

export function basePhysicsBin(): string {
  const dir = exported('cargo', BASE_BUILD);
  const target = join(dir, 'target');
  const bin = join(target, 'debug', 'deep-physics');
  if (existsSync(bin)) return bin;
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-physics'], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 26, env });
  if (run.status !== 0 || !existsSync(bin)) inconclusive(`the merge base's deep-physics didn't build in its own target folder: ${(run.stderr ?? '').slice(-1500)}`);
  return bin;
}
