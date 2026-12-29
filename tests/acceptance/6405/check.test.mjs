import assert from 'node:assert/strict';
import test from 'node:test';
import { SESSION, check, names } from './helpers.mjs';

const HEAD = '83c7e9cf4b818d138833755b7b75c0bf0731864a';
const MAIN = '2d18d9384b94a529dde7ff3f4a323a15267c3a8d';
const LIMIT = { timeout: 5 * 60_000 };
const whole = (steps, more = {}) => ({ pr: 6405, issue: 6405, branch: 'claude/i6405-small', head: HEAD, main: MAIN, session: SESSION, landing: true, diskGB: 40, steps, ...more });
const deps = { name: 'deps', kind: 'build', run: ['npm', 'ci'], bound: 600 };
const cargoTests = ['cargo', 'test', '--locked', '-p', 'deep-hook', '-j', '4'];
const built = { name: 'tests-build', kind: 'build', run: ['cargo', 'test', '--locked', '--no-run', '-p', 'deep-hook', '-j', '4'], bound: 1800 };
const noHelpers = 'it reads only its own files';
const cargoStep = { name: 'hook-tests', kind: 'test', run: cargoTests, bound: 600, needs: ['tests-build'], noHelpers };
const lane = (name, ...words) => ({ name, kind: 'lane', run: ['node', 'scripts/proof.mjs', ...words], bound: 900, needs: ['deps'], noHelpers });
const every = [
  { ...deps, at: 'head', endsRun: true },
  { name: 'helper-binaries', kind: 'build', run: ['cargo', 'build', '--frozen', '-p', 'deep-hook', '-j', '4'], bound: 1800, bare: 'the cache is being moved' },
  built,
  { ...cargoStep, needs: ['tests-build', 'helper-binaries'] },
  { name: 'deps-at-base', kind: 'build', at: 'base', run: ['npm', 'ci'], bound: 600 },
  { name: 'red-at-base', kind: 'test', at: 'base', run: ['node', '--test', 'tests/small.test.mjs'], bound: 120, needs: ['deps-at-base'], fails: 'the sum is four, not five', noHelpers },
  { name: 'deps-at-sha', kind: 'build', at: MAIN, run: ['npm', 'ci'], bound: 600 },
  lane('proof-before', 'before'),
];
const refusedNaming = (ran, word) => ran.status === 2 && ran.refusals.length > 0 && ran.refusals.some((line) => names(line, word));

test('#6405.6b90a2b0 check takes a plan with every key, with one line a step and exit 0', LIMIT, (t) => {
  for (const pr of [6405, null]) {
    const ran = check(t, whole(every, { pr }));
    assert.equal(ran.status, 0, `the plan with pr ${pr} wasn't taken: ${ran.shown}`);
    assert.equal(ran.lines.length, every.length, `not one line a step: ${ran.shown}`);
    every.forEach(({ name, kind, at = 'head', bound, run }, k) => {
      const line = ran.lines[k], start = `${name}: ${kind} at ${at === MAIN ? MAIN.slice(0, 7) : at}`, end = `, ${bound} s: ${run.join(' ')}`;
      assert.ok(line.startsWith(start) && line.endsWith(end), `the line of ${name} isn't "${start}${end}": ${line}`);
    });
  }
});

test('#6405.6b90a2b0 check refuses a plan with one key more, one key fewer or one key twice, and names the key', LIMIT, (t) => {
  const good = whole([deps]);
  const text = JSON.stringify(good);
  const [step] = good.steps;
  const cases = [['one key more', 'budget', { ...good, budget: 3 }], ['one step key more', 'need', { ...good, steps: [{ ...step, need: [] }] }]];
  for (const key of Object.keys(good)) {
    cases.push([`no ${key}`, key, Object.fromEntries(Object.entries(good).filter(([name]) => name !== key))]);
    cases.push([`${key} twice`, key, `{${JSON.stringify(key)}:${JSON.stringify(good[key])},${text.slice(1)}`]);
  }
  cases.push(['a step with no bound', 'bound', { ...good, steps: [Object.fromEntries(Object.entries(step).filter(([name]) => name !== 'bound'))] }]);
  cases.push(['a step with bound twice', 'bound', text.replace('"bound":600', '"bound":600,"bound":600')]);
  assert.equal(check(t, text).status, 0, 'the plan each case changes in one place is itself refused');
  const missed = cases.flatMap(([what, key, plan]) => {
    const ran = check(t, plan);
    return refusedNaming(ran, key) ? [] : [`${what}: ${ran.shown}`];
  });
  assert.deepEqual(missed, [], 'plans not refused by exit 2 and a REFUSED line that names the key');
});

