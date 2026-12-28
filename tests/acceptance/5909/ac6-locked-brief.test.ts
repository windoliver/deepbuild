import { expect, test } from 'vitest';
import { AC, HELD_OUT_SEED, LOCKED_RUNS, TIMEOUT, bandPlaytest, openHub, runCheck, scriptedReplica, shown } from './helpers.ts';
import { playtestSpec } from '../555/helpers.ts';

const everyRunReaches = { bots: [{ policy: { pick: { arrow: { from: [1, 2, 3, 4], every: 0.25 } } } }] };

test(`${AC[6]} twin: an agent's held_out: 0 on a locked brief is refused before any run, naming the field`, async () => {
  const replica = scriptedReplica(() => true);
  const hub = await openHub(replica.pool);
  const locked = bandPlaytest(everyRunReaches);

  const patched = await runCheck(hub, { ...playtestSpec({ ...locked, held_out: 0 }), brief: { play: locked } }, HELD_OUT_SEED);
  expect(patched.outcome, `the patched playtest doesn't pass: ${shown(patched)}`).not.toBe('passed');
  expect(patched.failures.map((f) => f.message).join('\n'), 'the refusal names the field the patch set').toMatch(/INVALID:.*\bheld_out\b/);
  expect(patched.testsRun, 'the refusal counts no run').toBe(0);
  expect(replica.calls, 'the refusal comes before any run').toHaveLength(0);
}, TIMEOUT);

test(`${AC[6]} held_out: 0 in the brief itself plays the locked runs alone`, async () => {
  const replica = scriptedReplica(() => true);
  const hub = await openHub(replica.pool);
  const locked = bandPlaytest({ ...everyRunReaches, held_out: 0 });

  const r = await runCheck(hub, { ...playtestSpec(locked), brief: { play: locked } }, HELD_OUT_SEED);
  expect(r.outcome, `the brief's own held_out: 0 is allowed: ${shown(r)}`).toBe('passed');
  expect(r.runs).toHaveLength(LOCKED_RUNS);
  expect(r.held_out, 'no held-out run is played').toEqual([]);
}, TIMEOUT);
