import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test as register } from 'node:test';
import { WRONG } from './wrong-reads.mjs';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'kit-v6r-'))), kit = join(scratch, 'kits/v6r'), home = join(scratch, 'home'), source = join(scratch, 'source');
cpSync(join(import.meta.dirname, 'kit'), kit, { recursive: true });
const change = (name, right, other) => {
  const file = join(kit, name), code = readFileSync(file, 'utf8');
  if (code.split(right).length !== 2) throw Error(`${right} is not once in ${name}`);
  writeFileSync(file, code.replace(right, () => other));
};
change('run.mjs', 'const HOME = userInfo().homedir;', `const HOME = ${JSON.stringify(home)};`);
change('run.mjs', "const URL_OF_REPO = 'https://github.com/windoliver/deepbuild';", `const URL_OF_REPO = ${JSON.stringify(source)};`);
const wrong = WRONG[process.env.WRONG_KIT];
if (wrong) change(...wrong.edit);
const test = (name, body) => (!wrong || wrong.test === name) && register(name, body);
const { Run } = await import(join(kit, 'run.mjs')), { judge } = await import(join(kit, 'verdict.mjs')), { LIMITS } = await import(join(kit, 'plan.mjs'));

const PANIC = (name, words, by = `'${name}' (2663643)`) => [`thread ${by} panicked at tests/reads.rs:10:5:`, words, 'note: run with `RUST_BACKTRACE=1` environment variable to display a backtrace', ''];
const NO_FILE = 'BLOCKED: #5510.a38dd193: no real converted file is named; this is not a pass', UNEQUAL = 'assertion `left == right` failed: one is not two';
const cargo = ({ failed, passed = 0, successes = {}, named = true, after = [] }) => [
  `running ${Object.keys(failed).length + passed} tests`,
  ...named ? Object.keys(failed).map((name) => `test ${name} ... FAILED`) : ['F'.repeat(Object.keys(failed).length)],
  ...Object.keys(successes).map((name) => `test ${name} - should panic ... ok`),
  '',
  ...Object.keys(successes).length ? ['successes:', '', ...Object.entries(successes).flatMap(([name, lines]) => [`---- ${name} stdout ----`, ...lines]), 'successes:', ...Object.keys(successes).map((name) => `    ${name}`), ''] : [],
  'failures:', '',
  ...Object.entries(failed).flatMap(([name, lines]) => [`---- ${name} stdout ----`, '', ...lines, '']),
  'failures:', ...Object.keys(failed).map((name) => `    ${name}`), '',
  `test result: FAILED. ${passed + Object.keys(successes).length} passed; ${Object.keys(failed).length} failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s`, '',
  'error: test failed, to rerun pass `--test reads`', ...after, '',
].join('\n');
const programs = (...outputs) => [...outputs.map(cargo), `error: ${outputs.length} target${outputs.length > 1 ? 's' : ''} failed:`, ...outputs.map(() => '    `--test reads`'), ''].join('\n');
const CARGO = { name: 's3d', kind: 'test', bound: 60, run: ['cargo', 'test', '--no-fail-fast', '--test', 'reads'] };
const read = (output, step = CARGO, code = 101) => judge(step, { began: 1, code }, output);
const BOTH = cargo({ failed: { first_child_list: PANIC('first_child_list', NO_FILE), second_child_list: PANIC('second_child_list', `${NO_FILE} either`).slice(0, 2) }, passed: 3 });

test('a cargo step whose failed tests all say they are blocked reads BLOCKED with their first line', () => {
  const [state, says] = read(BOTH);
  assert.equal(state, 'BLOCKED', 'a step whose only failures are blocked reads BLOCKED, the second with no backtrace note as cargo prints it');
  assert.ok(says.includes(`every failed test says it is blocked: ${NO_FILE}; 3 passed, 2 failed: first_child_list | second_child_list`), `the line gives the first BLOCKED line and the tests, not: ${says}`);
  const [two] = read(programs({ failed: { first_child_list: PANIC('first_child_list', NO_FILE) }, passed: 3 }, { failed: { second_child_list: PANIC('second_child_list', NO_FILE) } }));
  assert.equal(two, 'BLOCKED', 'two test programs whose failed tests are all blocked read BLOCKED');
  const [plain] = read(programs({ failed: { first_child_list: PANIC('first_child_list', NO_FILE, "'first_child_list'") }, named: false }));
  assert.equal(plain, 'BLOCKED', 'one test program under --no-fail-fast, a panic line with no thread number, and tests cargo prints no line for, are read so too');
});

