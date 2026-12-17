import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const LEASE = join(REPO, 'scripts', 'lease');
const TARGET = join(REPO, 'target', 'acceptance-5393');
const WAIT_MINUTES = '5';
const BUILD_LIMIT = 16 * 60_000;
const RUN_LIMIT = 3 * 60_000;
export const PLANT = 'no-such-plant-5393';
export const ROWS = 1_000;
const EVENTS = 1_000;

const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);

const fastProfile = () => {
  const named = [...readFileSync(join(REPO, 'Cargo.toml'), 'utf8').matchAll(/^\[profile\.dev\.package\.("[^"]+"|[\w-]+)\]/gm)].map((m) => m[1]);
  return [
    'profile.dev.debug=0',
    'profile.dev.incremental=false',
    ...named.map((name) => `profile.dev.package.${name.startsWith('"') ? name : `"${name}"`}.opt-level=0`),
  ].flatMap((setting) => ['--config', setting]);
};

export function harness(features) {
  const argv = ['cargo', 'test', '--locked', ...fastProfile(), '-p', 'deep-app', ...features, '--test', 'acceptance_4431', '--no-run', '--message-format=json'];
  const shown = `cargo test --locked -p deep-app ${features.join(' ')} --test acceptance_4431 --no-run`.replace(/\s+/g, ' ');
  const env = { ...process.env, CARGO_TARGET_DIR: TARGET, DEEP_LEASE_WAIT: WAIT_MINUTES };
  delete env.DEEP_HUB_PLANT;
  const build = spawnSync(LEASE, argv, {
    cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: the lease's grant wait plus one cold debug build of deep-app's test target; past it the build is BLOCKED, never a pass
    timeout: BUILD_LIMIT, killSignal: 'SIGKILL',
  });
  if (/^INCONCLUSIVE no grant/m.test(build.stdout ?? '')) assert.fail(`INCONCLUSIVE: no build grant within ${WAIT_MINUTES} minutes, so \`${shown}\` was not run: ${tail(build.stdout)}`);
  if (build.error) assert.fail(`BLOCKED: \`${shown}\` under scripts/lease did not finish: ${build.error.message}`);
  if (build.status !== 0) assert.fail(`BLOCKED: \`${shown}\` did not build, exit ${build.status}: ${tail(build.stderr)}`);
  const executable = (build.stdout ?? '').split('\n').filter((line) => line.startsWith('{')).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).find((m) => m?.reason === 'compiler-artifact' && m.target?.name === 'acceptance_4431' && m.executable)?.executable;
  if (!executable || !existsSync(executable)) assert.fail(`BLOCKED: \`${shown}\` named no acceptance_4431 executable: ${tail(build.stdout)}`);
  return executable;
}

export function report(executable) {
  const run = spawnSync(executable, [], {
    cwd: REPO, env: { ...process.env, DEEP_HUB_PLANT: PLANT }, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: the harness feeds 1,000 events 5 ms apart; past this it hung, which is BLOCKED, never a pass
    timeout: RUN_LIMIT, killSignal: 'SIGKILL',
  });
  const name = executable.split('/').at(-1);
  if (run.error || run.status !== 0) assert.fail(`BLOCKED: ${name} with DEEP_HUB_PLANT=${PLANT} did not finish, exit ${run.status}: ${tail(run.error?.message ?? run.stderr)}`);
  const line = (run.stdout ?? '').split('\n').filter((l) => l.startsWith('{')).at(-1);
  if (!line) assert.fail(`BLOCKED: ${name} printed no report: ${tail(run.stdout)}`);
  const r = JSON.parse(line);
  if (r.plant !== PLANT || r.rows !== ROWS || r.events?.length !== EVENTS) assert.fail(`BLOCKED: the report read plant ${r.plant}, ${r.rows} rows and ${r.events?.length} events, not ${PLANT}, ${ROWS} and ${EVENTS}`);
  return r;
}

export const said = (events) => events.slice(0, 3).map((e) => `event ${e.k} (${e.kind} for ${e.row}) rebuilt ${e.rebuilt} rows`);
