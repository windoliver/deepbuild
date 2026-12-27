import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { readPlan } from '../scripts/spark-run/plan.mjs';
import { Run, ordersOf } from '../scripts/spark-run/run.mjs';
import { judge, worst } from '../scripts/spark-run/verdict.mjs';
import { ask, builds, go, notes, ownLines, over, plan, queue, repository, result, runThrough, shown, start, states, testStep, until, wait, words } from './acceptance/6405/helpers.mjs';

const steps = {
  vitest: { kind: 'test', bound: 600, run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', 'a/'] },
  cargo: { kind: 'test', bound: 600, run: ['cargo', 'test', '--frozen'] },
  build: { kind: 'build', bound: 600, run: ['cargo', 'build', '--frozen'] },
  node: { kind: 'test', bound: 600, run: ['node', '--test', 'a/x.test.mjs', 'a/y.test.mjs'] },
  red: { kind: 'test', bound: 600, fails: 'one is not two', run: ['cargo', 'test', '--frozen'] },
  vitestRed: { kind: 'test', bound: 600, fails: 'one is not two', run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', 'a/'] },
  two: { kind: 'test', bound: 600, run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', 'a/', 'b/'] },
  rooted: { kind: 'test', bound: 600, run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', '--root=c', 'c/a/'] },
  script: { kind: 'lane', bound: 600, run: ['node', 'scripts/size-ratchet.mjs'] },
};
const passed = ' ✓ a/x.test.ts > one 3ms\n      Tests  2 passed (2)\n';
const cargoLine = (state, counts) => `test result: ${state}. ${counts}; 0 measured; 0 filtered out; finished in 0.1s\n`;
const nodeLines = (first, pass) => `${first}\n✔ adds (0.5ms)\n${['tests 2', `pass ${pass}`, 'fail 0', 'cancelled 0', 'skipped 0', 'todo 0'].map((line) => `ℹ ${line}\n`).join('')}`;
const vitestRed = (more) => ` × a/x.test.ts > one 5ms\n${more}⎯⎯⎯ Failed Tests 1 ⎯⎯⎯\n\n FAIL  a/x.test.ts > one\nAssertionError: one is not two: expected 1 to be 2\n ❯ a/x.test.ts:3:5\n\n      Tests  1 failed (1)\n`;
const panicked = `     Running unittests src/lib.rs (target/debug/deps/a-1)\nthread a panicked at x.rs:1:2:\none is not two\nnote: run with RUST_BACKTRACE=1\n${cargoLine('FAILED', '0 passed; 1 failed; 0 ignored')}`;
const expected = [
  ['a vitest failure with the words the plan expects', 'vitestRed', 1, vitestRed(''), 'RED'],
  ['that failure beside a vitest suite that threw while it loaded', 'vitestRed', 1, vitestRed('⎯⎯⎯ Failed Suites 1 ⎯⎯⎯\n\n FAIL  a/y.test.ts [ a/y.test.ts ]\nTypeError: x is not a function\n\n'), 'INCONCLUSIVE'],
  ['that failure beside an error outside every vitest test', 'vitestRed', 1, `${vitestRed('')}     Errors  1 error\n`, 'INCONCLUSIVE'],
  ['a vitest folder with no test in the output', 'two', 0, passed, 'INCONCLUSIVE'],
  ['a vitest folder named from the checkout under a root of its own', 'rooted', 0, passed, 'PASS'],
  ['a cargo panic with the words the plan expects, in one of its binaries', 'red', 101, panicked, 'RED'],
  ['that panic beside a cargo test binary that died without a result', 'red', 101, `${panicked}     Running tests/b.rs (target/debug/deps/b-1)\n`, 'INCONCLUSIVE'],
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
  ['a passed cargo test', 'cargo', 0, cargoLine('ok', '3 passed; 0 failed; 0 ignored'), 'PASS'],
  ['a cargo test left ignored', 'cargo', 0, cargoLine('ok', '3 passed; 0 failed; 1 ignored'), 'INCONCLUSIVE'],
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
  test(`${what} reads ${state}`, () => assert.equal(judge(steps[step], { began: 1, code, outer: code }, text)[0], state));
}

test('a stop, a bound, a kill for memory and a missed grant read INCONCLUSIVE over passed tests', () => {
  for (const record of [{ stopped: 'SIGTERM' }, { timedOut: true }, { outOfMemory: 1 }]) assert.equal(judge(steps.vitest, { began: 1, code: 0, ...record }, passed)[0], 'INCONCLUSIVE');
  assert.equal(judge(steps.vitest, { outer: 3 }, 'INCONCLUSIVE no grant: waited 30 min\n')[0], 'INCONCLUSIVE');
});

test('an exit recorded inside a step that is not the exit it ended with reads INCONCLUSIVE', () => {
  assert.equal(judge(steps.vitest, { began: 1, code: 0, outer: 1 }, passed)[0], 'INCONCLUSIVE');
});

const planOf = (...more) => JSON.stringify({
  pr: null, issue: 6405, branch: 'claude/small', head: 'a'.repeat(40), main: 'b'.repeat(40), session: 'a session', landing: false, diskGB: 1,
  steps: [{ name: 'deps', kind: 'build', bound: 60, run: ['npm', 'ci'] }, ...more.map((step) => ({ bound: 60, ...step }))],
});
const reads = (kind, ...run) => [{ name: 'reads', kind, needs: ['deps'], noHelpers: 'it reads only files of its own', run: ['node', ...run] }];
const compiles = (...run) => [{ name: 'compiles', kind: 'build', run }];
const cargoPair = (built, tested) => [...compiles('cargo', 'test', '--locked', '--no-run', ...built), { name: 'counts', kind: 'test', needs: ['compiles'], run: ['cargo', 'test', '--locked', ...tested] }];
const vitest = ['node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose'];
for (const [what, taken, refused] of [
  ['a reporter that is not node\'s spec', reads('test', '--test', '--test-reporter=spec', 'tests/x.test.mjs'), reads('test', '--test', '--test-reporter=tap', 'tests/x.test.mjs')],
  ['a reporter of the tree', reads('test', '--test', 'tests/x.test.mjs'), reads('test', '--test', '--test-reporter=./tests/own.mjs', 'tests/x.test.mjs')],
  ['a vitest pool of the tree', reads('test', ...vitest, '--pool=forks', 'tests/x.test.ts'), reads('test', ...vitest, '--pool=./tests/own.mjs', 'tests/x.test.ts')],
  ['a script run as a test file', reads('test', '--test', 'scripts/x.test.mjs'), reads('test', '--test', 'scripts/release.mjs')],
  ['a test step whose tests nobody counts', reads('lane', 'scripts/size-ratchet.mjs'), reads('test', 'scripts/size-ratchet.mjs')],
  ['a proof lane under another spelling of its path', reads('lane', 'scripts/proof.mjs', 'guard'), reads('lane', 'scripts/./proof.mjs', 'before')],
  ['a whole suite under another spelling of its path', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts//affected.mjs')],
  ['a whole suite run by npm', compiles('npm', 'run', 'build'), compiles('npm', 'run', 'preflight')],
  ['eight jobs behind another option', compiles('cargo', 'build', '--locked', '-v', '-j4'), compiles('cargo', 'build', '--locked', '-vj8')],
  ['every processor as jobs', compiles('cargo', 'build', '--locked', '-j', '4'), compiles('cargo', 'build', '--locked', '-jdefault')],
  ['a cargo test built with another feature', cargoPair(['-F', 'a'], ['-F', 'a']), cargoPair(['-F', 'a'], ['-F', 'b'])],
  ['a cargo test built for another target', cargoPair(['--target', 'a'], ['--target', 'a']), cargoPair(['--target', 'a'], ['--target', 'b'])],
]) {
  test(`a plan with ${what} is refused`, () => {
    assert.deepEqual(readPlan(planOf(...taken)).errors, []);
    assert.equal(readPlan(planOf(...refused)).errors.length, 1, `${JSON.stringify(refused)} was taken`);
  });
}

test('a GO counts from the coordinator alone, not from a session whose name begins as its does', () => {
  const orders = (who) => ordersOf('named', `ASK named 2026-12-27T01:00:00Z (a session) one run\nGO named 2026-12-27T01:01:00Z ${who} go ahead\n`).go;
  assert.ok(orders('coord-test-runs'));
  assert.equal(orders('coord-test-runs-2'), null);
});

test('the run reads its worst step', () => {
  assert.deepEqual([worst([]), worst(['PASS', 'RED']), worst(['RED', 'INCONCLUSIVE']), worst(['BLOCKED', 'FAIL', 'PASS'])], ['PASS', 'RED', 'INCONCLUSIVE', 'FAIL']);
});

const linux = { skip: process.platform !== 'linux' && 'spark-run.mjs wait runs on Linux', timeout: 300_000 };
async function closes(t, run, change, why, named = () => '') {
  const box = repository(t, {});
  const folder = plan(box, run, [builds]);
  queue(box, ask(run, 60) + named(box, folder));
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

test('wait closes when a newer ASK names another runner', linux, (t) => closes(t, 'another', (box) => {
  queue(box, `${ask('another', 2)} runner 0123456789`, go('another', 1));
}, /newest ASK/));

test('wait closes when a newer ASK leaves out the plan and the runner that the ASK before it named', linux, (t) => closes(t, 'unnamed', (box) => {
  queue(box, ask('unnamed', 2), go('unnamed', 1));
}, /newest ASK/, (box, folder) => ` plan ${createHash('md5').update(readFileSync(join(folder, 'plan'))).digest('hex').slice(0, 8)} runner ${box.git('rev-parse', '--short=10', 'HEAD')}`));

test('wait on a plan it refuses writes END', linux, async (t) => {
  const box = repository(t, {});
  writeFileSync(join(plan(box, 'refused', [builds]), 'plan'), '{}');
  const child = wait(box, 'refused');
  await until(box, () => over(child), 60_000);
  assert.match(readFileSync(box.queue, 'utf8'), /^END refused \S+Z \(spark-run\.mjs\) exit 1; refused: .*\n$/, `a unit ended with no END${shown(box, child)}`);
  assert.equal(child.exitCode, 1);
});

for (const [what, run, change, why] of [
  ['a script of its checkout is not as committed', 'edited', (box) => appendFileSync(join(box.checkout, 'scripts/spark-run/inside.mjs'), '\n'), /scripts are not those of its commit/],
  ['git gives no commit for its checkout', 'nogit', (box) => renameSync(join(box.checkout, '.git'), join(box.dir, 'git')), /gives no commit/],
]) {
  test(`wait starts nothing when ${what}, though a GO stands`, linux, async (t) => {
    const box = repository(t, {});
    plan(box, run, [builds]);
    change(box);
    queue(box, ask(run, 60), go(run, 30));
    const child = wait(box, run);
    await until(box, () => over(child), 120_000);
    assert.deepEqual([notes(box), words(box, run), child.exitCode], [[], ['END'], 1], `a runner that no commit names went on${shown(box, child)}`);
    assert.match(readFileSync(box.queue, 'utf8').trimEnd().split('\n').at(-1), why);
  });
}

test('a run outside a unit, on an ASK that names no plan and runner, says both', linux, async (t) => {
  const box = repository(t, {});
  await runThrough(box, 'loose', [builds]);
  for (const { word, text } of ownLines(box, 'loose').filter((line) => line.word !== 'END')) assert.match(text, /no unit of its own, so no cap .* its ASK does not name this plan and runner/, `${word} does not say it`);
});

const later = { 'tests/later.test.mjs': "import test from 'node:test';\nimport { note } from '../tools/note.mjs';\ntest('runs', () => note('later'));\n" };
const meddles = (lines) => ({ ...later, 'tests/meddles.test.mjs': `import { execFileSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { root } from '../tools/note.mjs';
const checkout = join(homedir(), 'checkout'), git = (cwd, ...args) => execFileSync('git', args, { cwd });
test('meddles', () => {
  ${lines}
});
` });

const replaced = `git(checkout, 'add', 'scripts');
  const tree = String(git(checkout, 'write-tree')).trim(), other = String(git(checkout, 'commit-tree', tree, '-m', 'other')).trim();
  git(checkout, 'replace', 'HEAD', other);`;
for (const [how, file, hidden] of [
  ['--skip-worktree', 'scripts/spark-run/inside.mjs', "git(checkout, 'update-index', '--skip-worktree', 'scripts/spark-run/inside.mjs');"],
  ['--assume-unchanged', 'scripts/throttle.mjs', "git(checkout, 'update-index', '--assume-unchanged', 'scripts/throttle.mjs');"],
  ['git replace', 'scripts/spark-run/inside.mjs', replaced],
]) {
  test(`a run whose step edits ${file} and hides it by ${how} runs no further step and reads INVALID`, linux, async (t) => {
    const box = repository(t, meddles(`appendFileSync(join(checkout, '${file}'), '\\n');\n  ${hidden}`));
    const child = await runThrough(box, 'hides', [builds, testStep('meddles'), testStep('later')]);
    assert.deepEqual(notes(box, 'later'), [], `a step ran by a runner that is not its commit's${shown(box, child)}`);
    assert.match(result(box, 'hides'), /^INVALID,/);
  });
}

test('the runner\'s own git runs no command that a step configured', linux, async (t) => {
  const box = repository(t, meddles(`const command = join(homedir(), 'command');
  writeFileSync(command, '#!/bin/sh\\ntouch "$HOME/ran-by-git"\\n', { mode: 0o755 });
  for (const cwd of [root, checkout]) git(cwd, 'config', 'core.fsmonitor', command);`));
  const steps = [builds, testStep('meddles'), testStep('later')], child = await runThrough(box, 'configures', steps);
  assert.deepEqual(states(box, 'configures', steps), { builds: 'PASS', meddles: 'PASS', later: 'PASS' }, shown(box, child));
  assert.equal(existsSync(join(box.home, 'ran-by-git')), false, 'a command ran outside every step');
});

test('a run in a unit of its name that has no memory cap says so', linux, (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'deep-spark-run-')), run = Object.assign(new Run({ folder, plan: {} }), { cgroup: folder });
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const says = ['max\n', '25769803776\n'].map((cap) => (writeFileSync(join(folder, 'memory.max'), cap), run.caveats()));
  assert.deepEqual(says, ['its unit has no memory cap', '']);
});

test('a run whose checkout moves to another commit after its START runs no further step and reads INVALID', linux, async (t) => {
  const box = repository(t, meddles("git(checkout, 'commit', '-q', '--allow-empty', '-m', 'the checkout moves on');"));
  const child = await runThrough(box, 'changes', [builds, testStep('meddles'), testStep('later')]);
  assert.equal(notes(box, 'built').length, 1, `its first step never ran${shown(box, child)}`);
  assert.deepEqual(notes(box, 'later'), [], `a step ran by another runner than the one that was read${shown(box, child)}`);
  assert.match(result(box, 'changes'), /^INVALID,/);
});

const WORDS = 'one is not two';
const red = `import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('adds', () => assert.equal(1, 2, '${WORDS}'));\n`;
test('a skipped suite, a file that dies while it loads and a glob that finds nothing each keep a step from PASS and RED', linux, async (t) => {
  const box = repository(t, {
    'tests/adds.test.mjs': red,
    'tests/dies.test.mjs': "import { readFileSync } from 'node:fs';\nreadFileSync('not-there.txt');\n",
    'tests/skips.test.mjs': "import { describe, test } from 'node:test';\ntest('passes', () => {});\ndescribe('elsewhere', { skip: true }, () => test('never runs', () => {}));\n",
  });
  const beside = (file) => ({ fails: WORDS, run: ['node', '--test', 'tests/adds.test.mjs', file] });
  const steps = [builds, testStep('skips'), testStep('adds', { fails: WORDS }), testStep('dying', beside('tests/dies.test.mjs')), testStep('globs', beside('tests/absent-*.test.mjs'))];
  const child = await runThrough(box, 'counts', steps);
  assert.deepEqual(states(box, 'counts', steps), { builds: 'PASS', skips: 'INCONCLUSIVE', adds: 'RED', dying: 'INCONCLUSIVE', globs: 'BLOCKED' }, shown(box, child));
});

test('a step that fails and writes in its tree reads INVALID, and still says what failed', linux, async (t) => {
  const box = repository(t, { 'tests/spoils.test.mjs': `${red}import { writeFileSync } from 'node:fs';\nimport { root } from '../tools/note.mjs';\nwriteFileSync(root + 'shared.txt', 'spoilt');\n` });
  const steps = [builds, testStep('spoils')], child = await runThrough(box, 'spoils', steps);
  assert.deepEqual(states(box, 'spoils', steps), { builds: 'PASS', spoils: 'INVALID' }, shown(box, child));
  assert.match(result(box, 'spoils'), /1 failed.*: adds/);
});

test('two waits for one run start it once', linux, async (t) => {
  const box = repository(t, {});
  plan(box, 'twice', [builds]);
  queue(box, ask('twice', 60));
  const both = [wait(box, 'twice'), wait(box, 'twice')];
  assert.ok(await until(box, () => both.every((child) => child.output().includes('WAITING')), 60_000), `they never began to wait${shown(box)}`);
  queue(box, go('twice', 1));
  await until(box, () => both.every(over), 240_000);
  assert.deepEqual([words(box, 'twice').filter((word) => word !== 'END'), notes(box, 'built').length], [['START', 'RESULT'], 1], shown(box));
});

test('a trial merge that conflicts names every file', linux, async (t) => {
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => `${name}.txt`), all = (text) => Object.fromEntries(files.map((file) => [file, `${text}\n`]));
  const box = repository(t, {}, { onMain: all('main'), onHead: all('head') });
  await runThrough(box, 'conflicts', [{ ...builds, at: 'trial' }]);
  assert.deepEqual(files.filter((file) => !result(box, 'conflicts').includes(` ${file}`)), []);
});

test('arm refuses a run of the proof whose folder lacks the issue the proof reads', linux, async (t) => {
  const box = repository(t, {}), folder = plan(box, 'issueless', []), file = join(folder, 'plan');
  const lane = { name: 'lanes', kind: 'lane', bound: 600, needs: ['builds'], noHelpers: 'it is never run', run: ['node', 'scripts/proof.mjs', 'before'] };
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), landing: true, steps: [builds, lane] }));
  queue(box, ask('issueless', 60));
  const child = start(box, ['scripts/spark-run.mjs', 'arm', folder, box.queue]);
  await until(box, () => over(child), 60_000);
  assert.match(child.output(), /^REFUSED issues\/6405\.md is missing/, 'a unit would wait for a GO that can only end BLOCKED');
});

