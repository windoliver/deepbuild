import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test as register } from 'node:test';
import { WRONG } from './wrong-longer.mjs';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'kit-v6g-'))), kit = join(scratch, 'kits/v6g');
after(() => rmSync(scratch, { recursive: true, force: true }));
cpSync(join(import.meta.dirname, 'kit'), kit, { recursive: true });
const wrong = WRONG[process.env.WRONG_KIT];
if (wrong) {
  const [name, right, other] = wrong.edit, file = join(kit, name), code = readFileSync(file, 'utf8');
  if (code.split(right).length !== 2) throw Error(`${right} is not once in ${name}`);
  writeFileSync(file, code.replace(right, () => other));
}
const test = (name, body) => (!wrong || wrong.test === name) && register(name, { timeout: 120_000 }, body);
const { Run, listedAtHead } = await import(join(kit, 'run.mjs')), { readPlan, unitSeconds } = await import(join(kit, 'plan.mjs')), { judge } = await import(join(kit, 'verdict.mjs'));

const git = (cwd, ...args) => {
  const { status, stdout, stderr } = spawnSync('git', ['-c', 'user.name=a test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8' });
  assert.equal(status, 0, `git ${args.join(' ')}: ${stderr}`);
  return stdout.trim();
};
const numbered = (count) => Array.from({ length: count }, (_, at) => `wrong-${at}`);
const list = (twins) => (typeof twins === 'string' ? twins : JSON.stringify(twins));
function commit(folder, suites) {
  if (!existsSync(join(folder, '.git'))) {
    mkdirSync(folder, { recursive: true });
    git(folder, 'init', '-q', '-b', 'main');
  }
  for (const [suite, twins] of Object.entries(suites)) {
    mkdirSync(join(folder, 'tests/acceptance', suite, 'twins/unlisted'), { recursive: true });
    writeFileSync(join(folder, 'tests/acceptance', suite, 'twins/unlisted/a-file'), suite);
    writeFileSync(join(folder, 'tests/acceptance', suite, 'twins.json'), list(twins));
  }
  mkdirSync(join(folder, 'scripts'), { recursive: true });
  for (const script of ['proof.mjs', 'reads.mjs']) writeFileSync(join(folder, 'scripts', script), '');
  git(folder, 'add', '-A');
  git(folder, 'commit', '-q', '-m', 'a commit');
  return git(folder, 'rev-parse', 'HEAD');
}

const PROOF = ['node', 'scripts/proof.mjs', 'before', 'trace'], LANE = ['node', 'scripts/reads.mjs'];
const step = (name, run, bound) => ({ name, kind: 'lane', bound, needs: ['npm-ci'], run, ...run === PROOF && { noHelpers: 'it reads only files of its own' } });
const planOf = (...steps) => ({ pr: 1, issue: 47, branch: 'a-branch', head: 'a'.repeat(40), main: 'b'.repeat(40), session: 'a session', landing: true, diskGB: 1, steps: [{ name: 'npm-ci', kind: 'build', bound: 60, run: ['npm', 'ci'] }, ...steps] });
const errorsOf = (listed, ...steps) => readPlan(JSON.stringify(planOf(...steps)), () => listed).errors.join('; ');

test("the count is of the names that the issue's suites list at the plan's head, each once a suite", () => {
  const origin = join(scratch, 'origin'), checkout = join(scratch, 'checkout'), folder = join(scratch, 'runs/counts');
  commit(origin, { 47: { one: numbered(9) } });
  git(scratch, 'clone', '-q', origin, checkout);
  const head = commit(origin, { 47: { one: ['a', 'b'], two: ['b', 'c'] }, '47-more': { one: ['a'] }, '47-broken': 'no list', '47-names-alone': ['e', 'f'], '47-no-name': { one: ['e', '../f'] }, 470: { one: ['d'] }, 147: { one: ['e'] } });
  const state = () => [git(checkout, 'for-each-ref'), git(checkout, 'count-objects', '-v'), existsSync(join(checkout, '.git/FETCH_HEAD'))], before = state();
  mkdirSync(folder, { recursive: true });
  for (const time of ['first', 'second']) assert.equal(listedAtHead({ issue: 47, head }, folder, checkout, time === 'first' ? origin : 'no-such-place'), 4, `the ${time} count`);
  assert.deepEqual(state(), before, 'the shared checkout is as it was');
  assert.throws(() => listedAtHead({ issue: 47, head: 'c'.repeat(40) }, folder, checkout, origin), /the head cccccccccc, whose wrong programs are counted, could not be read/);
});