test('#6405.dedf8d7b check refuses each command a step may not run, and names the step in each refusal', LIMIT, (t) => {
  const odd = (run, more = {}) => ({ name: 'odd-one', kind: 'build', run, bound: 600, ...more });
  const control = check(t, whole([deps, odd(['cargo', 'build', '--locked', '-p', 'deep-hook', '-j', '4'])]));
  assert.equal(control.status, 0, `the plan each case changes in one command is itself refused: ${control.shown}`);
  const commands = [
    ['sh', '-c', 'npm ci'],
    ['bash', 'tools/build.sh'],
    ['/bin/sh', 'tools/build.sh'],
    ['git', 'status'],
    ['npx', 'vitest', 'run'],
    ['node', '-e', '0'],
    ['node', '--eval=0'],
    ['node', '--no-warnings', '-e', '0'],
    ['node', '/opt/outside/build.mjs'],
    ['node', '../outside/build.mjs'],
    ['node', 'tools/../../outside/build.mjs'],
    ['cargo', 'build', '--locked', '--target-dir=/opt/outside', '-p', 'deep-hook', '-j', '4'],
    ['cargo', 'build', '-p', 'deep-hook', '-j', '4'],
    ['cargo', 'build', '--locked', '-p', 'deep-hook', '-j', '5'],
    ['cargo', 'build', '--locked', '-p', 'deep-hook', '-j8'],
    ['cargo', 'build', '--locked', '-p', 'deep-hook', '--jobs=16'],
  ];
  const missed = commands.flatMap((run) => {
    const ran = check(t, whole([deps, odd(run)]));
    return refusedNaming(ran, 'odd-one') && ran.refusals.every((line) => names(line, 'odd-one')) ? [] : [`${run.join(' ')}: ${ran.shown}`];
  });
  const unlocked = (step) => ({ ...step, run: step.run.filter((word) => word !== '--locked') });
  const pair = check(t, whole([unlocked(built), unlocked(cargoStep)]));
  for (const name of ['tests-build', 'hook-tests']) if (!refusedNaming(pair, name)) missed.push(`${name} with neither --locked nor --frozen: ${pair.shown}`);
  assert.deepEqual(missed, [], 'commands not refused by exit 2 and REFUSED lines that each name the step');
});

test('#6405.46574b00 check refuses a test step that names no build it reads, and a cargo test with no --no-run build of the same options before it at the same tree', LIMIT, (t) => {
  const reads = { name: 'small-tests', kind: 'test', run: ['node', '--test', 'tests/small.test.mjs'], bound: 120, needs: ['deps'], noHelpers };
  const silent = { ...reads, needs: undefined };
  const control = check(t, whole([deps, reads, built, cargoStep]));
  assert.equal(control.status, 0, `the plan each case changes in one place is itself refused: ${control.shown}`);
  const cases = {
    'a test step with no needs': [deps, silent],
    'a test step whose needs are empty': [deps, { ...reads, needs: [] }],
    'a test step whose needs name only a test step': [deps, reads, { ...reads, name: 'more-tests', needs: ['small-tests'] }],
    'a cargo test after a cargo build only': [{ ...built, run: ['cargo', 'build', '--locked', '-p', 'deep-hook', '-j', '4'] }, cargoStep],
    'a cargo test after a --no-run build of other options': [{ ...built, run: [...built.run, '--features', 'planted'] }, cargoStep],
    'a cargo test after a --no-run build at another tree': [{ ...built, at: 'main' }, cargoStep],
    'a cargo test before its --no-run build': [cargoStep, built],
  };
  const missed = Object.entries(cases).flatMap(([what, steps]) => {
    const ran = check(t, whole(steps));
    return ran.status === 2 && ran.refusals.length ? [] : [`${what}: ${ran.shown}`];
  });
  assert.deepEqual(missed, [], 'plans not refused by exit 2 and a REFUSED line');
});

test('#6405.46574b00 check refuses the proof lanes before and trace in a plan whose landing is false, and takes them in one whose landing is true', LIMIT, (t) => {
  const missed = [['before'], ['trace'], ['guard', 'trace']].flatMap((words) => {
    const steps = [deps, lane('proof-lane', ...words)];
    const landing = check(t, whole(steps)), early = check(t, whole(steps, { landing: false }));
    return [
      ...(landing.status === 0 ? [] : [`proof.mjs ${words.join(' ')} with landing true wasn't taken: ${landing.shown}`]),
      ...(early.status === 2 && early.refusals.length ? [] : [`proof.mjs ${words.join(' ')} with landing false wasn't refused: ${early.shown}`]),
    ];
  });
  assert.deepEqual(missed, []);
});
