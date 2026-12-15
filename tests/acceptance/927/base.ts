import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../2009/helpers.ts';

export const BASE = '5e6b5d89b844051bf03607485026b20256d700d0';
const BASE_TOOL = 'packages/jobs/asset-tools/nav';
const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

function gitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return env;
}

export function baseNavEntry(): string {
  const dir = join(tmpdir(), `deep-927-base-${BASE.slice(0, 12)}`, 'tool');
  const entry = join(dir, BASE_TOOL, 'run-navigate.mjs');
  if (existsSync(join(dir, '.exported'))) return entry;
  const known = spawnSync('git', ['cat-file', '-e', `${BASE}^{commit}`], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
  if (known.status !== 0) inconclusive(`the merge base ${BASE} isn't in this repository: ${known.stderr.trim()}`);
  mkdirSync(dir, { recursive: true });
  const tar = spawnSync('git', ['archive', '--format=tar', BASE, BASE_TOOL], { cwd: REPO, maxBuffer: 1 << 28, env: gitEnv() });
  if (tar.status !== 0) inconclusive(`git archive of the merge base ${BASE} failed: ${String(tar.stderr).slice(-800)}`);
  const put = spawnSync('tar', ['-x', '-C', dir], { input: tar.stdout, maxBuffer: 1 << 26 });
  if (put.status !== 0) inconclusive(`the merge base's navigate tool didn't unpack: ${String(put.stderr).slice(-800)}`);
  if (!existsSync(entry)) inconclusive(`the merge base ${BASE} has no navigate tool at ${BASE_TOOL}/run-navigate.mjs`);
  writeFileSync(join(dir, '.exported'), `${BASE}\n`);
  return entry;
}
