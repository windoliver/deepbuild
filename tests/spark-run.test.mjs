import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { listedWrongPrograms, proofBound, readPlan } from '../scripts/spark-run/plan.mjs';
import { Run, ordersOf, redact } from '../scripts/spark-run/run.mjs';
import { judge, worst } from '../scripts/spark-run/verdict.mjs';
import { ask, builds, go, notes, ownLines, over, plan, queue, repository, result, runThrough, shown, start, states, testStep, until, wait, words } from './acceptance/6405/helpers.mjs';

const steps = {
  cargo: { kind: 'test', bound: 600, run: ['cargo', 'test', '--frozen'] },
  build: { kind: 'build', bound: 600, run: ['cargo', 'build', '--frozen'] },
  script: { kind: 'lane', bound: 600, run: ['node', 'scripts/size-ratchet.mjs'] },
  present: { kind: 'build', bound: 600, run: ['npm', 'run', 'build', '--workspaces', '--if-present'] },
};
const cargoLine = (state, counts) => `test result: ${state}. ${counts}; 0 measured; 0 filtered out; finished in 0.1s\n`;
const passed = cargoLine('ok', '3 passed; 0 failed; 0 ignored'), none = cargoLine('ok', '0 passed; 0 failed; 0 ignored');
const target = (path, text) => `     Running ${path} (target/debug/deps/x-0a1b2c3d)\n\n${text}`;
const expected = [
  ['a passed cargo test', 'cargo', 0, passed, 'PASS'],
  ['a cargo filter that matches nothing', 'cargo', 0, cargoLine('ok', '0 passed; 0 failed; 0 ignored'), 'INCONCLUSIVE'],
  ['a cargo test file with no test on this machine, beside passed ones,', 'cargo', 0, target('tests/mac.rs', none) + target('tests/fine.rs', passed), 'INCONCLUSIVE'],
  ['a cargo test file whose tests a filter leaves out, beside passed ones,', 'cargo', 0, target('tests/other.rs', none.replace('0 filtered', '4 filtered')) + target('tests/fine.rs', passed), 'PASS'],
  ['a library with no test of its own, beside passed ones,', 'cargo', 0, target('unittests src/lib.rs', none) + target('tests/fine.rs', passed), 'PASS'],
  ['a compile under a test grant', 'cargo', 0, `   Compiling deep-show v0.1.0\n${passed}`, 'INVALID'],
  ['passed tests beside a nonzero exit', 'cargo', 1, passed, 'INCONCLUSIVE'],
  ['a compile error', 'build', 101, 'error: could not compile `x`\n', 'FAIL'],
  ['a crate that was never fetched', 'build', 101, 'error: failed to get `x`\n --offline was specified\n', 'BLOCKED'],
  ['a registry that npm cannot find', 'build', 1, 'npm error code ENOTFOUND\nnpm error network request failed\n', 'BLOCKED'],
  ['a registry that refuses npm', 'build', 1, 'npm error code ECONNREFUSED\n', 'BLOCKED'],
  ['an npm script that no package has', 'present', 0, '', 'INCONCLUSIVE'],
  ['an npm script that a package has', 'present', 0, '\n> small@1.0.0 build\n> node tools/build.mjs\n\n', 'PASS'],
  ['a check\'s findings', 'script', 1, 'FAIL size: x.rs: 1503 lines\n', 'FAIL'],
  ['a script that throws', 'script', 1, 'Error: no list\n    at file:///x.mjs:3:7\n', 'BLOCKED'],
  ['a nonzero exit that says nothing', 'script', 1, 'something\n', 'INCONCLUSIVE'],
  ['a time limit inside the command', 'cargo', 124, passed, 'INCONCLUSIVE'],
  ['a command that is not there', 'script', 127, '', 'BLOCKED'],
];
for (const [what, step, code, text, state] of expected) {
  test(`${what} reads ${state}`, () => assert.equal(judge(steps[step], { began: 1, code, outer: code }, text)[0], state));
}

