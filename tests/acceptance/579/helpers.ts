import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { REPO } from '../138/helpers.ts';

export {
  REFUSED_EXIT, REGISTRY, failuresIn, kit, matching, moduleOf, obj, run, scenario, show, start, strs, useEvidence,
} from '../138/helpers.ts';

export const CRITERIA = {
  4: '#579.d41346a1',
  14: '#579.bb5b311f',
} as const;

export const TIMEOUT = 1_800_000;
const BUILD_TIMEOUT = 3_600_000;

export const DISK_MODULE = 'test.kit.disk';
export const DISK_KIND = 'test.kit.disk.bake';
export const MEMO_MODULE = 'test.kit.memo';
export const MEMO_KIND = 'test.kit.memo.result';
export const MISSING = 'manifest_entry_missing';

const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const binName = process.platform === 'win32' ? 'deep-show.exe' : 'deep-show';

function cargoBuildShow(features: readonly string[]): string {
  const args = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show', '--features', features.join(',')];
  const env = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  };
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished/.test(l)).join('\n')}`;
  return '';
}

export interface Shows { bin: (features: readonly string[]) => string }

export function useShows(list: ReadonlyArray<readonly string[]>): Shows {
  let dir = '';
  const made = new Map<string, { bin: string; error: string }>();
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-579-bins-'));
    for (const features of list) {
      const name = features.join('+');
      const error = cargoBuildShow(features);
      const bin = join(dir, `deep-show-${name}`);
      if (error === '') copyFileSync(join(targetDir(), 'debug', binName), bin);
      made.set(name, { bin, error });
    }
  }, BUILD_TIMEOUT * Math.max(1, list.length));
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    bin(features: readonly string[]): string {
      const entry = made.get(features.join('+'));
      if (!entry) throw Error(`the file didn't list the build ${features.join('+')} in useShows`);
      expect(entry.error, `deep-show builds with --features ${features.join(',')}`).toBe('');
      return entry.bin;
    },
  };
}
