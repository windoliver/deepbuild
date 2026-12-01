import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ID = '#2660.d4682fc0';
const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const TARGET = ['--locked', '-p', 'deep-marks-render', '--test', 'acceptance_2660_ac5_counts'];
const MINUTE = 60_000;

const env = Object.assign(
  Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT' && !key.startsWith('GIT_'))),
  { PATH: [join(homedir(), '.cargo/bin'), process.env.PATH ?? '/usr/bin:/bin'].join(delimiter), CARGO_TERM_COLOR: 'never', NO_COLOR: '1' },
);

function cargo(args) {
  const ran = spawnSync('cargo', args, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 80 * MINUTE });
  if (ran.error || ran.signal) throw new Error(`INCONCLUSIVE cargo ${args.join(' ')} did not finish: ${ran.error?.message ?? ran.signal}`);
  return { status: ran.status, out: `${ran.stdout}${ran.stderr}` };
}

let built = false;

function holds(name) {
  if (!built) {
    const build = cargo(['test', ...TARGET, '--no-run']);
    if (build.status !== 0) throw new Error(`BLOCKED acceptance_2660_ac5_counts does not build:\n${build.out.slice(-4000)}`);
    built = true;
  }
  const { status, out } = cargo(['test', ...TARGET, '--', '--exact', name]);
  const said = out.split('\n').filter((line) => line.includes(ID) || /panicked|^test /.test(line)).join('\n');
  assert.ok(status === 0 && out.includes(`test ${name} ... ok`), `${ID} ${name} does not pass:\n${said}`);
}

test(`${ID} a warm shape of a text that fits builds its key once, counted`, { timeout: 90 * MINUTE }, () => {
  holds('a_warm_shape_of_a_text_that_fits_builds_its_key_once');
});

test(`${ID} a painted 1,000-triangle mesh builds its path in no more allocations and bytes than a builder started empty takes, counted`, { timeout: 90 * MINUTE }, () => {
  holds('a_painted_mesh_builds_its_path_with_no_more_than_a_builder_started_empty_takes');
});
