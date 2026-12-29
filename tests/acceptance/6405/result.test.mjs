import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { LONG, MINUTE, ask, builds, go, over, ownLines, plan, queue, repository, result, rows, runThrough, shown, start, states, testStep, until, wait, words } from './helpers.mjs';

const HELD = 20, RUNS = 3;
const HOLDER = `import { existsSync, writeFileSync } from 'node:fs';
const [, , started, last] = process.argv;
writeFileSync(started, '');
const look = setInterval(() => { if (existsSync(last)) { clearInterval(look); setTimeout(() => process.exit(0), ${HELD * 1_000}); } }, 50);
`;
const SLOW = `import test from 'node:test';
test('takes its time', () => new Promise((done) => setTimeout(done, ${RUNS * 1_000})));
`;
const RED = `import assert from 'node:assert/strict';
import test from 'node:test';
test('adds', () => assert.equal(2 + 2, 5, 'the sum is four, not five'));
`;
const SAYS_HOME = `import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import test from 'node:test';
test('reads ' + homedir() + '/settings', () => assert.fail('nothing at ' + homedir() + '/settings'));
`;
const PASSES = "import test from 'node:test';\ntest('passes', () => {});\n";

async function takeEveryTestGrant(box) {
  const last = join(box.dir, 'holders.last'), holder = join(box.dir, 'holder.mjs');
  writeFileSync(holder, HOLDER);
  for (let k = 0; k < 16; k++) {
    const started = join(box.dir, `holder-${k}.started`);
    const child = start(box, ['scripts/throttle.mjs', 'test', '--wait', '0.1', '--', process.execPath, holder, started, last]);
    await until(box, () => existsSync(started) || over(child), MINUTE);
    if (!existsSync(started)) return { held: k, endAfterHeld: () => writeFileSync(last, '') };
  }
  return { held: 0 };
}
const asksForATestGrant = (box) => {
  try {
    return JSON.parse(readFileSync(join(box.table, 'table.json'), 'utf8')).requests.some((request) => request.class === 'test');
  } catch {
    return false;
  }
};

test('#6405.285eedca the RESULT is one line with every step\'s name, state, seconds waited and seconds run, the wait for a test grant counted apart from the run', LONG, async (t) => {
  const box = repository(t, { 'tests/slow.test.mjs': SLOW, 'tests/red.test.mjs': RED });
  const run = 'i6405waited', steps = [builds, testStep('slow'), testStep('red', { fails: 'the sum is four, not five' })];
  const grants = await takeEveryTestGrant(box);
  assert.ok(grants.held, `the table's test grants never ran out, so the step would wait for none${shown(box)}`);
  plan(box, run, steps);
  queue(box, ask(run, 60), go(run, 30));
  const child = wait(box, run);
  await until(box, () => asksForATestGrant(box) || over(child), 5 * MINUTE);
  assert.ok(!over(child) && asksForATestGrant(box), `the test step asked for no test grant while ${grants.held} were held${shown(box, child)}`);
  grants.endAfterHeld();
  await until(box, () => over(child), 5 * MINUTE);

  assert.deepEqual(words(box, run), ['START', 'RESULT', 'END'], `the run didn't write one RESULT line${shown(box, child)}`);
  const stray = readFileSync(box.queue, 'utf8').split('\n').filter((line) => line && !/^[A-Z]+ \S+ \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ \S+/.test(line));
  assert.deepEqual(stray, [], `the queue holds lines that are none of its own form${shown(box, child)}`);
  const found = rows(result(box, run), steps);
  assert.deepEqual(Object.fromEntries(Object.entries(found).map(([name, { state }]) => [name, state])), { builds: 'PASS', slow: 'PASS', red: 'RED' }, `the RESULT names other steps or states${shown(box, child)}`);
  for (const [name, { numbers }] of Object.entries(found)) assert.ok(numbers.length >= 2, `the RESULT gives ${name} no seconds waited and seconds run${shown(box, child)}`);
  const { numbers } = found.slow;
  assert.ok(numbers.some((seconds) => seconds >= HELD), `slow waited ${HELD} s or more, and the RESULT reads ${numbers.join(', ')}${shown(box, child)}`);
  assert.ok(numbers.some((seconds) => seconds >= RUNS && seconds < HELD), `slow ran ${RUNS} s and a little more, its wait not counted, and the RESULT reads ${numbers.join(', ')}${shown(box, child)}`);
  assert.equal(child.exitCode, 0, `wait didn't exit 0 with every step PASS or RED${shown(box, child)}`);
});

test('#6405.285eedca no line the runner writes to the queue holds the home folder\'s path, though the run\'s folder is under it and a failing test and a failing build print it', LONG, async (t) => {
  const box = repository(t, { 'tests/says-home.test.mjs': SAYS_HOME, 'tests/unbuilt.test.mjs': PASSES });
  const run = 'i6405home';
  const steps = [builds, testStep('says-home', { fails: 'words it never prints' }), { ...builds, name: 'breaks', run: ['npm', 'run', 'broken'] }, testStep('unbuilt', { needs: ['breaks'] })];
  const child = await runThrough(box, run, steps);
  assert.deepEqual(words(box, run), ['START', 'RESULT', 'END'], `the run didn't write its lines${shown(box, child)}`);
  const read = states(box, run, steps);
  assert.deepEqual(Object.keys(read), steps.map(({ name }) => name), `the RESULT doesn't name every step, the one not run too${shown(box, child)}`);
  assert.equal(read['says-home'], 'FAIL', `the step that prints the home folder reads otherwise${shown(box, child)}`);
  const homes = [box.home, userInfo().homedir].filter((home) => home.length > 1);
  assert.deepEqual(ownLines(box, run).filter(({ line }) => homes.some((home) => line.includes(home))).map(({ word }) => word), [], `lines of the runner hold a home folder's path${shown(box, child)}`);
});
