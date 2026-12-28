import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const AC = '#5297.fcb6a357';
const PLANTED_TARGET = join(REPO, 'target', 'acceptance-5297-planted');
const PLANT_FEATURES = 'deep-threads/env-plants,deep-codecs/env-plants';
const PLANTED_VARIABLES = ['DEEP_CODECS_PLANT', 'DEEP_THREADS_PLANT'];
const BUILD_MS = 4 * 3_600_000;

const tail = (text) => text.trim().split('\n').slice(-12).join('\n');

function plantedReleaseDeepShow() {
  const args = ['build', '--release', '--locked', '-p', 'deep-show', '--bin', 'deep-show', '--features', PLANT_FEATURES];
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: BUILD_MS, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_TARGET_DIR: PLANTED_TARGET },
  });
  if (run.status !== 0) assert.fail(`BLOCKED: scripts/lease cargo ${args.join(' ')} into target/acceptance-5297-planted exited ${run.status ?? run.signal}: ${tail(`${run.stdout}\n${run.stderr}`)}`);
  return join(PLANTED_TARGET, 'release', 'deep-show');
}

function plantVariablesStringsNames(binary) {
  const run = spawnSync('strings', [binary], { encoding: 'latin1', maxBuffer: 1 << 30 });
  if (run.status !== 0) assert.fail(`BLOCKED: strings target/acceptance-5297-planted/release/deep-show exited ${run.status ?? run.signal}: ${tail(run.stderr)}`);
  return [...new Set(run.stdout.match(/DEEP_[A-Z]+_PLANT/g))].sort();
}

test(`${AC} the check fails a release deep-show built with deep-threads/env-plants and deep-codecs/env-plants, strings naming DEEP_CODECS_PLANT and DEEP_THREADS_PLANT in it (redraft a)`, { timeout: BUILD_MS + 600_000 }, () => {
  const named = plantVariablesStringsNames(plantedReleaseDeepShow());
  assert.deepEqual(PLANTED_VARIABLES.filter((name) => named.includes(name)), PLANTED_VARIABLES, `strings names ${named.join(', ') || 'no DEEP_<X>_PLANT'} in the planted release deep-show`);
});
