import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { buildWorkspaces, CHECKOUT, childEnv, HOURS, onReferenceMac, PLATFORM, REFERENCE_MAC, run, sandbox, SPARK, step, summary, unrun } from './helpers.mjs';

const COMMAND = ['--test', '--test-concurrency=2', 'tests/acceptance/1334/*.test.mjs'];
const CASES = 10;

async function built(box) {
  await buildWorkspaces(box);
  await step(box, ['cargo', 'build', '--locked', '-p', 'deep-hook'], 'cargo build --locked -p deep-hook');
}

test('#1121.2c3ed7a4 node --test --test-concurrency=2 \'tests/acceptance/1334/*.test.mjs\' passes on main, 10 of 10, on the reference Mac', HOURS, async (t) => {
  if (!onReferenceMac()) return t.skip(unrun(REFERENCE_MAC));
  const box = sandbox(t);
  await built(box);
  const ran = await run([process.execPath, ...COMMAND], { cwd: CHECKOUT, env: childEnv(box), box, merge: true });
  const counts = summary(ran.stdout);
  const tail = ran.stdout.slice(-6000);
  assert.equal(counts.tests, CASES, `the suite reports ${CASES} tests on ${PLATFORM}: ${JSON.stringify(counts)}\n${tail}`);
  assert.deepEqual({ pass: counts.pass, fail: counts.fail, cancelled: counts.cancelled, skipped: counts.skipped, todo: counts.todo }, { pass: CASES, fail: 0, cancelled: 0, skipped: 0, todo: 0 }, `all ${CASES} pass; a skipped, todo, cancelled or failed case is no pass:\n${tail}`);
  assert.equal(ran.status, 0, `the command exits 0:\n${tail}`);
});

test('#1121.5414dc3f on Linux each case of tests/acceptance/1334 passes or reads INCONCLUSIVE by its own message, and none fails in setup', HOURS, async (t) => {
  if (process.platform !== 'linux') return t.skip(unrun(SPARK));
  const box = sandbox(t);
  await built(box);
  const file = join(box.dir, 'cases.jsonl');
  const reporter = join(CHECKOUT, 'tests/acceptance/1121-folded/cases.mjs');
  const ran = await run([process.execPath, ...COMMAND.slice(0, 2), '--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${reporter}`, `--test-reporter-destination=${file}`, COMMAND[2]], { cwd: CHECKOUT, env: childEnv(box), box, merge: true });
  const tail = ran.stdout.slice(-6000);
  assert.ok(existsSync(file), `the run wrote its cases (exit ${ran.status}):\n${tail}`);
  const cases = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const shown = (list) => list.map((one) => `${one.state}${one.skip ? ` (skip: ${one.skip})` : ''} ${one.file ?? ''} › ${one.name}${one.failureType ? ` [${one.failureType}]` : ''}: ${one.message.split('\n')[0]}`).join('\n');
  assert.equal(cases.length, CASES, `the suite reports its ${CASES} cases on ${PLATFORM}:\n${shown(cases)}\n${tail}`);
  const inconclusive = (text) => typeof text === 'string' && text.startsWith('INCONCLUSIVE');
  const fine = (one) => (one.state === 'pass' && !one.todo && (one.skip === false || inconclusive(one.skip)))
    || (one.state === 'fail' && one.failureType !== 'hookFailed' && inconclusive(one.message));
  assert.deepEqual(shown(cases.filter((one) => !fine(one))).split('\n').filter(Boolean), [], `each case passes or reads INCONCLUSIVE by its own message, and none fails in setup:\n${shown(cases)}`);
});