test('the logs a run leaves hold no home folder', linux, async (t) => {
  const box = repository(t, {});
  await runThrough(box, 'logs', [{ name: 'breaks', kind: 'build', run: ['npm', 'run', 'broken'], bound: 240 }]);
  const out = join(box.runs, 'logs/out'), logs = readdirSync(out).filter((file) => file.endsWith('.log')).map((file) => [file, readFileSync(join(out, file), 'utf8')]);
  assert.match(Object.fromEntries(logs)['breaks.log'], /no compiler at ~\/bin\/compiler/, 'a log holds the home folder as it is');
  assert.deepEqual(logs.filter(([, text]) => text.includes(box.home)).map(([file]) => file), []);
});

test('a log that cannot be rewritten is named in END, and the others are rewritten', linux, async (t) => {
  const box = repository(t, { 'tests/plants.test.mjs': `import { mkdirSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { root } from '../tools/note.mjs';
test('leaves a folder and a link among the logs', () => {
  mkdirSync(join(root, '../../out/a-folder.log'));
  symlinkSync(join(homedir(), 'own.txt'), join(root, '../../out/a-link.log'));
  console.log('home is ' + homedir());
});
` });
  const own = join(box.home, 'own.txt');
  writeFileSync(own, box.home);
  const child = await runThrough(box, 'plants', [builds, testStep('plants')]);
  const end = ownLines(box, 'plants').at(-1);
  assert.equal(end.text.match(/^exit (\d+)/)?.[1], String(child.exitCode), `it ended with another exit than END says${shown(box, child)}`);
  for (const kept of [/not rewritten.*\ba-folder\.log/, /not rewritten.*\ba-link\.log/]) assert.match(end.text, kept);
  assert.equal(readFileSync(own, 'utf8'), box.home, 'a file outside the run was rewritten');
  assert.match(readFileSync(join(box.runs, 'plants/out/plants.log'), 'utf8'), /home is ~/);
});

