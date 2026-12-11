import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ID = '#5393.9c691ed6';
const LEASE = join(REPO, 'scripts', 'lease');
const TARGET = join(REPO, 'target', 'acceptance-5393');
const WAIT_MINUTES = '60';
const BUILD_LIMIT = 3 * 3_600_000;
const RUN_LIMIT = 600_000;
const PLANT = 'no-such-plant-5393';
const ROWS = 1_000;
const EVENTS = 1_000;

const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);

function harness(features) {
  const argv = ['cargo', 'test', '--locked', '-p', 'deep-app', ...features, '--test', 'acceptance_4431', '--no-run', '--message-format=json'];
  const env = { ...process.env, CARGO_TARGET_DIR: TARGET, DEEP_LEASE_WAIT: WAIT_MINUTES };
  delete env.DEEP_HUB_PLANT;
  const build = spawnSync(LEASE, argv, {
    cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: a cold debug build of deep-app's test target under a grant; past it the build is BLOCKED, never a pass
    timeout: BUILD_LIMIT, killSignal: 'SIGKILL',
  });
  if (/^INCONCLUSIVE no grant/m.test(build.stdout ?? '')) assert.fail(`INCONCLUSIVE: no build grant within ${WAIT_MINUTES} minutes, so \`${argv.join(' ')}\` was not run: ${tail(build.stdout)}`);
  if (build.error) assert.fail(`BLOCKED: \`${argv.join(' ')}\` under scripts/lease did not finish: ${build.error.message}`);
  if (build.status !== 0) assert.fail(`BLOCKED: \`${argv.join(' ')}\` did not build, exit ${build.status}: ${tail(build.stderr)}`);
  const executable = (build.stdout ?? '').split('\n').filter((line) => line.startsWith('{')).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).find((m) => m?.reason === 'compiler-artifact' && m.target?.name === 'acceptance_4431' && m.executable)?.executable;
  if (!executable || !existsSync(executable)) assert.fail(`BLOCKED: \`${argv.join(' ')}\` named no acceptance_4431 executable: ${tail(build.stdout)}`);
  return executable;
}

function report(executable) {
  const run = spawnSync(executable, [], {
    cwd: REPO, env: { ...process.env, DEEP_HUB_PLANT: PLANT }, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: the harness feeds 1,000 events 5 ms apart; past this it hung, which is BLOCKED, never a pass
    timeout: RUN_LIMIT, killSignal: 'SIGKILL',
  });
  if (run.error || run.status !== 0) assert.fail(`BLOCKED: ${executable.slice(REPO.length)} with DEEP_HUB_PLANT=${PLANT} did not finish, exit ${run.status}: ${tail(run.error?.message ?? run.stderr)}`);
  const line = (run.stdout ?? '').split('\n').filter((l) => l.startsWith('{')).at(-1);
  if (!line) assert.fail(`BLOCKED: ${executable.slice(REPO.length)} printed no report: ${tail(run.stdout)}`);
  const r = JSON.parse(line);
  if (r.plant !== PLANT || r.rows !== ROWS || r.events?.length !== EVENTS) assert.fail(`BLOCKED: the report read plant ${r.plant}, ${r.rows} rows and ${r.events?.length} events, not ${PLANT}, ${ROWS} and ${EVENTS}`);
  return r;
}

describe(`${ID} DEEP_HUB_PLANT makes the list whole only in a deep-app built with env-plants`, () => {
  test(`${ID} a deep-app built with env-plants takes the whole list on every patch when DEEP_HUB_PLANT is set`, () => {
    const r = report(harness(['--features', 'env-plants']));
    const patched = r.events.filter((e) => e.rebuilt < ROWS);
    assert.deepEqual(
      patched.slice(0, 3).map((e) => `event ${e.k} (${e.kind} for ${e.row}) rebuilt ${e.rebuilt} rows`),
      [],
      `FAIL: with env-plants and DEEP_HUB_PLANT=${PLANT}, ${patched.length} of ${r.events.length} hub events patched the list instead of taking all ${ROWS} rows whole`,
    );
  });

  test(`${ID} a deep-app built without env-plants never takes the whole list when DEEP_HUB_PLANT is set`, () => {
    const r = report(harness([]));
    const whole = r.events.filter((e) => e.rebuilt >= ROWS);
    assert.deepEqual(
      whole.slice(0, 3).map((e) => `event ${e.k} (${e.kind} for ${e.row}) rebuilt ${e.rebuilt} rows`),
      [],
      `FAIL: without env-plants and with DEEP_HUB_PLANT=${PLANT}, ${whole.length} of ${r.events.length} hub events took the whole list`,
    );
  });
});
