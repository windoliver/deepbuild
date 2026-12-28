import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const AFFECTED = pathToFileURL(join(CHECKOUT, 'scripts/affected.mjs')).href;
export const READING_THE_LOAD = new URL('./plants/classify-reading-the-load.mjs', import.meta.url).href;
const BENCHMARK = pathToFileURL(join(CHECKOUT, 'scripts/benchmark.mjs')).href;
const COUNTERS = new URL('./plants/counters.mjs', import.meta.url).href;

export const CORES = 4;
export const ID = 'tests/acceptance/9689/timed.test.mjs > stays within its budget';
export const CASES = [
  { name: '1.5 cores idle beside a load of 200', idle: 1.5, load: 200, expected: 'counted as a failure' },
  { name: '0.5 cores idle beside a load of 0.5', idle: 0.5, load: 0.5, expected: 'set apart' },
];

const UNSET = /^(?:DEEP_|GH_|GITHUB_|PLANT_|NODE_OPTIONS$|NODE_TEST_CONTEXT$|CARGO_MAKEFLAGS$|MAKEFLAGS$|MFLAGS$)/;

const SCENE = (module) => `import { idleMark, idleSince } from ${JSON.stringify(BENCHMARK)};
import { classify } from ${JSON.stringify(module)};
const id = ${JSON.stringify(ID)};
const mark = idleMark();
while (performance.now() - mark.at < 300);
const idle = idleSince(mark);
const result = classify([{ id, state: 'FAIL', message: 'p50 2.1x the merge base' }], [], { timing: [id], failures: {}, lint: {} }, idle);
process.stdout.write(JSON.stringify({ idle, result }));`;

export function outcome(result) {
  const fresh = result.fresh.some((failure) => failure.id === ID && failure.state === 'FAIL');
  const apart = result.unsure.some((failure) => failure.id === ID && failure.state === 'INCONCLUSIVE');
  if (fresh && !apart) return 'counted as a failure';
  if (apart && !fresh) return 'set apart';
  return 'neither';
}

export function scene(t, module, { idle, load, counters = 'planted' }) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4689-classify-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const folder of ['home', 'tmp']) mkdirSync(join(dir, folder));
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name))),
    HOME: join(dir, 'home'),
    TMPDIR: join(dir, 'tmp'),
    NODE_OPTIONS: `--import=${COUNTERS}`,
    PLANT_4689_COUNTERS: counters,
    PLANT_4689_CORES: String(CORES),
    PLANT_4689_IDLE: String(idle),
    PLANT_4689_LOAD: String(load),
  };
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', SCENE(module)], { cwd: dir, env, encoding: 'utf8', timeout: 120_000 }); // deadline: a child that hangs fails here instead of holding the suite
  assert.equal(child.status, 0, `the classify scene exited ${child.status}:\n${child.stdout}${child.stderr}`);
  const { idle: reading, result } = JSON.parse(child.stdout);
  return { reading, result, outcome: outcome(result), shown: `idle read ${reading} thousandths over the block, planted ${idle} of ${CORES} cores beside a load of ${load}\n${JSON.stringify(result, null, 2)}` };
}