test('a process that left the unit is found by its TMPDIR, the run\'s or one beneath it', linux, async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'deep-spark-run-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, 'cgroup.procs'), '');
  const run = Object.assign(new Run({ folder, plan: {} }), { cgroup: folder, env: { TMPDIR: folder } });
  const left = ['', 'beneath'].map((name) => spawn('sleep', ['60'], { env: { ...process.env, TMPDIR: join(folder, name) }, stdio: 'ignore' }));
  t.after(() => left.forEach((child) => child.kill()));
  await Promise.all(left.map((child) => once(child, 'spawn')));
  assert.deepEqual(run.running().sort(), left.map(({ pid }) => pid).sort(), 'a process outside the unit was not found');
});

test('wait writes END when it can no longer read the queue file', linux, (t) => closes(t, 'unread', (box) => rmSync(box.queue), /wait for its GO failed/));

const crate = {
  'Cargo.toml': '[package]\nname = "small"\nversion = "0.1.0"\nedition = "2021"\n',
  'Cargo.lock': '# This file is automatically @generated by Cargo.\n# It is not intended for manual editing.\nversion = 4\n\n[[package]]\nname = "small"\nversion = "0.1.0"\n',
  'src/lib.rs': 'pub fn one() -> u8 {\n    1\n}\n',
};
const program = { 'bin/Cargo.toml': crate['Cargo.toml'], 'bin/Cargo.lock': crate['Cargo.lock'], 'bin/src/main.rs': 'fn main() {}\n' };
const toolchain = () => dirname(execFileSync('rustup', ['which', 'cargo'], { encoding: 'utf8' }).trim());
const quietly = (bin, env, ...args) => `import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { root } from '../tools/note.mjs';
test('runs cargo and keeps what it prints', () => {
  const apart = mkdtempSync(join(tmpdir(), 'apart-'));
  execFileSync('${bin}/cargo', [...${JSON.stringify(args)}, '--locked', '--offline'], { cwd: root, env: { ...process.env, PATH: '${bin}:' + process.env.PATH, ${env} }, stdio: 'pipe' });
});
`;

