import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const AFFECTED = pathToFileURL(join(CHECKOUT, 'scripts/affected.mjs')).href;
const BENCHMARK = pathToFileURL(join(CHECKOUT, 'scripts/benchmark.mjs')).href;
const COUNTERS = new URL('../4689/plants/counters.mjs', import.meta.url).href;
const CORES = 1024;
const ID = 'tests/acceptance/9406/timed.test.mjs > a budget';
const UNSET = /^(?:DEEP_|GH_|GITHUB_|PLANT_|NODE_OPTIONS$|NODE_TEST_CONTEXT$|CARGO_MAKEFLAGS$|MAKEFLAGS$|MFLAGS$)/;

const SCENE = `import { idleMark, idleSince } from ${JSON.stringify(BENCHMARK)};
import { classify } from ${JSON.stringify(AFFECTED)};
const id = ${JSON.stringify(ID)};
const mark = idleMark();
while (performance.now() - mark.at < 300);
const idle = idleSince(mark);
const result = classify([{ id, state: 'FAIL', message: 'p50 2.1x the merge base' }], [], { timing: [id], failures: {}, lint: {} }, idle);
process.stdout.write(JSON.stringify({ idle, result }));`;

function scene(t, { idle, load }) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1406-redraft-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const folder of ['home', 'tmp']) mkdirSync(join(dir, folder));
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name))),
    HOME: join(dir, 'home'),
    TMPDIR: join(dir, 'tmp'),
    NODE_OPTIONS: `--import=${COUNTERS}`,
    PLANT_4689_COUNTERS: 'planted',
    PLANT_4689_CORES: String(CORES),
    PLANT_4689_IDLE: String(idle),
    PLANT_4689_LOAD: String(load),
  };
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', SCENE], { cwd: dir, env, encoding: 'utf8', timeout: 120_000 }); // deadline: a child that hangs fails here instead of holding the suite
  assert.equal(child.status, 0, `the classify scene exited ${child.status}:\n${child.stdout}${child.stderr}`);
  const { idle: reading, result } = JSON.parse(child.stdout);
  assert.ok(Number.isFinite(reading) && Math.abs(reading - idle * 1000) <= 20, `idleSince read ${reading} thousandths, not ${idle * 1000} within 20`);
  return { reading, result, shown: `idle read ${reading} thousandths, planted ${idle} of ${CORES} cores beside a load of ${load}\n${JSON.stringify(result, null, 2)}` };
}

test('#1406.28b2532a AC2 a baseline timing failure with one core or more idle reads FAIL from classify, even beside a load above the core count', (t) => {
  const { result, shown } = scene(t, { idle: 1.5, load: CORES * 2 });
  assert.ok(result.fresh.some((f) => f.id === ID && f.state === 'FAIL'), `with 1.5 cores idle the failure is not in fresh as FAIL\n${shown}`);
  assert.ok(!result.unsure.some((f) => f.id === ID), `with 1.5 cores idle the failure was set apart into unsure\n${shown}`);
});

test('#1406.9024eb9f AC3 the same failure with under one core idle reads INCONCLUSIVE, naming the idle reading, even beside a load below the core count', (t) => {
  const { reading, result, shown } = scene(t, { idle: 0.64, load: 0.5 });
  const excused = result.unsure.find((f) => f.id === ID);
  assert.equal(excused?.state, 'INCONCLUSIVE', `with 0.64 cores idle the failure is not INCONCLUSIVE\n${shown}`);
  const names = [String(reading), (reading / 1000).toFixed(2), (reading / 1000).toFixed(3)];
  assert.ok(names.some((name) => new RegExp(`(?<![\\d.])${name.replace('.', '\\.')}(?![\\d])`).test(excused.message)), `the message names none of ${names.join(', ')}, the idle reading passed in\n${shown}`);
  assert.ok(!result.fresh.some((f) => f.id === ID), `with 0.64 cores idle the failure is also in fresh\n${shown}`);
});