test('a cargo step reads BLOCKED only when every failed test holds its one blocked panic and nothing else failed', () => {
  const blocked = PANIC('blocked', NO_FILE), unpanicked = ['note: test did not panic as expected'], state = (output) => read(cargo(output))[0];
  assert.equal(state({ failed: { blocked, unequal: PANIC('unequal', UNEQUAL) } }), 'FAIL', 'one other failed test keeps FAIL');
  assert.equal(state({ failed: { blocked: [...blocked, ...PANIC('blocked', UNEQUAL, "'<unnamed>' (2663650)")] } }), 'FAIL', "more than its one blocked panic in a test's output keeps FAIL");
  assert.equal(state({ failed: { blocked: [...blocked, ...unpanicked] } }), 'FAIL', 'a test that was to panic and did not keeps FAIL beside a blocked panic');
  assert.equal(state({ failed: { blocked: [...blocked, 'Error: "a real mismatch"'] } }), 'FAIL', 'an error the test returned after a blocked panic keeps FAIL');
  assert.equal(state({ failed: { helper: PANIC('helper', NO_FILE, "'<unnamed>' (2663650)") } }), 'FAIL', 'a blocked panic of another thread does not speak for the test');
  assert.equal(state({ failed: { blocked: [...blocked.slice(0, 2), 'Error: "a real mismatch"'] } }), 'FAIL', 'an error in place of the backtrace note keeps FAIL');
  assert.equal(state({ failed: { quoted: PANIC('quoted', `assertion failed: the log said ${NO_FILE}`) } }), 'FAIL', 'a line that only holds BLOCKED: further on keeps FAIL');
  assert.equal(state({ failed: { blocked }, after: ['error: could not compile `other` (test "other") due to 1 previous error'] }), 'FAIL', 'an error line of another kind keeps FAIL');
  const died = ['', 'Caused by:', "  process didn't exit successfully: `target/debug/deps/reads-1` (signal: 11, SIGSEGV: invalid memory reference)"];
  assert.equal(state({ failed: { blocked }, after: died }), 'FAIL', 'a test program that crashed after its result keeps FAIL');
  const crash = ['error: test failed, to rerun pass `--test other`', '', 'Caused by:', "  process didn't exit successfully: `target/debug/deps/other-1` (signal: 11, SIGSEGV: invalid memory reference)"];
  assert.equal(state({ failed: { blocked }, after: crash }), 'FAIL', 'a test program that crashed beside them keeps FAIL');
  const ended = [cargo({ failed: { blocked } }), 'running 1 test', 'test exits ... error: test failed, to rerun pass `--test other`', 'error: 2 targets failed:', ''].join('\n');
  assert.equal(read(ended)[0], 'FAIL', 'a test program that ended in the middle of a test keeps FAIL');
  const unhung = ["thread 'main' (2663651) panicked at tests/unhung.rs:40:5:", UNEQUAL, 'test a_hook ... FAILED', 'test result: FAILED. 1 passed; 1 failed', '', 'error: test failed, to rerun pass `--test unhung`'];
  assert.equal(read([...unhung, cargo({ failed: { blocked } }), 'error: 2 targets failed:', ''].join('\n'))[0], 'FAIL', 'a failed test program whose result cargo names and the kit cannot count keeps FAIL');
  assert.equal(state({ failed: { unpanicked }, successes: { panics: PANIC('panics', NO_FILE) } }), 'FAIL', 'the blocked line of a test that passed does not speak for one that failed');
  assert.equal(read(programs({ failed: { twice: PANIC('twice', NO_FILE) } }, { failed: { twice: unpanicked } }))[0], 'FAIL', 'a test of the same name that failed in another program keeps FAIL');
});

test('a blocked line changes nothing for a planned failure or for another runner', () => {
  const [planned, says] = read(BOTH, { ...CARGO, fails: 'one is not two' });
  assert.equal(planned, 'FAIL', 'a planned failure that is blocked instead is not the failure the plan names');
  assert.match(says, /UNEXPECTED: not the failure the plan names/);
  const node = [BOTH, '\u2139 pass 3', '\u2139 fail 2', '\u2139 skipped 0', '\u2139 todo 0', '\u2139 cancelled 0', ''].join('\n');
  assert.equal(read(node, { name: 'drive', kind: 'test', bound: 60, run: ['node', '--test', 'tests/drive.test.mjs'] }, 1)[0], 'FAIL', "only cargo's own failed tests are read this way");
  assert.equal(read(BOTH.replaceAll('FAILED', 'ok').replace('2 failed', '0 failed').replace('3 passed', '5 passed'), CARGO, 0)[0], 'PASS', 'a step that passes is not made BLOCKED by a blocked line in its output');
});

const put = (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
};
const said = (program, args, cwd) => {
  const { status, stdout, stderr } = spawnSync(program, args, { cwd, encoding: 'utf8' });
  assert.equal(status, 0, `${program} ${args.join(' ')}: ${stderr}`);
  return stdout.trim();
};