function cargoOf(box, sccache) {
  const bin = join(box.home, '.cargo/bin');
  mkdirSync(bin, { recursive: true });
  for (const name of ['cargo', 'rustc']) symlinkSync(join(toolchain(), name), join(bin, name));
  sccache(join(bin, 'sccache'));
}
const compile = { name: 'compiles', kind: 'build', bound: 240, run: ['cargo', 'build', '--locked'] };
const realSccache = join(homedir(), '.cargo/bin/sccache');
const answers = (socket) => new Promise((done) => {
  const asked = connect(socket, () => {
    asked.destroy();
    done(true);
  }).on('error', () => done(false));
});
const stopServer = (box, run) => spawnSync(realSccache, ['--stop-server'], { env: { ...box.env, SCCACHE_SERVER_UDS: join(box.runs, run, 'out/_sccache.sock') } });

test('a stop while the first cargo build has not started the run\'s sccache reads INCONCLUSIVE', linux, async (t) => {
  const box = repository(t, crate);
  cargoOf(box, (file) => writeFileSync(file, `#!/bin/sh\necho '{"what":"asked"}' >> '${box.notes}'\nexec sleep 300\n`, { mode: 0o755 }));
  plan(box, 'early', [compile]);
  queue(box, ask('early', 60), go('early', 30));
  const child = wait(box, 'early');
  assert.ok(await until(box, () => notes(box, 'asked').length, 120_000), `cargo never asked its compiler${shown(box, child)}`);
  child.kill('SIGTERM');
  await until(box, () => over(child), 120_000);
  assert.deepEqual([states(box, 'early', [compile]), child.exitCode], [{ compiles: 'INCONCLUSIVE' }, 143], shown(box, child));
});