const block = (name, ...lines) => `---- ${name} stdout ----\n${lines.join('\n')}\n\n`;
const panics = (message, thread = 'adds') => `\nthread '${thread}' (12) panicked at tests/adds.rs:3:5:\n${message}`;
const noted = '\nnote: run with `RUST_BACKTRACE=1` environment variable to display a backtrace', returns = (message) => `Error: "${message}"`;
const failing = (blocks, names) => `\nfailures:\n\n${blocks.join('')}\nfailures:\n${names.map((name) => `    ${name}\n`).join('')}\n${cargoLine('FAILED', `0 passed; ${names.length} failed; 0 ignored`)}`;
const asked = 'one is not two', others = 'assertion `left == right` failed: others\n  left: 1\n right: 2', cannot = 'BLOCKED: no GPU here';
for (const [what, state, fails, name, ...lines] of [
  ['with the words the plan names', 'RED', asked, 'adds', panics(asked)],
  ['of a doc test, with the words the plan names,', 'RED', asked, 'src/lib.rs - adds (line 3)', 'stderr:', panics(asked, 'main')],
  ['of a doc test, with other words, before a thread of its own panicked with those,', 'FAIL', asked, 'src/lib.rs - adds (line 3)', 'stderr:', panics(others, 'main'), panics(asked, 'reader')],
  ['with other words, after it caught a panic with those,', 'FAIL', asked, 'adds', panics(asked), panics(others)],
  ['by what it returns, after it caught a panic with those,', 'FAIL', asked, 'adds', panics(asked), returns('others')],
  ['by what it returns, after it caught the first panic of its binary, with those,', 'FAIL', asked, 'adds', panics(asked) + noted, returns('others')],
  ['by what it returns, after it caught a panic with those and a thread of its own panicked,', 'FAIL', asked, 'adds', panics(asked), panics('worker', 'reader'), returns('others')],
  ['with the words the plan names, over a line that begins as a returned error does,', 'RED', asked, 'adds', panics(`${asked}\n${returns('others')}`) + noted],
  ['by what it returns, after it caught two panics and printed the words,', 'FAIL', asked, 'adds', panics('one'), panics('two'), asked, returns('others')],
  ['since it did not panic, after it caught a panic with those words,', 'FAIL', asked, 'adds', panics(asked), 'note: test did not panic as expected at tests/adds.rs:2:4'],
  ['since it did not panic, after it caught a panic with those words and printed without a line end,', 'FAIL', asked, 'adds', panics(asked), 'printed note: test did not panic as expected at tests/adds.rs:2:4'],
  ['with the words the plan names, after it printed how another test ended,', 'RED', asked, 'adds', 'note: test did not panic as expected at tests/adds.rs:2:4', panics(asked)],
  ['with the panic of a thread of its own, raised again,', 'RED', asked, 'adds', panics(asked, 'reader')],
  ['with other words, beside a thread of its own that panicked with those,', 'FAIL', asked, 'adds', panics(asked, '<unnamed>'), panics(others)],
  ['with other words, before a thread of its own panicked with those,', 'FAIL', asked, 'adds', panics(others), panics(asked, 'reader')],
  ['at an assertion, after it caught a panic that names a state,', 'FAIL', undefined, 'adds', panics(cannot), panics(others)],
  ['at an assertion, beside a thread of its own that names a state,', 'FAIL', undefined, 'adds', panics(cannot, 'reader'), panics(others)],
  ['that names its state, after it caught an assertion,', 'BLOCKED', undefined, 'adds', panics(others), panics(cannot)],
]) {
  test(`a cargo test that fails ${what} reads ${state}`, () => assert.equal(judge({ ...steps.cargo, fails }, { began: 1, code: 101, outer: 101 }, failing([block(name, ...lines)], [name]))[0], state));
}

test('an expected failure beside another failed test names both', () => {
  const [state, says] = judge({ ...steps.cargo, fails: asked }, { began: 1, code: 101, outer: 101 }, failing([block('adds', panics(asked)), block('takes', panics(others, 'takes'))], ['adds', 'takes']));
  assert.equal(state, 'RED');
  assert.match(says, /adds \| takes/);
});

test('a line cut short for the RESULT holds no part of the home folder', () => {
  const home = homedir(), began = home.slice(0, home.lastIndexOf('/') + 2);
  for (let before = 100; before < 180; before++) {
    const [, says] = judge(steps.script, { began: 1, code: 1, outer: 1 }, `FAIL ${'word '.repeat(before).slice(0, before)} ${home}/checkout/plan: words\n`);
    assert.ok(!redact(says).includes(began), `cut after ${before} characters it says ${redact(says)}`);
  }
});

test('a stop, a bound, a kill for memory and a missed grant read INCONCLUSIVE over passed tests', () => {
  for (const record of [{ stopped: 'SIGTERM' }, { timedOut: true }, { outOfMemory: 1 }]) assert.equal(judge(steps.cargo, { began: 1, code: 0, ...record }, passed)[0], 'INCONCLUSIVE');
  assert.equal(judge(steps.cargo, { outer: 3 }, 'INCONCLUSIVE no grant: waited 30 min\n')[0], 'INCONCLUSIVE');
});

