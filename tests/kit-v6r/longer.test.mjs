import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test as register } from 'node:test';
import { WRONG } from './wrong-longer.mjs';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'kit-v6r-'))), kit = join(scratch, 'kits/v6r');
after(() => rmSync(scratch, { recursive: true, force: true }));
cpSync(join(import.meta.dirname, 'kit'), kit, { recursive: true });
const wrong = WRONG[process.env.WRONG_KIT];
if (wrong) {
  const [name, right, other] = wrong.edit, file = join(kit, name), code = readFileSync(file, 'utf8');
  if (code.split(right).length !== 2) throw Error(`${right} is not once in ${name}`);
  writeFileSync(file, code.replace(right, () => other));
}
const test = (name, body) => (!wrong || wrong.test === name) && register(name, { timeout: 120_000 }, body);
const { Run, listedAtHead, unruled } = await import(join(kit, 'run.mjs')), { boundSays, readPlan, unitSeconds } = await import(join(kit, 'plan.mjs')), { judge } = await import(join(kit, 'verdict.mjs'));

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
const step = (name, run, bound) => ({ name, kind: 'lane', bound, needs: ['npm-ci'], run, ...run === PROOF && { noHelpers: 'it reads only files of its own', expects: 60 } });
const planOf = (...steps) => ({ pr: 1, issue: 47, branch: 'a-branch', head: 'a'.repeat(40), main: 'b'.repeat(40), session: 'a session', landing: true, diskGB: 1, steps: [{ name: 'npm-ci', kind: 'build', bound: 60, run: ['npm', 'ci'] }, ...steps] });
const errorsOf = (listed, ...steps) => readPlan(JSON.stringify(planOf(...steps)), () => listed).errors.join('; ');
const ruledPlan = (seconds, ...steps) => ({ ...planOf(...steps), ruledProofSeconds: seconds });
const ruledErrors = (seconds, ...steps) => readPlan(JSON.stringify(ruledPlan(seconds, ...steps)), () => 59).errors.join('; ');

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
  assert.equal(ruledErrors(11400, step('proof', PROOF, 11400)), '');
  t.mock.timers.setTime(Date.parse('2027-02-01T00:00:00Z'));
  assert.equal(errorsOf(39, step('proof', PROOF, 4440)), 'step proof: its bound is past the testing hour, 3600 s');
  assert.equal(ruledErrors(11400, step('proof', PROOF, 11400)), 'step proof: its bound is past the testing hour, 3600 s', 'a ruled bound ends with it');
});