test('a stop that takes the run\'s sccache with it leaves the stopped test INCONCLUSIVE', linux, async (t) => {
  const box = repository(t, { ...crate, 'tests/hangs.test.mjs': "import test from 'node:test';\nimport { note } from '../tools/note.mjs';\ntest('hangs', () => { note('hangs'); return new Promise(() => setInterval(() => {}, 1_000)); });\n" });
  cargoOf(box, (file) => symlinkSync(realSccache, file));
  const steps = [compile, testStep('hangs', { needs: ['compiles'] })];
  plan(box, 'taken', steps);
  queue(box, ask('taken', 60), go('taken', 30));
  const child = wait(box, 'taken');
  assert.ok(await until(box, () => notes(box, 'hangs').length, 240_000), `its test never ran${shown(box, child)}`);
  stopServer(box, 'taken');
  child.kill('SIGTERM');
  await until(box, () => over(child), 120_000);
  assert.deepEqual(states(box, 'taken', steps), { compiles: 'PASS', hangs: 'INCONCLUSIVE' }, shown(box, child));
});

test('a test that compiles in its tree reads INVALID though it prints none of it, and PASS once there is nothing left to compile', linux, async (t) => {
  const box = repository(t, { ...crate, 'tests/quiet.test.mjs': quietly(toolchain(), "RUSTC_WRAPPER: ''", 'build') });
  const steps = [builds, testStep('quiet'), testStep('again', { run: ['node', '--test', 'tests/quiet.test.mjs'] })];
  const child = await runThrough(box, 'compiles', steps);
  assert.deepEqual(states(box, 'compiles', steps), { builds: 'PASS', quiet: 'INVALID', again: 'PASS' }, `a build hidden in a test step was not told from none${shown(box, child)}`);
  assert.match(result(box, 'compiles'), /compiled 1 crates? outside a build step: small/);
});

test('a test that compiles a library or a program in a target folder of its own reads INVALID, and one that only asks cargo PASS', linux, async (t) => {
  const files = Object.entries({ library: ['build'], program: ['build', '--manifest-path', 'bin/Cargo.toml'], asks: ['tree', '--manifest-path', 'bin/Cargo.toml'] });
  const box = repository(t, { ...crate, ...program, ...Object.fromEntries(files.map(([name, args]) => [`tests/${name}.test.mjs`, quietly(toolchain(), 'CARGO_TARGET_DIR: apart', ...args)])) });
  const steps = [builds, ...files.map(([name]) => testStep(name))];
  cargoOf(box, (file) => symlinkSync(realSccache, file));
  const child = await runThrough(box, 'apart', steps);
  const left = await answers(join(box.runs, 'apart/out/_sccache.sock'));
  stopServer(box, 'apart');
  assert.deepEqual(states(box, 'apart', steps), { builds: 'PASS', library: 'INVALID', program: 'INVALID', asks: 'PASS' }, `a build outside the tree was not told from none${shown(box, child)}`);
  assert.equal(left, false, 'the run\'s own sccache still ran after its END');
});