test("a proof's bound goes by the count, and no other step's does", () => {
  for (const [listed, bound] of [[0, 3600], [20, 3600], [24, 3600], [39, 4440], [85, 7200], [200, 7200]]) assert.equal(errorsOf(listed, step('proof', PROOF, bound)), '', `${listed} wrong programs, ${bound} s`);
  for (const [listed, bound, says] of [[20, 3601, 'past the testing hour, 3600 s'], [39, 4441, 'past 4440 s, the most for a proof with 39 wrong programs'], [200, 7201, 'past 7200 s, the most for a proof with 200 wrong programs']]) assert.equal(errorsOf(listed, step('proof', PROOF, bound)), `step proof: its bound is ${says}`);
  assert.equal(errorsOf(39, step('proof', PROOF, 4440), step('reads', LANE, 3601)), 'step reads: its bound is past the testing hour, 3600 s');
  assert.match(readPlan(JSON.stringify({ ...planOf(step('proof', PROOF, 4440)), wrongPrograms: 39 }), () => 20).errors.join(), /wrongPrograms/, 'a plan states no count');
  const plan = planOf(step('proof', PROOF, 4440));
  assert.equal(unitSeconds(plan, 39) - unitSeconds(plan, 20), 1140, 'the unit lives as much longer');
  assert.equal(judge(plan.steps[1], { began: 1, timedOut: true, code: 143, outer: 143 }, 'PASS guard: a line\n')[0], 'INCONCLUSIVE', 'a proof stopped at the longer bound');
});

test('the longer bound ends with January 2027', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-31T23:59:59Z') });
  assert.equal(errorsOf(39, step('proof', PROOF, 4440)), '');
  t.mock.timers.setTime(Date.parse('2027-02-01T00:00:00Z'));
  assert.equal(errorsOf(39, step('proof', PROOF, 4440)), 'step proof: its bound is past the testing hour, 3600 s');
});

let runs = 0;
async function reads(listed, spent, one) {
  const name = `spends${++runs}`, folder = join(scratch, 'runs', name), run = new Run(name, { ...planOf(one), session: 'a test' }, '0', '0');
  Object.assign(run, { folder, repo: join(folder, 'repo'), out: join(folder, 'out'), treesFolder: join(folder, 'trees'), env: { PATH: process.env.PATH }, made: true, testing: spent, bayRecords: () => [], company: async () => ({}) });
  mkdirSync(run.out, { recursive: true });
  run.trees = { head: commit(run.repo, { 47: { one: numbered(listed) } }) };
  cpSync(run.repo, run.folderAt('head'), { recursive: true });
  run.readings.push({ name: 'npm-ci', state: 'PASS' });
  const asked = Error('the step was about to run');
  run.command = async (argv, log, { seconds }) => {
    throw Object.assign(asked, { seconds, times: argv.filter((word) => word.endsWith('.times')).map((path) => path.slice(run.out.length)) });
  };
  try {
    const { state, says } = await run.read(one, 'head');
    return `${state} ${says}`;
  } catch (error) {
    if (error !== asked) throw error;
    return [asked.seconds, ...asked.times];
  }
}
test('only the proof spends the longer seconds, by the count of the tree it runs in', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-29T12:00:00Z') });
  const proof = step('proof', PROOF, 4440), lane = step('reads', LANE, 600);
  assert.deepEqual(await reads(39, 300, proof), [4440, '/proof.times']);
  assert.deepEqual(await reads(39, 3600, proof), [1140, '/proof.times'], 'the hour is spent, and the longer seconds are left');
  assert.deepEqual(await reads(39, 300, lane), [3300], 'a lane gets what the hour leaves');
  assert.equal(await reads(39, 3600, lane), 'INCONCLUSIVE not run: the testing hour is spent (3600 s used)');
  assert.equal(await reads(20, 0, proof), 'BLOCKED not run: its bound is past the testing hour, 3600 s', 'a tree that lists fewer holds the bound');
});

test("a proof's log lines are timed beside the log, which keeps its bytes", () => {
  const folder = join(scratch, 'times'), inside = (name, times, command) => {
    const [log, mark] = ['log', 'json'].map((end) => join(folder, `${name}.${end}`)), file = openSync(log, 'a');
    spawnSync(process.execPath, [join(kit, 'inside.mjs'), mark, '30', '0', log, times, process.execPath, '-e', command], { stdio: ['ignore', file, file] });
    closeSync(file);
    return [readFileSync(log, 'utf8'), JSON.parse(readFileSync(mark, 'utf8')).code];
  };
  mkdirSync(folder);
  const command = "const say = (text) => require('node:fs').writeSync(1, text); say('a\\nb'); setTimeout(() => say('c\\n'), 1500); setTimeout(() => { say('d\\n'); process.exit(3); }, 3000);";
  assert.deepEqual(inside('timed', join(folder, 'timed.times'), command), ['a\nbc\nd\n', 3]);
  const [first, second, third, ...rest] = readFileSync(join(folder, 'timed.times'), 'utf8').trim().split('\n').map(Number);
  assert.ok(first < 1.4 && second >= 1.4 && second < 2.9 && third >= 2.9 && !rest.length, `the three lines came at ${first}, ${second} and ${third} s${rest.length ? ` and ${rest}` : ''}`);
  assert.deepEqual(inside('plain', '', "console.log('a')"), ['a\n', 0]);
  assert.ok(!existsSync(join(folder, 'plain.times')) && !existsSync(join(dirname(folder), '.times')), 'another step gets no such file');
});