test('an exit recorded inside a step that is not the exit it ended with reads INCONCLUSIVE', () => {
  assert.equal(judge(steps.cargo, { began: 1, code: 0, outer: 1 }, passed)[0], 'INCONCLUSIVE');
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
  ['a watch that merges and files issues', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/main-watch.mjs', 'tick')],
  ['a script that reopens an issue', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/taste.mjs', 'reopen')],
  ['an expected failure whose output no test holds', cargoPair(['--lib'], ['--lib', '--', '--nocapture']), cargoPair(['--lib'], ['--lib', '--', '--nocapture']).map((step) => (step.kind === 'test' ? { ...step, fails: 'one is not two' } : step))],
  ['a cargo test told to be quiet', cargoPair(['--lib'], ['--lib']), cargoPair(['--lib', '-q'], ['--lib', '-q'])],
  ['a whole suite run by npm', compiles('npm', 'run', 'build'), compiles('npm', 'run', 'preflight')],
  ['eight jobs behind another option', compiles('cargo', 'build', '--locked', '-j4'), compiles('cargo', 'build', '--locked', '-vj8')],
  ['a shell behind a script that runs what it is given', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/bays.mjs', 'change', '--', 'sh', '-c', 'echo hi')],
  ['a shell behind the supervisor of a proof\'s builds', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/proof-bin-build.mjs', '--worker', 'sh', '-c', 'echo hi')],
  ['a shell behind the runner\'s own launcher', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/spark-run/inside.mjs', 'target/mark', '60', 'sh', '-c', 'echo hi')],
  ['a run inside the run', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/spark-run.mjs', 'wait', 'folder', 'queue')],
  ['a shell in the place of a pack\'s compiler', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/geo-pack.mjs', 'sh')],
  ['a shell in the place of another pack\'s compiler', reads('lane', 'scripts/size-ratchet.mjs', 'push'), reads('lane', 'scripts/roads-pack.mjs', 'sh')],
  ['a shell as the value of a script\'s flag', reads('lane', 'scripts/size-ratchet.mjs', '--env'), reads('lane', 'scripts/lane-cases.mjs', 'run', '--runner=bash')],
  ['a shell script handed to a script', reads('lane', 'scripts/size-ratchet.mjs', 'scripts/sh.mjs'), reads('lane', 'scripts/team-match.mjs', 'scripts/any.sh')],
  ['a shell in the place of rustc', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/rustc-pinned-metadata.mjs', 'sh', '-c', 'echo hi')],
  ['a shell in the place of the compiler a proof refuses', reads('lane', 'scripts/size-ratchet.mjs'), reads('lane', 'scripts/proof-refuse-compile.mjs', 'sh', '-c', 'echo hi', '___')],
  ['every processor as jobs', compiles('cargo', 'build', '--locked', '-j', '4'), compiles('cargo', 'build', '--locked', '-jdefault')],
  ['a cargo test built with another feature', cargoPair(['-F', 'a'], ['-F', 'a']), cargoPair(['-F', 'a'], ['-F', 'b'])],
  ['a cargo test built for another target', cargoPair(['--target', 'a'], ['--target', 'a']), cargoPair(['--target', 'a'], ['--target', 'b'])],
]) {
  test(`a plan with ${what} is refused`, () => {
    assert.deepEqual(readPlan(planOf(...taken)).errors, []);
    assert.notDeepEqual(readPlan(planOf(...refused)).errors ?? [], [], `${JSON.stringify(refused)} was taken`);
  });
}

test('a proof is held to the wrong programs that its issue\'s suites list, each name once a suite', (t) => {
  const tree = mkdtempSync(join(tmpdir(), 'deep-spark-run-'));
  t.after(() => rmSync(tree, { recursive: true, force: true }));
  for (const [suite, twins] of Object.entries({ 47: { one: ['a', 'b'], two: ['b', 'c'] }, '47-more': { one: ['a'] }, 470: { one: ['d'] }, '47-names-alone': ['e', 'f'], '47-no-list': { one: 'e' }, '47-no-name': { one: ['e', '../f'] } })) {
    mkdirSync(join(tree, 'tests/acceptance', suite, 'twins/listed-nowhere'), { recursive: true });
    writeFileSync(join(tree, 'tests/acceptance', suite, 'twins.json'), JSON.stringify(twins));
  }
  const [proof, guard] = ['before', 'guard'].map((lane) => ({ issue: 47, steps: reads('lane', 'scripts/proof.mjs', lane) }));
  assert.deepEqual([listedWrongPrograms(proof, tree), listedWrongPrograms(guard, tree)], [4, 0]);
});

test('a proof\'s longest bound grows by a minute for each wrong program past 20, from the hour to two, until its end date', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-31T23:59:59Z') });
  assert.deepEqual([0, 20, 24, 26, 39, 85, 200].map(proofBound), [3600, 3600, 3600, 3660, 4440, 7200, 7200]);
  t.mock.timers.setTime(Date.parse('2027-02-01T00:00:00Z'));
  assert.deepEqual([20, 39, 200].map(proofBound), [3600, 3600, 3600]);
});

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

test('a wait on a run that goes on writes no line, though the plan and a script were edited since', linux, async (t) => {
  const box = repository(t, {}), folder = plan(box, 'goeson', [builds]);
  mkdirSync(join(folder, 'out'));
  writeFileSync(join(folder, 'plan'), '{}');
  appendFileSync(join(box.checkout, 'scripts/spark-run/inside.mjs'), '\n');
  const child = wait(box, 'goeson');
  await until(box, () => over(child), 60_000);
  assert.deepEqual([readFileSync(box.queue, 'utf8'), child.exitCode], ['', 1], shown(box, child));
  assert.match(child.output(), /^REFUSED the run folder holds out already; the queue gets no line/m);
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
async function reading(box, run, expected, before) {
  const steps = [...before, ...Object.entries(expected).map(([name, [, more]]) => testStep(name, more))], child = await runThrough(box, run, steps);
  const read = states(box, run, steps), wrong = Object.entries(expected).filter(([name, [state]]) => read[name] !== state).map(([name, [state]]) => `${name} reads ${read[name]}, not ${state}`);
  assert.deepEqual(wrong, [], shown(box, child));
}

test('node steps read by what each test did, not by the words their output holds', linux, async (t) => {
  const box = repository(t, {
    'tests/adds.test.mjs': red,
    'tests/script.test.mjs': red.replace("'adds'", "'the lane runs scripts/adds.mjs'"),
    'tests/title.test.mjs': `import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('first', () => assert.equal(1, 2, 'other words'));\ntest('${WORDS}', () => { throw new TypeError('${WORDS}'); });\n`,
    'tests/quotes.test.mjs': `import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('first', () => console.log('AssertionError [ERR_ASSERTION]: ${WORDS}'));\ntest('second', () => assert.equal(1, 2, 'other words'));\n`,
    'tests/dies.test.mjs': "import { readFileSync } from 'node:fs';\nreadFileSync('not-there.txt');\n",
    'tests/skips.test.mjs': "import { describe, test } from 'node:test';\ntest('passes', () => {});\ndescribe('elsewhere', { skip: true }, () => test('never runs', () => {}));\n",
    'tests/none.test.mjs': '',
    'tests/passes.test.mjs': "import { describe, test } from 'node:test';\ndescribe('a suite', () => test('passes', (t) => t.test('within', () => {})));\n",
    'tests/throws.test.mjs': "import test from 'node:test';\ntest('throws', () => { throw Error('no assertion'); });\n",
    'tests/named.test.mjs': red.replace("'adds'", "'throws ETIMEDOUT'"),
    'tests/nests.test.mjs': "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('nests', () => assert.deepEqual({ a: { f() {} } }, {}));\n",
    'tests/full.test.mjs': "import test from 'node:test';\ntest('writes', () => { throw Error('ENOSPC: no space left on device, write'); });\n",
    'tests/halts.test.mjs': "import test from 'node:test';\ntest('passes', () => {});\ntest('halts', () => new Promise(() => setTimeout(() => process.exit(0), 50)));\ntest('never runs', () => { throw Error('it ran'); });\n",
    'tests/cannot.test.mjs': "import test from 'node:test';\ntest('draws', () => { throw Error('BLOCKED: no screen here'); });\n",
    'tests/unsure.test.mjs': "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('times', () => assert.equal(1, 2, 'INCONCLUSIVE: load 40'));\n",
    'tests/killed.test.mjs': `${red}test('dies', () => new Promise(() => setTimeout(() => process.kill(process.pid, 'SIGKILL'), 50)));\n`,
    'tests/strays.test.mjs': `${red}test('strays', () => { setTimeout(() => { throw Error('late'); }, 0); });\ntest('waits', () => new Promise((done) => setTimeout(done, 50)));\n`,
  });
  const run = (...files) => ({ run: ['node', '--test', ...files.map((file) => `tests/${file}.test.mjs`)] }), fails = (...files) => ({ ...run(...files), fails: WORDS });
  await reading(box, 'nodes', {
    'n-passes': ['PASS', run('passes')], 'n-spec': ['PASS', { run: ['node', '--test', '--test-reporter=spec', 'tests/passes.test.mjs'] }], 'n-skips': ['INCONCLUSIVE', run('skips')], 'n-none': ['INCONCLUSIVE', run('passes', 'none')],
    'n-fails': ['FAIL', run('adds')], 'n-throws': ['INCONCLUSIVE', run('throws')], 'n-adds': ['RED', fails('adds')], 'n-script': ['RED', fails('script')], 'n-title': ['FAIL', fails('title')], 'n-quotes': ['FAIL', fails('quotes')],
    'n-named': ['RED', fails('named')], 'n-nests': ['FAIL', run('nests')], 'n-full': ['INCONCLUSIVE', run('adds', 'full')], 'n-halts': ['INCONCLUSIVE', run('halts')], 'n-killed': ['INCONCLUSIVE', fails('killed')], 'n-strays': ['INCONCLUSIVE', fails('strays')],
    'n-cannot': ['BLOCKED', run('cannot')], 'n-unsure': ['INCONCLUSIVE', run('unsure')], 'n-both': ['FAIL', run('adds', 'cannot')], 'n-red-beside': ['INCONCLUSIVE', fails('adds', 'cannot')],
    'n-dies': ['INCONCLUSIVE', fails('adds', 'dies')], 'n-globs': ['BLOCKED', fails('adds', 'absent-*')],
  }, [builds]);
});

test('vitest steps read by what each test did, not by the words their output holds', linux, async (t) => {
  const one = (...lines) => `import { describe, expect, test } from 'vitest';\n${lines.join('\n')}\n`, adds = `test('adds', () => { expect(1, '${WORDS}').toBe(2); });`;
  const box = repository(t, {
    'tools/build.mjs': `import { mkdirSync, readdirSync, symlinkSync } from 'node:fs';\nimport { join } from 'node:path';\nimport { root } from './note.mjs';\nconst from = ${JSON.stringify(join(import.meta.dirname, '../node_modules'))}, to = join(root, 'node_modules');\nmkdirSync(to);\nfor (const name of readdirSync(from)) if (!name.startsWith('.vite')) symlinkSync(join(from, name), join(to, name));\n`,
    'vitest.config.mjs': "export default { cacheDir: 'target/vite', test: { include: ['v/**/*.test.ts'] } };\n",
    'v/vitest.config.mjs': "export default { cacheDir: '../target/vite' };\n",
    'v/passes/x.test.ts': one("test('reads v/empty/ files', () => { expect(1).toBe(1); });"),
    'v/skips/x.test.ts': one("test('passes', () => {});", "describe.skip('elsewhere', () => { test('never runs', () => {}); });"),
    'v/later/x.test.ts': one("test('passes', () => {});", "describe.todo('the rest');"),
    'v/hollow/x.test.ts': one("test('passes', () => {});", "describe.skip('elsewhere', () => {});"),
    'v/adds/x.test.ts': one(adds),
    'v/title/x.test.ts': one("test('first', () => { expect(1, 'other words').toBe(2); });", `test('${WORDS}', () => { throw new TypeError('${WORDS}'); });`),
    'v/dies/x.test.ts': one("test('passes', () => {});", "throw new TypeError('it dies as it loads');"),
    'v/late/x.test.ts': one("test('passes', async () => { setTimeout(() => { throw Error('late'); }, 0); await new Promise((done) => setTimeout(done, 50)); });"),
    'v/named/x.test.ts': one(adds.replace("'adds'", "'throws ETIMEDOUT'")),
    'v/rejects/x.test.ts': one("test('rejects', async () => { await expect(Promise.resolve(1)).rejects.toThrow(); });"),
    'v/resolves/x.test.ts': one(`test('resolves', async () => { await expect(Promise.resolve(1), '${WORDS}').resolves.toBe(2); });`),
    'v/polls/x.test.ts': one(`test('polls', async () => { await expect.poll(() => 1, { timeout: 100, message: '${WORDS}' }).toBe(2); });`),
    'v/wraps/x.test.ts': one("test('wraps', () => {", `  try { expect(1, '${WORDS}').toBe(2); } catch (cause) { throw new Error('Property failed after 1 tests', { cause }); }`, '});'),
    'v/softly/x.test.ts': one(`test('softly', () => { expect.soft(1, 'other words').toBe(2); expect.soft(1, '${WORDS}').toBe(2); });`),
    'v/extends/x.test.ts': one(`expect.extend({ toHold: () => ({ pass: false, message: () => '${WORDS}' }) });`, "test('extends', () => { (expect(1) as any).toHold(); });"),
    'v/cannot/x.test.ts': one("test('draws', () => { throw new Error('BLOCKED: no screen here'); });"),
    'v/unsure/x.test.ts': one("test('times', () => { expect(1, 'INCONCLUSIVE: load 40').toBe(2); });"),
    'v/empty/notes.ts': 'export const none = true;\n',
  });
  const run = (...folders) => ({ run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', ...folders.map((folder) => `v/${folder}/`)] }), fails = (...folders) => ({ ...run(...folders), fails: WORDS });
  const rooted = (root) => ({ run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', `--root=${root}`, 'v/passes/'] });
  await reading(box, 'vitests', {
    'v-passes': ['PASS', run('passes')], 'v-rooted': ['PASS', rooted('v')], 'v-slash': ['PASS', rooted('v/')], 'v-skips': ['INCONCLUSIVE', run('skips')], 'v-later': ['INCONCLUSIVE', run('later')], 'v-hollow': ['INCONCLUSIVE', run('hollow')], 'v-empty': ['INCONCLUSIVE', run('passes', 'empty')], 'v-late': ['INCONCLUSIVE', run('late')],
    'v-rejects': ['RED', { ...run('rejects'), fails: 'instead of rejecting' }], ...Object.fromEntries(['named', 'resolves', 'polls', 'wraps', 'softly', 'extends'].map((folder) => [`v-${folder}`, ['RED', fails(folder)]])),
    'v-cannot': ['BLOCKED', run('cannot')], 'v-unsure': ['INCONCLUSIVE', run('unsure')], 'v-both': ['FAIL', run('adds', 'unsure')], 'v-red-beside': ['INCONCLUSIVE', fails('adds', 'cannot')],
    'v-fails': ['FAIL', run('adds')], 'v-adds': ['RED', fails('adds')], 'v-title': ['FAIL', fails('title')], 'v-dies': ['INCONCLUSIVE', fails('adds', 'dies')], 'v-beside': ['INCONCLUSIVE', fails('adds', 'late')],
  }, [builds]);
});

test('a step that fails and writes in its tree reads INVALID, and still says what failed', linux, async (t) => {
  const box = repository(t, { 'tests/spoils.test.mjs': `${red}import { writeFileSync } from 'node:fs';\nimport { root } from '../tools/note.mjs';\nwriteFileSync(root + 'shared.txt', 'spoilt');\n` });
  const steps = [builds, testStep('spoils')], child = await runThrough(box, 'spoils', steps);
  assert.deepEqual(states(box, 'spoils', steps), { builds: 'PASS', spoils: 'INVALID' }, shown(box, child));
  assert.match(result(box, 'spoils'), /1 failed.*: adds/);
});

test('a run whose step leaves a tree that cannot be kept runs no further step and exits 1', linux, async (t) => {
  const box = repository(t, { ...later, 'tests/locks.test.mjs': `import { execFileSync } from 'node:child_process';\nimport { writeFileSync } from 'node:fs';\nimport test from 'node:test';\nimport { root } from '../tools/note.mjs';\ntest('locks', () => {\n  writeFileSync(root + 'shared.txt', 'spoilt');\n  writeFileSync(execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8' }).trim() + '/index.lock', '');\n});\n` });
  const steps = [builds, testStep('locks'), testStep('later')], child = await runThrough(box, 'locked', steps);
  assert.deepEqual([states(box, 'locked', steps), notes(box, 'later').length, child.exitCode], [{ builds: 'PASS', locks: 'INVALID', later: 'INCONCLUSIVE' }, 0, 1], shown(box, child));
});

test('two waits for one run start it once', linux, async (t) => {
  const box = repository(t, {});
  plan(box, 'twice', [builds]);
  queue(box, ask('twice', 60));
  const both = [wait(box, 'twice'), wait(box, 'twice')];
  assert.ok(await until(box, () => both.every((child) => child.output().includes('WAITING')), 60_000), `they never began to wait${shown(box)}`);
  queue(box, go('twice', 1));
  await until(box, () => both.every(over), 240_000);
  assert.deepEqual([words(box, 'twice'), notes(box, 'built').length], [['START', 'RESULT', 'END'], 1], shown(box));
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

function cargoOf(t, box, sccache) {
  t.after(() => Object.assign(new Run({ folder: box.runs, plan: {} }), { cgroup: null, env: { TMPDIR: box.dir } }).running().forEach((pid) => process.kill(pid)));
  const bin = join(box.home, '.cargo/bin');
  mkdirSync(bin, { recursive: true });
  for (const name of ['cargo', 'rustc']) symlinkSync(join(toolchain(), name), join(bin, name));
  sccache(join(bin, 'sccache'));
  mkdirSync(join(box.home, '.config/sccache'), { recursive: true });
  writeFileSync(join(box.home, '.config/sccache/config'), '[cache.disk]\nsize = 5000000000\n');
}
const compile = { name: 'compiles', kind: 'build', bound: 240, run: ['cargo', 'build', '--locked'] };
const realSccache = join(homedir(), '.cargo/bin/sccache');
const answers = (socket) => new Promise((done) => {
  const asked = connect(socket, () => {
    asked.destroy();
    done(true);
  }).on('error', () => done(false));
});

test('cargo steps read by what each test did, not by the words their output holds', linux, async (t) => {
  const box = repository(t, {
    ...crate,
    'tests/fine.rs': '#[test]\nfn fine() {}\n',
    'tests/halts.rs': '#[test]\nfn halts() {\n    std::process::exit(0);\n}\n',
    'tests/adds.rs': `#[test]\nfn adds() {\n    assert_eq!(1, 2, "${WORDS}");\n}\n`,
    'tests/title.rs': `#[test]\nfn first() {\n    panic!("other words");\n}\n#[test]\nfn second() {\n    panic!("others again");\n}\n#[test]\nfn third() -> Result<(), String> {\n    Err("${WORDS}".into())\n}\n`,
    'tests/catches.rs': `#[test]\nfn catches() -> Result<(), String> {\n    let _ = std::panic::catch_unwind(|| panic!("${WORDS}"));\n    Err("other words".into())\n}\n`,
    'tests/leaves.rs': '#[test]\nfn passes() {}\n#[test]\n#[ignore]\nfn waits() {}\n',
    'tests/dies.rs': '#[test]\nfn dies() {\n    std::process::abort();\n}\n',
    'tests/mac.rs': '#![cfg(target_os = "macos")]\n#[test]\nfn draws() {}\n',
    'tests/cannot.rs': '#[test]\nfn draws() {\n    panic!("BLOCKED: no GPU here");\n}\n',
  });
  cargoOf(t, box, (file) => symlinkSync(realSccache, file));
  const all = ['--no-fail-fast', ...['adds', 'title', 'catches', 'leaves', 'dies', 'fine', 'halts', 'mac', 'cannot'].flatMap((name) => ['--test', name])];
  const cases = { 'c-adds': ['RED', WORDS, ['--test', 'adds']], 'c-fails': ['FAIL', undefined, ['--test', 'adds']], 'c-title': ['FAIL', WORDS, ['--test', 'title']], 'c-catches': ['FAIL', WORDS, ['--test', 'catches']], 'c-leaves': ['INCONCLUSIVE', undefined, ['--test', 'leaves']], 'c-dies': ['INCONCLUSIVE', WORDS, ['--no-fail-fast', '--test', 'adds', '--test', 'dies']], 'c-halts': ['INCONCLUSIVE', undefined, ['--test', 'fine', '--test', 'halts']], 'c-mac': ['INCONCLUSIVE', undefined, ['--test', 'fine', '--test', 'mac']], 'c-cannot': ['BLOCKED', undefined, ['--test', 'cannot']], 'c-beside': ['INCONCLUSIVE', WORDS, ['--no-fail-fast', '--test', 'adds', '--test', 'cannot']] };
  const built = Object.entries(cases).map(([name, [, , args]]) => ({ ...compile, name: `b${name}`, run: ['cargo', 'test', '--locked', '--no-run', ...args] }));
  const before = [{ ...compile, run: ['cargo', 'test', '--locked', '--no-run', ...all] }, ...built];
  await reading(box, 'cargos', Object.fromEntries(Object.entries(cases).map(([name, [state, fails, args]]) => [name, [state, { needs: [`b${name}`], fails, run: ['cargo', 'test', '--locked', ...args] }]]).concat([['c-shown', ['FAIL', { needs: ['bc-adds'], run: ['cargo', 'test', '--locked', '--test', 'adds', '--', '--nocapture'] }]], ['c-shown-beside', ['FAIL', { needs: ['bc-beside'], run: ['cargo', 'test', '--locked', '--no-fail-fast', '--test', 'adds', '--test', 'cannot', '--', '--nocapture'] }]]])), before);
});

test('a cargo test binary with no harness reads by the count it prints, and INCONCLUSIVE where it gives none or fails', linux, async (t) => {
  const mains = {
    counts: ['println!("\\nrunning 1 test");', 'println!("test writes ... ok");', 'println!("\\ntest result: ok. 1 passed; 0 failed");'],
    sums: ['println!("test a_card ... ok");', 'println!("test result: ok. 1 passed; 0 failed");'],
    ignores: ['println!("\\nrunning 2 tests");', 'println!("test drawn ... ok");', 'println!("test planted ... ignored, the plant runs only in a build with --features x");', 'println!("test result: ok. 1 passed; 0 failed; 1 ignored\\n");'],
    silent: ['println!("screens: skipped; the spike renders pixels on macOS only");'],
    broken: ['println!("\\nrunning 1 test");', `let _ = std::panic::catch_unwind(|| assert_eq!(1, 2, "${WORDS}"));`, 'println!("test writes ... FAILED");', 'println!("\\ntest result: FAILED. 0 passed; 1 failed");', 'std::process::exit(101);'],
  };
  const box = repository(t, {
    ...crate,
    'Cargo.toml': [crate['Cargo.toml'], ...Object.keys(mains).map((name) => `[[test]]\nname = "${name}"\nharness = false\n`)].join('\n'),
    'tests/fine.rs': '#[test]\nfn fine() {}\n',
    ...Object.fromEntries(Object.entries(mains).map(([name, lines]) => [`tests/${name}.rs`, `fn main() {\n    ${lines.join('\n    ')}\n}\n`])),
  });
  cargoOf(t, box, (file) => symlinkSync(realSccache, file));
  const cases = { 'h-counts': ['PASS', ['fine', 'counts']], 'h-sums': ['PASS', ['sums']], 'h-ignores': ['INCONCLUSIVE', ['fine', 'ignores']], 'h-silent': ['INCONCLUSIVE', ['fine', 'silent']], 'h-broken': ['FAIL', ['broken']], 'h-words': ['INCONCLUSIVE', ['broken'], WORDS] };
  const targets = (names) => names.flatMap((name) => ['--test', name]), built = Object.entries(cases).map(([name, [, names]]) => ({ ...compile, name: `b${name}`, run: ['cargo', 'test', '--locked', '--no-run', ...targets(names)] }));
  await reading(box, 'harnessless', Object.fromEntries(Object.entries(cases).map(([name, [state, names, fails]]) => [name, [state, { needs: [`b${name}`], fails, run: ['cargo', 'test', '--locked', ...targets(names)] }]])), built);
});

test('the wrong program words-anywhere reads RED from words that no assertion prints', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'deep-spark-run-')), here = import.meta.dirname, file = 'scripts/spark-run/verdict.mjs';
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const [{ find: [right], wrong: [wrong] }] = JSON.parse(readFileSync(join(here, 'acceptance/6405/twins/words-anywhere/lines.json'), 'utf8'))[file];
  cpSync(join(here, '../scripts/spark-run'), folder, { recursive: true });
  writeFileSync(join(folder, 'verdict.mjs'), readFileSync(join(here, '..', file), 'utf8').replace(right, () => wrong));
  const planted = await import(join(folder, 'verdict.mjs'));
  const output = `${WORDS}\n---- adds stdout ----\nthread 'adds' panicked at tests/adds.rs:3:5:\nother words\n\nfailures:\n    adds\n\n${cargoLine('FAILED', '0 passed; 1 failed; 0 ignored')}`;
  const read = (by) => by({ ...steps.cargo, fails: WORDS }, { began: 1, code: 101, outer: 101 }, output)[0];
  assert.deepEqual([read(judge), read(planted.judge)], ['FAIL', 'RED']);
});

test('a stop while the first cargo build has not started the run\'s sccache reads INCONCLUSIVE', linux, async (t) => {
  const box = repository(t, crate);
  cargoOf(t, box, (file) => writeFileSync(file, `#!/bin/sh\necho '{"what":"asked"}' >> '${box.notes}'\nexec sleep 300\n`, { mode: 0o755 }));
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
  cargoOf(t, box, (file) => symlinkSync(realSccache, file));
  const steps = [compile, testStep('hangs', { needs: ['compiles'] })];
  plan(box, 'taken', steps);
  queue(box, ask('taken', 60), go('taken', 30));
  const child = wait(box, 'taken');
  const ran = await until(box, () => notes(box, 'hangs').length, 240_000);
  spawnSync(realSccache, ['--stop-server'], { env: { ...box.env, SCCACHE_SERVER_UDS: join(box.runs, 'taken/out/_sccache.sock') } });
  child.kill('SIGTERM');
  assert.ok(ran, `its test never ran${shown(box, child)}`);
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
  cargoOf(t, box, (file) => symlinkSync(realSccache, file));
  const child = await runThrough(box, 'apart', steps);
  const left = await answers(join(box.runs, 'apart/out/_sccache.sock'));
  assert.deepEqual(states(box, 'apart', steps), { builds: 'PASS', library: 'INVALID', program: 'INVALID', asks: 'PASS' }, `a build outside the tree was not told from none${shown(box, child)}`);
  assert.equal(left, false, 'the run\'s own sccache still ran after its END');
});

test('a run builds in its own folder, and END names the commit of each tree it keeps there', linux, async (t) => {
  const box = repository(t, { 'tests/where.test.mjs': `import test from 'node:test';\nimport { note, root } from '../tools/note.mjs';\ntest('says where', () => note('where', { root }));\n` });
  const child = await runThrough(box, 'places', [builds, testStep('where')]);
  assert.deepEqual(notes(box, 'where').map(({ root }) => root), [`${join(box.runs, 'places/trees/head')}/`], shown(box, child));
  assert.match(ownLines(box, 'places').at(-1).text, new RegExp(`its trees beside it in trees: head at ${box.head.slice(0, 10)} clean`));
});

test('a cargo plan on a machine with no sccache config ends before it builds, since its server would cut the shared cache', linux, async (t) => {
  const box = repository(t, crate);
  cargoOf(t, box, (file) => symlinkSync(realSccache, file));
  rmSync(join(box.home, '.config/sccache/config'));
  const child = await runThrough(box, 'unlimited', [compile]);
  assert.match(result(box, 'unlimited'), /^BLOCKED, .*~\/\.config\/sccache\/config is missing/, shown(box, child));
});
