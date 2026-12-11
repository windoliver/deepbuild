import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PLANTED_TARGET = join(REPO, 'target', 'acceptance-5297-planted');
const PLANT_FEATURES = 'deep-threads/env-plants,deep-codecs/env-plants';
const VARIABLES_THE_FEATURES_READ = ['DEEP_CODECS_PLANT', 'DEEP_THREADS_PLANT'];

const tail = (text) => String(text ?? '').trim().split('\n').slice(-20).join('\n').replaceAll(REPO, '<repo>/');

function plantedReleaseShow() {
  const build = ['cargo', 'build', '--release', '--locked', '-p', 'deep-show', '--bin', 'deep-show', '--features', PLANT_FEATURES];
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...build], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    env: { ...process.env, CARGO_TARGET_DIR: PLANTED_TARGET },
  });
  if (/^INCONCLUSIVE/m.test(run.stdout ?? '')) throw Error(`INCONCLUSIVE: no build grant, so \`${build.join(' ')}\` was not run: ${tail(run.stdout)}`);
  const binary = join(PLANTED_TARGET, 'release', 'deep-show');
  if (run.status !== 0 || !existsSync(binary)) throw Error(`BLOCKED: \`${build.join(' ')}\` into target/acceptance-5297-planted built no deep-show (exit ${run.status}): ${tail(run.stderr || run.error?.message)}`);
  return binary;
}

function plantVariablesStringsNames(binary) {
  const run = spawnSync('strings', [binary], { encoding: 'utf8', maxBuffer: 1 << 30 });
  if (run.status !== 0) throw Error(`BLOCKED: strings on the planted deep-show exited ${run.status}: ${tail(run.stderr || run.error?.message)}`);
  return [...new Set(run.stdout.match(/DEEP_[A-Z]+_PLANT/g) ?? [])].sort();
}

test('#5297.fcb6a357 the judge fails a release deep-show built from this checkout with deep-threads/env-plants and deep-codecs/env-plants, strings naming DEEP_CODECS_PLANT and DEEP_THREADS_PLANT in it (redraft b)', () => {
  const named = plantVariablesStringsNames(plantedReleaseShow());
  assert.deepEqual(VARIABLES_THE_FEATURES_READ.filter((name) => !named.includes(name)), [], `strings names ${named.join(', ') || 'no DEEP_<X>_PLANT'} in the planted release deep-show`);
});
