import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SUITE = fileURLToPath(new URL('./', import.meta.url));
export const MIN = 60_000;

export const ID = {
  model: '#4440.29653179',
  menubar: '#4440.c24edb5d',
  interrupt: '#4440.1406c8ef',
} as const;

export const PLANT = {
  countGivesWayToNotice: 'count-gives-way-to-notice',
  bannerWhileFocused: 'banner-while-focused',
  phoneWhileFocused: 'phone-while-focused',
} as const;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

const BIN = join(tmpdir(), `dd4440-bin-${userInfo().uid}-${createHash('sha256').update(REPO).digest('hex').slice(0, 8)}`);
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');

function cargoBuild(args: string[]): void {
  try {
    execFileSync('cargo', ['build', '--locked', '-q', ...args], { cwd: REPO, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    const e = error as { stderr?: Buffer; message: string };
    blocked(`cargo build ${args.join(' ')} failed: ${(e.stderr?.toString() ?? e.message).split('\n').filter((l) => /error/.test(l)).slice(0, 6).join('\n') || e.message}`);
  }
}

let drives: { plain: string; plants: string } | undefined;
export function replicaBinaries(): { plain: string; plants: string } {
  if (process.platform !== 'darwin') blocked(`the replica draws on macOS only; this is ${process.platform}`);
  if (!drives) {
    mkdirSync(BIN, { recursive: true });
    cargoBuild(['-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants']);
    const plants = join(BIN, 'deep-drive-plants');
    copyFileSync(join(TARGET, 'debug', 'deep-drive'), plants);
    cargoBuild(['-p', 'deep-replica', '--bin', 'deep-drive', '-p', 'deep-hook', '--bin', 'deep-hook']);
    const plain = join(BIN, 'deep-drive-plain');
    copyFileSync(join(TARGET, 'debug', 'deep-drive'), plain);
    drives = { plain, plants };
  }
  return drives;
}