test("the kit starts the run's own sccache server on the build CPUs with the run's scratch as its temp folder", async () => {
  const calls = join(scratch, 'calls.txt'), program = join(home, '.cargo/bin/sccache'), git = (...args) => said('git', ['-c', 'user.name=a test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], source);
  const record = `#!/bin/bash\necho "$* temp=$TMPDIR socket=$SCCACHE_SERVER_UDS cpus=$(taskset -cp $$ | sed 's/.*: //')" >> ${calls}\n`;
  put(home, { '.config/sccache/config': '[cache.disk]\nsize = 5000000\n', '.cargo/bin/sccache': `${record}: > "$SCCACHE_SERVER_UDS"\n` });
  chmodSync(program, 0o755);
  put(source, { 'README.md': 'a checkout\n' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'a commit');
  const tip = git('rev-parse', 'HEAD');
  for (const branch of ['main', 'work']) git('update-ref', `refs/heads/${branch}`, tip);
  said('git', ['clone', '-q', source, join(home, 'deepbuild')], scratch);
  const ready = (name) => {
    const run = new Run(name, { session: 'a test', issue: 3, pr: null, landing: false, steps: [], diskGB: 0, branch: 'work', head: tip, main: tip }, '0', '0');
    mkdirSync(run.folder, { recursive: true });
    return run.prepare().then((refused) => ({ run, refused }));
  };
  const { run, refused } = await ready('served');
  assert.equal(refused, null, 'the run is made ready');
  const lines = existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : [];
  assert.equal(lines.length, 1, `the kit starts the server once, when the run is made ready and before any step; it was called ${lines.length} times`);
  const [, asked, temp, socket, cpus] = lines[0].match(/^(.*) temp=(.*) socket=(.*) cpus=(.*)$/);
  assert.equal(asked, '--start-server', 'it is asked to start a server');
  assert.equal(cpus, LIMITS.buildCpus, 'the server is held to the build CPUs');
  assert.equal(temp, join(run.out, '_tmp'), "the server's temp folder is the run's scratch, which no step removes");
  assert.equal(socket, join(run.out, '_sccache.sock'), "it is the run's own server");
  writeFileSync(program, record);
  assert.equal((await ready('unserved')).refused, "this run's own sccache server did not start (_setup.log)", 'a run whose server leaves no socket is refused');
});

test('a proof that had nothing to prove reads INVALID, with the line that says so', () => {
  const PROOF = { name: 'proof', kind: 'lane', bound: 3300, run: ['node', 'scripts/proof.mjs', 'before', 'trace'] };
  const NONE = 'PASS before: no tagged test to run on the merge base', NAMELESS = 'PASS trace: the change names no issue (no Closes #n or Part of #n line)';
  const REAL = 'PASS before: tests/reads.test.ts > one: failed on the merge base', TRACED = 'PASS trace: every criterion of #1 is proven', wall = 'proof: wall time 2.4 s';
  const proof = (lines, code = 0, step = PROOF) => read([...lines, wall, ''].join('\n'), step, code);
  assert.deepEqual(proof([REAL, TRACED]), ['PASS', 'exit 0, 2 PASS lines, 0 not'], 'a proof that proved its criteria passes as before');
  assert.deepEqual(proof([NONE, NAMELESS]), ['INVALID', `exit 0, it says it had nothing to prove: ${NONE}; 2 PASS lines, 0 not`], 'the empty proof of i31a');
  assert.equal(proof([NONE, TRACED])[0], 'INVALID', 'no tagged test alone');
  assert.equal(proof([REAL, NAMELESS])[0], 'INVALID', 'no named issue alone');
  assert.equal(proof([`${NONE} (2 tagged files by hand, not run)`, TRACED])[0], 'INVALID', 'tagged files that were not run');
  assert.deepEqual(proof([NONE, 'BLOCKED before: tests/reads.test.ts: cannot run on the change: npm ci failed'], 1), ['BLOCKED', `exit 1, it says it had nothing to prove: ${NONE}; 1 PASS lines, 1 not: BLOCKED before: tests/reads.test.ts: cannot run on the change: npm ci failed`], 'a proof whose tests could not run stays blocked, and quotes both lines');
  assert.equal(proof([NONE, 'Error: the record could not be kept', '    at keepRecord (scripts/proof-reports.mjs:1:1)'], 1)[0], 'BLOCKED', 'a proof that threw after the line keeps its reading');
  assert.equal(proof([NONE, 'FAIL trace: #1.0123abcd has no test'], 1)[0], 'FAIL', 'a failure beside it stays a failure');
  assert.equal(proof([NONE, 'FAIL trace: #1.0123abcd has no test'])[0], 'FAIL', 'a failure at exit 0 stays a failure');
  assert.equal(proof([REAL.replace('one', NONE), TRACED])[0], 'PASS', "a test whose name holds the words is not the proof's own line");
  assert.equal(proof([NONE], 0, { ...PROOF, name: 'other', run: ['node', 'scripts/other.mjs'] })[0], 'PASS', "another script's words are its own");
});
