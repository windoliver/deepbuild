import assert from 'node:assert/strict';
import test from 'node:test';
import { judge, runHeld } from './held.mjs';

const BOUND = { timeout: 1_500_000 };

test('#3222.a59f91a3 the harness records the wait of its calls that a core held busy by the test kept waiting', BOUND, async () => {
  const run = await runHeld(false);
  const verdict = judge(run.record, run.marks);
  if (verdict.verdict !== 'PASS') assert.fail(`#3222.a59f91a3 the right harness must pass: ${verdict.message}\nThe test's hold calls answered:\n${run.holdAnswers}`);
  for (const h of verdict.held) assert.ok(h.recorded > 0, `#3222.a59f91a3 session ${h.session}'s ${h.kind} call on ${h.doc} was held, yet its recorded wait is ${h.recorded}`);
});

test('#3222.a59f91a3 the planted harness that times each call from its start in the core fails against a core held busy by the test, naming the call', BOUND, async () => {
  const run = await runHeld(true);
  const verdict = judge(run.record, run.marks);
  if (verdict.verdict === 'INCONCLUSIVE' || verdict.verdict === 'BLOCKED') assert.fail(`#3222.a59f91a3 the planted run can't be judged: ${verdict.message}\nThe test's hold calls answered:\n${run.holdAnswers}`);
  assert.equal(verdict.verdict, 'FAIL', `#3222.a59f91a3 the check passed the planted harness, which reads no wait: ${verdict.message}`);
  for (const h of verdict.held) {
    for (const part of [`session ${h.session}`, `its ${h.kind} call`, `document ${h.doc}`]) {
      assert.ok(verdict.message.includes(part), `#3222.a59f91a3 the failure doesn't name ${part} for the held call: ${verdict.message}`);
    }
  }
});
