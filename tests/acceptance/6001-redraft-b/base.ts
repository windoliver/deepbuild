import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REPO, Replica, blocked, sha256, tempDir, type Obj } from '../184/helpers.ts';

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const BASE_TARGET = join(TARGET, 'acceptance-6001b-base');
const BASE_SOURCE = join(tmpdir(), `deepbuild-6001b-base-${sha256(REPO).slice(0, 8)}`);
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const DRIVE_BUILD = ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];
const BASE_REPLICAS = 2;

function git(args: string[], cwd: string): string {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error) blocked(`git could not run: ${run.error.message}`);
  if (run.status !== 0) blocked(`git ${args.join(' ')} failed in ${cwd}: ${(run.stderr ?? '').trim().slice(0, 600)}`);
  return run.stdout.trim();
}

function checkedOutAt(rev: string): void {
  if (existsSync(BASE_SOURCE) && !existsSync(join(BASE_SOURCE, '.git'))) rmSync(BASE_SOURCE, { recursive: true, force: true });
  if (!existsSync(BASE_SOURCE)) git(['clone', '--quiet', '--shared', '--no-checkout', resolve(REPO, git(['rev-parse', '--git-common-dir'], REPO)), BASE_SOURCE], REPO);
  git(['checkout', '--quiet', '--force', '--detach', rev], BASE_SOURCE);
}

let built: { bin: string; rev: string } | undefined;
export function baseDrive(): { bin: string; rev: string } {
  if (built) return built;
  const rev = git(['merge-base', 'HEAD', 'main'], REPO);
  checkedOutAt(rev);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_TARGET_DIR: BASE_TARGET,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const run = spawnSync('cargo', DRIVE_BUILD, { cwd: BASE_SOURCE, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) blocked(`cargo could not run: ${run.error.message}`);
  if (run.status !== 0) {
    const said = (run.stderr ?? '').split('\n').filter((l) => /error|BLOCKED|FAIL/.test(l)).slice(0, 12).join('\n');
    blocked(`deep-drive doesn't build at the merge base ${rev} (cargo ${DRIVE_BUILD.join(' ')} in ${BASE_SOURCE}), so its tracks can't be read:\n${said}`);
  }
  const bin = join(tempDir('bins6001b'), 'deep-drive-base');
  copyFileSync(join(BASE_TARGET, 'debug', 'deep-drive'), bin);
  built = { bin, rev };
  return built;
}

export async function playedAtBase(calls: readonly Obj[]): Promise<Obj[]> {
  const { bin } = baseDrive();
  const replicas = await Promise.all(Array.from({ length: BASE_REPLICAS }, () => Replica.start(bin)));
  const replies: Obj[] = new Array<Obj>(calls.length);
  await Promise.all(replicas.map(async (r, j) => {
    for (let i = j; i < calls.length; i += replicas.length) replies[i] = await r.call({ call: 'play', ...calls[i]! });
  }));
  return replies;
}
