import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';

const TAG = '#1554.ca0647f1';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURES = fileURLToPath(new URL('fixtures/', import.meta.url));
const PROCESSES = 5;
const RUNS = 200;
const WITHIN = 0.005;

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'deep-region-1554-')));
after(() => rmSync(scratch, { recursive: true, force: true }));

const conditions = () => ({ load: loadavg()[0], cores: availableParallelism() });
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const tail = (text) => String(text ?? '').slice(-2000);

function buildRust() {
  const crate = join(scratch, 'region-rs');
  mkdirSync(join(crate, 'src'), { recursive: true });
  copyFileSync(join(FIXTURES, 'region.rs'), join(crate, 'src/main.rs'));
  writeFileSync(join(crate, 'Cargo.toml'), [
    '[package]',
    'name = "region-1554"',
    'version = "0.0.0"',
    'edition = "2021"',
    'publish = false',
    '',
    '[dependencies]',
    `deep-cpu-time = { path = ${JSON.stringify(join(REPO, 'crates/deep-cpu-time'))} }`,
    '',
    '[workspace]',
    '',
  ].join('\n'));
  const target = join(scratch, 'target');
  const built = spawnSync(process.execPath, [join(REPO, 'scripts/throttle.mjs'), 'build', '--', 'cargo', 'build', '--release', '--offline', '-q', '--manifest-path', join(crate, 'Cargo.toml')], {
    cwd: REPO,
    env: { ...process.env, CARGO_TARGET_DIR: target },
    encoding: 'utf8',
    timeout: 900_000, // deadline: one small std-only build, queued behind the machine's build slot
  });
  assert.equal(built.status, 0, `the region program against deep_cpu_time::thread_instructions() -> Option<u64> doesn't build: ${tail(built.stderr)}`);
  return join(target, 'release/region-1554');
}

function runFresh(argv, what) {
  return Array.from({ length: PROCESSES }, (_, i) => {
    const run = spawnSync(argv[0], argv.slice(1), {
      cwd: REPO,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 600_000, // deadline: 400 regions of a few million instructions in one process, at load above the cores
    });
    assert.equal(run.status, 0, `${what}, fresh process ${i + 1} of ${PROCESSES}, exits ${run.status} (${run.signal ?? 'no signal'}): ${tail(run.stderr)}`);
    let output;
    try {
      output = JSON.parse(run.stdout.trim().split('\n').at(-1));
    } catch {
      assert.fail(`${what}, fresh process ${i + 1}, printed no JSON reading: ${tail(run.stdout)} ${tail(run.stderr)}`);
    }
    return output;
  });
}

function judge(t, what, outputs, before, afterRuns) {
  const medians = outputs.map(({ readings, doubled }, i) => {
    const where = `${what}, fresh process ${i + 1} of ${PROCESSES}`;
    for (const [name, list] of [['region', readings], ['doubled region', doubled]]) {
      assert.ok(Array.isArray(list) && list.length === RUNS, `${where}: ${RUNS} readings of the ${name}, not ${JSON.stringify(list)?.slice(0, 200)}`);
      const missing = list.filter((count) => !(Number.isSafeInteger(count) && count > 0));
      assert.equal(missing.length, 0, `${where}: ${missing.length} of ${RUNS} readings of the ${name} are missing or not a positive count on ${process.platform}: ${JSON.stringify(missing.slice(0, 5))}`);
    }
    const single = median(readings);
    const twice = median(doubled) / single;
    assert.ok(twice > 1.5 && twice < 2.5, `${where}: twice the region reads ${twice.toFixed(3)} times its median ${single}, so the reading doesn't count the region`);
    return single;
  });
  const spread = Math.max(...medians) / Math.min(...medians) - 1;
  const seen = `load average ${before.load.toFixed(1)} before and ${afterRuns.load.toFixed(1)} after, on ${before.cores} cores`;
  t.diagnostic(`${what}: medians ${medians.join(', ')}; spread ${(spread * 100).toFixed(3)}%; ${seen}`);
  assert.ok(spread <= WITHIN, `${what}: the ${PROCESSES} processes' medians ${medians.join(', ')} spread ${(spread * 100).toFixed(3)}%, more than ${WITHIN * 100}%; ${seen}`);
  if (!(before.load > before.cores && afterRuns.load > afterRuns.cores)) t.skip(`INCONCLUSIVE: the criterion is stated at a load above the cores; this run saw ${seen}`);
}

test(`${TAG} a fixed region run ${RUNS} times in each of ${PROCESSES} fresh processes, at load above the cores, gives medians within 0.5% in Rust`, { timeout: 4_800_000 }, (t) => { // deadline: a queued build and five fresh processes at load above the cores
  const binary = buildRust();
  const before = conditions();
  const outputs = runFresh([binary], 'Rust (deep_cpu_time::thread_instructions)');
  judge(t, 'Rust (deep_cpu_time::thread_instructions)', outputs, before, conditions());
});

test(`${TAG} a fixed region run ${RUNS} times in each of ${PROCESSES} fresh processes, at load above the cores, gives medians within 0.5% in Node`, { timeout: 3_600_000 }, (t) => { // deadline: five fresh Node processes at load above the cores
  const before = conditions();
  const outputs = runFresh([process.execPath, join(FIXTURES, 'region.mjs')], 'Node (threadInstructions in benchmarks/thread-instructions.mjs)');
  judge(t, 'Node (threadInstructions in benchmarks/thread-instructions.mjs)', outputs, before, conditions());
});
