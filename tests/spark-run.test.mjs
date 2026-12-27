import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { judge, worst } from '../scripts/spark-run/verdict.mjs';
import { ask, builds, go, notes, ownLines, over, plan, queue, repository, result, runThrough, shown, states, testStep, until, wait, words } from './acceptance/6405/helpers.mjs';

const steps = {
  vitest: { kind: 'test', bound: 600, run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', 'a/'] },
  cargo: { kind: 'test', bound: 600, run: ['cargo', 'test', '--frozen'] },
  build: { kind: 'build', bound: 600, run: ['cargo', 'build', '--frozen'] },
  node: { kind: 'test', bound: 600, run: ['node', '--test', 'a/x.test.mjs', 'a/y.test.mjs'] },
  red: { kind: 'test', bound: 600, fails: 'one is not two', run: ['cargo', 'test', '--frozen'] },
  script: { kind: 'lane', bound: 600, run: ['node', 'scripts/size-ratchet.mjs'] },
};
const passed = ' ✓ a/x.test.ts > one 3ms\n      Tests  2 passed (2)\n';
const cargoLine = (state, counts) => `test result: ${state}. ${counts}; 0 measured; 0 filtered out; finished in 0.1s\n`;
const nodeLines = (first, pass) => `${first}\n✔ adds (0.5ms)\n${['tests 2', `pass ${pass}`, 'fail 0', 'cancelled 0', 'skipped 0', 'todo 0'].map((line) => `ℹ ${line}\n`).join('')}`;
const expected = [
  ['a node test file with no test beside one that passes', 'node', 0, nodeLines('✔ a/x.test.mjs (30.1ms)', 2), 'INCONCLUSIVE'],
  ['two passed node tests', 'node', 0, nodeLines('✔ takes away (0.4ms)', 2), 'PASS'],
  ['a cargo panic with the words the plan expects', 'red', 101, `thread a panicked at x.rs:1:2:\none is not two\nnote: run with RUST_BACKTRACE=1\n${cargoLine('FAILED', '0 passed; 1 failed; 0 ignored')}`, 'RED'],
  ['a cargo panic beside those words', 'red', 101, `one is not two\nthread a panicked at x.rs:1:2:\nno file\nnote: run with RUST_BACKTRACE=1\none is not two\n${cargoLine('FAILED', '0 passed; 1 failed; 0 ignored')}`, 'FAIL'],
  ['a passed vitest file', 'vitest', 0, passed, 'PASS'],
  ['vitest\'s colours', 'vitest', 0, passed.replace('Tests', '\x1b[2mTests\x1b[22m'), 'PASS'],
  ['a skipped vitest test', 'vitest', 0, ' Tests  1 passed | 1 skipped (2)\n', 'INCONCLUSIVE'],
  ['a failed assertion', 'vitest', 1, 'AssertionError: expected 0 to be 3\n Tests  1 failed (1)\n', 'FAIL'],
  ['a failure with no assertion', 'vitest', 1, 'Error: Test timed out in 5000ms.\n Tests  1 failed (1)\n', 'INCONCLUSIVE'],
  ['a failure on a full disk', 'vitest', 1, 'AssertionError: x\nError: ENOSPC\n Tests  1 failed (1)\n', 'INCONCLUSIVE'],
  ['passed tests beside a nonzero exit', 'vitest', 1, passed, 'INCONCLUSIVE'],
  ['a passed cargo test', 'cargo', 0, cargoLine('ok', '3 passed; 0 failed; 1 ignored'), 'PASS'],
  ['a cargo filter that matches nothing', 'cargo', 0, cargoLine('ok', '0 passed; 0 failed; 0 ignored'), 'INCONCLUSIVE'],
  ['a panicked cargo test', 'cargo', 101, `thread a panicked at x.rs:1\n${cargoLine('FAILED', '1 passed; 1 failed; 0 ignored')}`, 'FAIL'],
  ['a compile under a test grant', 'cargo', 0, `   Compiling deep-show v0.1.0\n${cargoLine('ok', '3 passed; 0 failed; 0 ignored')}`, 'INVALID'],
  ['a compile error', 'build', 101, 'error: could not compile `x`\n', 'FAIL'],
  ['a crate that was never fetched', 'build', 101, 'error: failed to get `x`\n --offline was specified\n', 'BLOCKED'],
  ['a check\'s findings', 'script', 1, 'FAIL size: x.rs: 1503 lines\n', 'FAIL'],
  ['a script that throws', 'script', 1, 'Error: no list\n    at file:///x.mjs:3:7\n', 'BLOCKED'],
  ['a nonzero exit that says nothing', 'script', 1, 'something\n', 'INCONCLUSIVE'],
  ['a time limit inside the command', 'vitest', 124, passed, 'INCONCLUSIVE'],
  ['a command that is not there', 'script', 127, '', 'BLOCKED'],
];
for (const [what, step, code, text, state] of expected) {
  test(`${what} reads ${state}`, () => assert.equal(judge(steps[step], { began: 1, code }, text)[0], state));
}

test('a stop, a bound, a kill for memory and a missed grant read INCONCLUSIVE over passed tests', () => {
  for (const record of [{ stopped: 'SIGTERM' }, { timedOut: true }, { outOfMemory: 1 }]) assert.equal(judge(steps.vitest, { began: 1, code: 0, ...record }, passed)[0], 'INCONCLUSIVE');
  assert.equal(judge(steps.vitest, { outer: 3 }, 'INCONCLUSIVE no grant: waited 30 min\n')[0], 'INCONCLUSIVE');
});

test('the run reads its worst step', () => {
  assert.deepEqual([worst([]), worst(['PASS', 'RED']), worst(['RED', 'INCONCLUSIVE']), worst(['BLOCKED', 'FAIL', 'PASS'])], ['PASS', 'RED', 'INCONCLUSIVE', 'FAIL']);
});

const linux = { skip: process.platform !== 'linux' && 'spark-run.mjs wait runs on Linux', timeout: 300_000 };
async function closes(t, run, change, why) {
  const box = repository(t, {});
  plan(box, run, [builds]);
  queue(box, ask(run, 60));
  const child = wait(box, run);
  assert.ok(await until(box, () => child.output().includes('WAITING'), 60_000), `it never began to wait${shown(box, child)}`);
  change(box);
  await until(box, () => over(child), 60_000);
  assert.deepEqual(words(box, run), ['END'], `a run that was to close before it started wrote other lines${shown(box, child)}`);
  assert.match(ownLines(box, run)[0].text, why);
  assert.deepEqual([notes(box), child.exitCode], [[], 1]);
}

test('wait closes at its GO when the checkout it runs from has moved to another commit', linux, (t) => closes(t, 'moves', (box) => {
  box.git('commit', '-q', '--allow-empty', '-m', 'the checkout moves on');
  queue(box, go('moves', 1));
}, /checkout .* changed/));

test('wait closes at its GO when a script of its checkout has been edited', linux, (t) => closes(t, 'edited', (box) => {
  appendFileSync(join(box.checkout, 'scripts/spark-run/inside.mjs'), '\n');
  queue(box, go('edited', 1));
}, /checkout .* changed/));

test('wait writes END when it can no longer read the queue file', linux, (t) => closes(t, 'unread', (box) => rmSync(box.queue), /wait for its GO failed/));

const crate = {
  'Cargo.toml': '[package]\nname = "small"\nversion = "0.1.0"\nedition = "2021"\n',
  'Cargo.lock': '# This file is automatically @generated by Cargo.\n# It is not intended for manual editing.\nversion = 4\n\n[[package]]\nname = "small"\nversion = "0.1.0"\n',
  'src/lib.rs': 'pub fn one() -> u8 {\n    1\n}\n',
};
const quietBuild = (bin) => `import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { root } from '../tools/note.mjs';
test('builds the crate and keeps what cargo prints', () => {
  execFileSync('${bin}/cargo', ['build', '--locked', '--offline'], { cwd: root, env: { ...process.env, PATH: '${bin}:' + process.env.PATH, RUSTC_WRAPPER: '' }, stdio: 'pipe' });
});
`;

test('a test that compiles in its tree reads INVALID though it prints none of it, and PASS once there is nothing left to compile', linux, async (t) => {
  const box = repository(t, { ...crate, 'tests/quiet.test.mjs': quietBuild(dirname(execFileSync('rustup', ['which', 'cargo'], { encoding: 'utf8' }).trim())) });
  const steps = [builds, testStep('quiet'), testStep('again', { run: ['node', '--test', 'tests/quiet.test.mjs'] })];
  const child = await runThrough(box, 'compiles', steps);
  assert.deepEqual(states(box, 'compiles', steps), { builds: 'PASS', quiet: 'INVALID', again: 'PASS' }, `a build hidden in a test step was not told from none${shown(box, child)}`);
  assert.match(result(box, 'compiles'), /compiled 1 crates? outside a build step: small/);
});