let runs = 0;
async function reads(listed, spent, one, ruled, more = {}) {
  const name = `spends${++runs}`, folder = join(scratch, 'runs', name), run = new Run(name, { ...planOf(one), session: 'a test', ...ruled && { ruledProofSeconds: ruled.seconds } }, '0', '0');
  Object.assign(run, { ...ruled && 'missing' in ruled && { unruled: () => ruled.missing }, folder, repo: join(folder, 'repo'), out: join(folder, 'out'), treesFolder: join(folder, 'trees'), env: { PATH: process.env.PATH }, made: true, testing: spent, bayRecords: () => [], company: async () => ({}), ...more });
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

test('a plan may name a longer bound for its one proof, and no other step gains by it', () => {
  assert.equal(ruledErrors(11400, step('proof', PROOF, 11400)), '');
  assert.equal(ruledErrors(11400, step('proof', PROOF, 11401)), 'step proof: its bound is past 11400 s, which its plan says a RULING gives this proof');
  assert.equal(ruledErrors(11400, step('proof', PROOF, 11400), step('reads', LANE, 3601)), 'step reads: its bound is past the testing hour, 3600 s');
  for (const seconds of [7200, 14401, '11400']) assert.match(ruledErrors(seconds, step('proof', PROOF, 5640)), /ruledProofSeconds must be the seconds a RULING/, `${seconds} is no ruled bound`);
  assert.equal(ruledErrors(11400, step('reads', LANE, 600)), 'ruledProofSeconds belongs to a plan with one proof');
  assert.match(ruledErrors(11400, step('proof', PROOF, 11400), step('proof-again', PROOF, 11400)), /ruledProofSeconds belongs to a plan with one proof/, 'two proofs share no ruling');
  const proof = step('proof', PROOF, 11400);
  assert.equal(unitSeconds(ruledPlan(11400, proof), 59) - unitSeconds(planOf(proof), 59), 11400 - 5640, 'the unit lives as much longer');
});

test('a ruled bound holds only by a RULING of the coordinator for this run, after its ASK, with the same seconds', () => {
  const plan = ruledPlan(11400, step('proof', PROOF, 11400)), ask = 'ASK longrun 2026-12-29T12:00:00Z (a session) to coord-test-runs: kit v6r, plan 0';
  const ruling = (name, by, seconds) => `RULING ${name} 2026-12-29T12:01:00Z ${by}: one proof of at most ${seconds} s, alone`;
  const missing = "the newest RULING longrun line after the ASK is not the coordinator's, beginning with one proof of at most 11400 s";
  assert.equal(unruled('longrun', plan, [ask, ruling('longrun', 'coord-test-runs (round 10) to a session', 11400), ''].join('\n')), null);
  assert.equal(unruled('longrun', planOf(step('proof', PROOF, 5640)), ''), null, 'a plan that names none needs none');
  assert.equal(unruled('longrun', plan, [ruling('longrun', 'coord-test-runs', 11400), ask].join('\n')), missing, 'a RULING before the ASK');
  assert.equal(unruled('longrun', plan, [ask, ruling('longrun', 'coord-test-runs', 14400)].join('\n')), missing, 'other seconds');
  assert.equal(unruled('longrun', plan, [ask, ruling('longrun', 'coord-test-runs', 114000)].join('\n')), missing, 'seconds that only begin alike');
  assert.equal(unruled('longrun', plan, [ask, ruling('longrun', '(a session) to coord-test-runs', 11400)].join('\n')), missing, "a session's own line");
  assert.equal(unruled('longrun', plan, [ask, ruling('longrunb', 'coord-test-runs', 11400)].join('\n')), missing, "another run's RULING");
  assert.equal(unruled('longrun', plan, ruling('longrun', 'coord-test-runs', 11400)), missing, 'no ASK');
  assert.equal(unruled('longrun', plan, [ask, `NOTE longrun 2026-12-29T12:01:00Z (a session): I wait for ${ruling('longrun', 'coord-test-runs', 11400)}`].join('\n')), missing, 'a RULING that another line quotes');
  assert.equal(unruled('longrun', plan, [ask, 'RULING longrun 2026-12-29T12:01:00Z coord-test-runs: refused, not one proof of at most 11400 s'].join('\n')), missing, 'a refusal that names the seconds');
  assert.equal(unruled('longrun', plan, [ask, ruling('longrun', 'coord-test-runs', 11400), 'RULING longrun 2026-12-29T12:02:00Z coord-test-runs: withdrawn'].join('\n')), missing, 'a RULING taken back by a later one');
  assert.equal(unruled('longrun', plan, [ask, ruling('longrun', 'coord-test-runs', 11400).replace(':00Z', 'Z')].join('\n')), missing, 'a time without seconds');
  assert.equal(unruled('longrun', plan, [ask, ruling('longrun', 'coord-test-runs', 11400), 'RULING longrun 2026-12-29T12:02Z coord-test-runs withdrawn'].join('\n')), missing, 'a later RULING of any shape takes it back');
  assert.equal(unruled('longrun', plan, [ask, `RULING longrun 2026-12-29T12:02:00Z coord-test-runs: no, and not as ${ruling('longrun', 'coord-test-runs', 11400)}`].join('\n')), missing, 'a refusal that quotes a whole RULING');
});

test('the run reads the RULING before its proof, and only the proof spends the ruled seconds', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-29T12:00:00Z') });
  const proof = step('proof', PROOF, 11400), lane = step('reads', LANE, 600), ruled = { seconds: 11400, missing: null };
  assert.deepEqual(await reads(59, 300, proof, ruled), [11400, '/proof.times']);
  assert.deepEqual(await reads(59, 3600, proof, ruled), [8100, '/proof.times'], 'the hour is spent, and the ruled seconds are left');
  assert.equal(await reads(59, 3600, lane, ruled), 'INCONCLUSIVE not run: the testing hour is spent (3600 s used)');
  assert.equal(await reads(59, 300, proof, { seconds: 11400, missing: 'no RULING names it' }), 'BLOCKED not run: no RULING names it');
  assert.equal(String(await reads(59, 300, proof, { seconds: 11400 })).replace(/spends\d+/, 'this run'), "BLOCKED not run: the newest RULING this run line after the ASK is not the coordinator's, beginning with one proof of at most 11400 s", 'the run reads the queue itself');
  assert.equal(await reads(59, 300, proof), 'BLOCKED not run: its bound is past 5640 s, the most for a proof with 59 wrong programs', 'a plan that names no ruled bound keeps the limit of its count');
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

test('a plan says what its proof is thought to take, at most its bound, and no other step does', () => {
  const proof = (expects, bound = 3300) => ({ ...step('proof', PROOF, bound), expects }), names = 'step proof: a proof names in expects the seconds it is thought to take, 60 to its bound of 3300 s';
  for (const expects of [60, 2400, 3300]) assert.equal(errorsOf(0, proof(expects)), '', `${expects} s is taken`);
  assert.equal(errorsOf(0, proof(undefined)), names, 'a proof that says nothing is refused');
  assert.equal(errorsOf(0, proof(3301)), names, 'more than its bound is refused');
  for (const expects of [59, 0, 2400.5, '2400', null]) assert.equal(errorsOf(0, proof(expects)), 'step proof: expects must be whole seconds, 60 to 14400', `${JSON.stringify(expects)} is refused`);
  assert.equal(errorsOf(0, { ...step('reads', LANE, 600), expects: 100 }), 'step reads: expects belongs to a proof', 'a lane says none');
  assert.doesNotMatch(errorsOf(0, step('guard', ['node', 'scripts/proof.mjs', 'guard'], 600)), /expects/, 'the guard alone is no proof');
  assert.deepEqual([proof(2400), step('reads', LANE, 600)].map(boundSays), ['3300 s (expects 2400 s)', '600 s'], 'check prints it beside the bound');
});

test('a proof starts only with as much of the testing time left as it expects', async (t) => {
  const start = Date.parse('2026-12-29T12:00:00Z'), proof = { ...step('proof', PROOF, 3300), expects: 2400 }, longer = { ...step('proof', PROOF, 4440), expects: 4200 };
  const short = (expects, left) => `INCONCLUSIVE not run: the proof expects ${expects} s and ${left} s of the testing hour are left`;
  t.mock.timers.enable({ apis: ['Date'], now: start });
  assert.deepEqual(await reads(1, 1200, proof), [2400, '/proof.times'], 'as much left as it expects, and less than its bound, starts it');
  assert.equal(await reads(1, 1201, proof), short(2400, 2399), 'a second less does not');
  const unasked = async () => assert.fail('a proof with too little left was looked at beside another');
  assert.equal(await reads(1, 3590, proof, undefined, { company: unasked }), short(2400, 10), 'nor does under a minute, in the same words');
  assert.equal(await reads(1, 3700, proof), short(2400, 0), 'nor an hour that is overspent');
  assert.deepEqual(await reads(39, 540, longer), [4200, '/proof.times'], 'the longer seconds of its count are counted');
  assert.equal(await reads(39, 541, longer), short(4200, 4199));
  assert.deepEqual(await reads(59, 7000, { ...step('proof', PROOF, 11400), expects: 4000 }, { seconds: 11400, missing: null }), [4700, '/proof.times'], "a ruling's seconds are counted");
  const over = { ...step('proof', PROOF, 4440), expects: 2400 };
  assert.equal(await reads(20, 3590, over), 'BLOCKED not run: its bound is past the testing hour, 3600 s', 'a proof that is blocked anyway says so first');
  let held;
  const company = async function () {
    held = this;
    t.mock.timers.setTime(start + 61_000);
    return {};
  };
  assert.equal(await reads(1, 1150, proof, undefined, { company }), short(2400, 2389), 'the minute spent beside another proof is counted before it starts');
  assert.equal(held.testing, 1211, 'and stays spent');
  assert.deepEqual(readdirSync(held.out).filter((name) => name.startsWith('proof')), [], 'a proof that does not start leaves no log');
});

test('the plans under examples are plans this version takes', () => {
  const folder = join(kit, 'examples'), names = readdirSync(folder);
  assert.ok(names.includes('landing.json'), names.join());
  for (const name of names) assert.deepEqual(readPlan(readFileSync(join(folder, name), 'utf8'), () => 0).errors, [], name);
});
