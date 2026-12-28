import assert from 'node:assert/strict';
import test from 'node:test';
import { judgeLimit } from '../../../scripts/benchmark.mjs';
import { CRITERIA, FIT, OVER, WITHIN, fiveLoads, runLoadsLint, scratchSuite } from './helpers.mjs';

const twoCoresIdle = () => [2000, 2000, 2000, 2000, 2000];
const judge = (runs, loads, idle) => judgeLimit({ limit: 100, runs, fingerprint: FIT, loads, idle });

test(`${CRITERIA.judge} five runs within the limit with two cores idle each read PASS, and five over it by more than the margin read FAIL, whatever load is given`, () => {
  for (const load of [0.5, 200]) {
    assert.equal(judge(WITHIN, fiveLoads(load), twoCoresIdle()).status, 'PASS', `within the limit beside a load of ${load}`);
    assert.equal(judge(OVER, fiveLoads(load), twoCoresIdle()).status, 'FAIL', `over the limit beside a load of ${load}`);
  }
});

test(`${CRITERIA.judge} one run with idle under one core reads INCONCLUSIVE, naming the run and its idle`, () => {
  const idle = twoCoresIdle();
  idle[2] = 800;
  for (const runs of [WITHIN, OVER]) {
    const verdict = judge(runs, fiveLoads(0.5), idle);
    assert.equal(verdict.status, 'INCONCLUSIVE');
    assert.match(verdict.reason, /\brun 3\b/);
    assert.match(verdict.reason, /\b800\b|\b0\.8\b/);
  }
});

test(`${CRITERIA.judge} a call that gives no idle reads INCONCLUSIVE`, () => {
  for (const runs of [WITHIN, OVER]) {
    const withoutIdle = { limit: 100, runs, fingerprint: FIT, loads: fiveLoads(0.5) };
    assert.equal(judgeLimit({ ...withoutIdle }).status, 'INCONCLUSIVE');
  }
});

test(`${CRITERIA.judge} the loads lint fails a judgeLimit call that gives loads and no idle, naming its file and line, and passes one that gives both`, (t) => {
  const failing = runLoadsLint(scratchSuite(t, { 'no-idle.test.mjs': 'no-idle.mjs.txt' }));
  assert.equal(failing.status, 1, failing.shown);
  assert.ok(failing.lines.some((line) => line.startsWith('FAIL loads: tests/acceptance/9609/no-idle.test.mjs:4:') && /\bidle\b/.test(line)), failing.shown);
  const passing = runLoadsLint(scratchSuite(t, { 'with-idle.test.mjs': 'with-idle.mjs.txt' }));
  assert.equal(passing.status, 0, passing.shown);
  assert.ok(passing.lines.includes('PASS loads'), passing.shown);
});
