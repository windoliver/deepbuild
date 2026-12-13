import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ID = '#5297.fcb6a357';
const LEASE = join(REPO, 'scripts', 'lease');
const WAIT_MINUTES = '60';
const TIMEOUT = 3 * 3_600_000;
const PLAIN_TARGET = join(REPO, 'target');
const PLANTED_TARGET = join(REPO, 'target', 'acceptance-5297-planted');
const PLANT_FEATURES = 'deep-threads/env-plants,deep-codecs/env-plants';
const PLANTED_NAMES = ['DEEP_CODECS_PLANT', 'DEEP_THREADS_PLANT'];
const PLANT_VARIABLE = /DEEP_[A-Z0-9_]+?_PLANT/g;
const REFUSAL = /a planted program's variable is named in what would ship[^\n]*/;

const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);

function leased(argv, targetDir) {
  const run = spawnSync(LEASE, argv, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_TARGET_DIR: targetDir, RUSTC_WRAPPER: '', DEEP_LEASE_WAIT: WAIT_MINUTES },
  });
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) assert.fail(`INCONCLUSIVE: no build grant within ${WAIT_MINUTES} minutes, so \`${argv.join(' ')}\` was not run: ${tail(run.stdout)}`);
  if (run.error) assert.fail(`BLOCKED: \`${argv.join(' ')}\` under scripts/lease did not finish: ${run.error.message}`);
  return run;
}

function plantVariablesNamedBy(binary) {
  if (!existsSync(binary)) assert.fail(`BLOCKED: ${binary.slice(REPO.length)} is not built`);
  const listed = spawnSync('strings', [binary], { encoding: 'utf8', maxBuffer: 1 << 30 });
  if (listed.status !== 0) assert.fail(`BLOCKED: strings ${binary.slice(REPO.length)} exited ${listed.status}: ${tail(listed.stderr || String(listed.error))}`);
  return [...new Set(listed.stdout.match(PLANT_VARIABLE) ?? [])].sort();
}

describe(`${ID} a release build of this checkout stages, and its deep-show names no planted program's variable`, () => {
  test(`${ID} release-stage.mjs --out <dir> --here passes its planted-variable check, and strings target/release/deep-show names no DEEP_<X>_PLANT`, () => {
    const out = mkdtempSync(join(tmpdir(), 'deep5297-'));
    try {
      const stage = leased([process.execPath, 'scripts/release-stage.mjs', '--out', out, '--here'], PLAIN_TARGET);
      const refusal = REFUSAL.exec(stage.stderr ?? '')?.[0] ?? null;
      if (stage.status !== 0 && !refusal) assert.fail(`BLOCKED: release-stage.mjs --out <dir> --here stopped before its planted-variable check, exit ${stage.status}: ${tail(stage.stderr || stage.stdout)}`);
      const names = plantVariablesNamedBy(join(PLAIN_TARGET, 'release', 'deep-show'));
      assert.deepEqual(
        { stageRefusal: refusal, namedByReleaseDeepShow: names },
        { stageRefusal: null, namedByReleaseDeepShow: [] },
        `FAIL: release-stage exited ${stage.status}${refusal ? ` refusing: ${refusal}` : ''}; strings target/release/deep-show names ${names.join(', ') || 'none'}`,
      );
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, { timeout: TIMEOUT });

  test(`${ID} planted twin: a release deep-show built with ${PLANT_FEATURES} names DEEP_CODECS_PLANT and DEEP_THREADS_PLANT, so the judge fails it`, () => {
    const build = leased(['cargo', 'build', '--release', '--locked', '-q', '-p', 'deep-show', '--bin', 'deep-show', '--features', PLANT_FEATURES], PLANTED_TARGET);
    if (build.status !== 0) assert.fail(`BLOCKED: the planted release deep-show (--features ${PLANT_FEATURES}) did not build, cargo exit ${build.status}: ${tail(build.stderr)}`);
    const names = plantVariablesNamedBy(join(PLANTED_TARGET, 'release', 'deep-show'));
    assert.deepEqual(
      PLANTED_NAMES.filter((name) => !names.includes(name)),
      [],
      `FAIL: the judge would pass the planted release deep-show: strings names ${names.join(', ') || 'none'}, not ${PLANTED_NAMES.join(' and ')}`,
    );
  }, { timeout: TIMEOUT });
});
