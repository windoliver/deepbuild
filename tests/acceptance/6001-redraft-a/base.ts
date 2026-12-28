import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { REPO, Replica, blocked, sha256, tempDir, type Obj } from '../184/helpers.ts';

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const BASE_DIR = join(TARGET, 'acceptance-6001-base');
const CHECKOUT = join(BASE_DIR, 'checkout');
const BUILT = join(BASE_DIR, 'target');
const SEEDS = ['.fingerprint', 'build', 'deps'];
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const DRIVE_BUILD = ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];
const JUMPER_SOURCES = ['crates/deep-logic', 'crates/deep-replica'];

function git(cwd: string, args: string[]): { ok: boolean; out: string; err: string } {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.error) blocked(`git could not run: ${run.error.message}`);
  return { ok: run.status === 0, out: (run.stdout ?? '').trim(), err: (run.stderr ?? '').trim() };
}

let base: string | undefined;
export function mergeBase(): string {
  if (base) return base;
  const found = git(REPO, ['merge-base', 'HEAD', 'origin/main']);
  if (!found.ok || !/^[0-9a-f]{40}$/.test(found.out)) blocked(`git merge-base HEAD origin/main names no commit in this checkout: ${found.err}`);
  base = found.out;
  return base;
}

export const jumperSourcesDiffer = (sha: string): boolean => !git(REPO, ['diff', '--quiet', sha, '--', ...JUMPER_SOURCES]).ok;

function seedAndClone(): void {
  rmSync(BASE_DIR, { recursive: true, force: true });
  mkdirSync(join(BUILT, 'debug'), { recursive: true });
  if (process.platform === 'darwin') {
    for (const d of SEEDS) if (existsSync(join(TARGET, 'debug', d))) spawnSync('cp', ['-cR', join(TARGET, 'debug', d), join(BUILT, 'debug', d)]);
  }
  const common = git(REPO, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const cloned = common.ok ? git(BASE_DIR, ['clone', '--quiet', '--shared', '--no-checkout', common.out, CHECKOUT]) : common;
  if (!cloned.ok) blocked(`a shared clone of this repository for the merge base can't be made in ${BASE_DIR}: ${cloned.err}`);
}

function checkOut(sha: string): void {
  if (!existsSync(join(CHECKOUT, '.git'))) seedAndClone();
  const at = git(CHECKOUT, ['checkout', '--quiet', '--force', '--detach', sha]);
  if (!at.ok) blocked(`the merge base ${sha} can't be checked out in ${CHECKOUT}: ${at.err}`);
}

let built: string | undefined;
export function baseDrive(): string {
  if (built) return built;
  const sha = mergeBase();
  checkOut(sha);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_TARGET_DIR: BUILT,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const run = spawnSync('cargo', DRIVE_BUILD, { cwd: CHECKOUT, encoding: 'utf8', maxBuffer: 1 << 26, env });
  if (run.error) blocked(`cargo could not run: ${run.error.message}`);
  if (run.status !== 0) blocked(`the merge base ${sha}'s deep-drive doesn't build (cargo ${DRIVE_BUILD.join(' ')} in ${CHECKOUT}): ${(run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 12).join('\n')}`);
  const bin = join(tempDir('base6001'), 'deep-drive-merge-base');
  copyFileSync(join(BUILT, 'debug', 'deep-drive'), bin);
  built = bin;
  return bin;
}

export const binaryHash = (bin: string): string => sha256(readFileSync(bin));

let replica: Promise<Replica> | undefined;
export async function basePlay(call: Obj, piece: Obj): Promise<Obj> {
  replica ??= Replica.start(baseDrive());
  return (await replica).call({ ...call, call: 'play', piece });
}
