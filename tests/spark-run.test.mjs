import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { readPlan } from '../scripts/spark-run/plan.mjs';
import { Run } from '../scripts/spark-run/run.mjs';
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

const planOf = (...run) => JSON.stringify({
  pr: null, issue: 6405, branch: 'claude/small', head: 'a'.repeat(40), main: 'b'.repeat(40), session: 'a session', landing: false, diskGB: 1,
  steps: [{ name: 'deps', kind: 'build', bound: 60, run: ['npm', 'ci'] }, { name: 'reads', kind: 'test', bound: 60, needs: ['deps'], noHelpers: 'it reads only files of its own', run: ['node', ...run] }],
});
const vitest = ['node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose'];
for (const [what, taken, refused] of [
  ['a reporter that is not node\'s spec', ['--test', '--test-reporter=spec', 'tests/x.test.mjs'], ['--test', '--test-reporter=tap', 'tests/x.test.mjs']],
  ['a reporter of the tree', ['--test', 'tests/x.test.mjs'], ['--test', '--test-reporter=./tests/own.mjs', 'tests/x.test.mjs']],
  ['a vitest pool of the tree', [...vitest, '--pool=forks', 'tests/x.test.ts'], [...vitest, '--pool=./tests/own.mjs', 'tests/x.test.ts']],
  ['a script run as a test file', ['--test', 'scripts/x.test.mjs'], ['--test', 'scripts/release.mjs']],
]) {
  test(`a plan with ${what} is refused`, () => {
    assert.deepEqual(readPlan(planOf(...taken)).errors, []);
    assert.equal(readPlan(planOf(...refused)).errors.length, 1, `${refused.join(' ')} was taken`);
  });
}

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
  assert.match(readFileSync(box.queue, 'utf8'), /^END refused \S+Z \(spark-run\.mjs\) exit 2; refused: .*\n$/, `a unit ended with no END${shown(box, child)}`);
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
    assert.deepEqual([notes(box), words(box, run), child.exitCode], [[], [], 2], `a runner that no commit names went on${shown(box, child)}`);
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

test('a run whose checkout changes after its START runs no further step and reads INVALID', linux, async (t) => {
  const box = repository(t, later);
  plan(box, 'changes', [builds, testStep('later')]);
  queue(box, ask('changes', 60), go('changes', 30));
  const child = wait(box, 'changes');
  assert.ok(await until(box, () => notes(box, 'built').length, 120_000), `its first step never ran${shown(box, child)}`);
  box.git('commit', '-q', '--allow-empty', '-m', 'the checkout moves on');
  await until(box, () => over(child), 120_000);
  assert.deepEqual(notes(box, 'later'), [], `a step ran by another runner than the one that was read${shown(box, child)}`);
  assert.match(result(box, 'changes'), /^INVALID,/);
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
  const sccache = join(box.home, '.cargo/bin/sccache'), steps = [builds, ...files.map(([name]) => testStep(name))];
  mkdirSync(dirname(sccache), { recursive: true });
  symlinkSync(join(homedir(), '.cargo/bin/sccache'), sccache);
  const child = await runThrough(box, 'apart', steps);
  spawnSync(sccache, ['--stop-server'], { env: { ...box.env, SCCACHE_SERVER_UDS: join(box.runs, 'apart/out/_sccache.sock') } });
  assert.deepEqual(states(box, 'apart', steps), { builds: 'PASS', library: 'INVALID', program: 'INVALID', asks: 'PASS' }, `a build outside the tree was not told from none${shown(box, child)}`);
});
