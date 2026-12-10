import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judge, missing, runHeld, story } from './held.mjs';

const RUN = { timeout: 1_500_000 };

function prerequisites() {
  const lacking = missing();
  if (lacking.length) assert.fail(`BLOCKED: #3222.a59f91a3 can't run the harness without ${lacking.join('; ')}`);
}

test('#3222.a59f91a3 the harness records the wait of its own calls behind a canvas core the test holds busy', RUN, async () => {
  prerequisites();
  const run = await runHeld(false);
  const { judged, failures } = judge(run.rows, run.marks);
  assert.ok(judged.length > 0, `INCONCLUSIVE: #3222.a59f91a3 nothing was held for the harness: none of its calls reached the hub while a held call was in the canvas core and started only after it was answered. ${story(run)}`);
  assert.deepEqual(failures, [], `#3222.a59f91a3: the harness read less wait than the held core forced on its calls. ${story(run)}`);
});

test('#3222.a59f91a3 the planted harness that times each call from its start in the core fails the same check, naming the call', RUN, async () => {
  prerequisites();
  const run = await runHeld(true);
  const { judged, failures } = judge(run.rows, run.marks);
  assert.ok(judged.length > 0, `INCONCLUSIVE: #3222.a59f91a3 nothing was held for the planted harness: none of its calls reached the hub while a held call was in the canvas core and started only after it was answered. ${story(run)}`);
  assert.ok(failures.length > 0, `#3222.a59f91a3: the planted harness (--plant times-from-core-start) passed the check against a held core. ${story(run)}`);
  for (const { row } of judged) {
    assert.ok(failures.some((f) => f.includes(`session ${row.session}'s ${row.kind} call on document ${row.doc}`)), `#3222.a59f91a3: no failure names the planted harness's held call (session ${row.session}, ${row.kind}, document ${row.doc}): ${failures.join(' | ')}`);
  }
});
