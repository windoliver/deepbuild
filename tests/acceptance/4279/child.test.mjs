import assert from 'node:assert/strict';
import test from 'node:test';
import { affected, childFile, dump, expectIdleStop, expectRead, notedAs, sandbox, TEST, tree } from './helpers.mjs';

const CHILD = 'tests/fixture-4279-child.test.mjs';

test("#4279.7b8667ac a node file that leaves a child running and never unref'd is stopped with a record that names the child by the PID its fixture wrote", TEST, async (t) => {
  const box = sandbox(t);
  const run = await affected(box, tree(box, { [CHILD]: childFile(box) }), [CHILD]);
  expectIdleStop(box, run);
  const child = notedAs(box, 'child');
  assert.ok(child, `${CHILD} never noted its child, so this run proves nothing\n${dump(box, run)}`);
  expectRead(box, run, child.pid, `the child ${CHILD} started`);
});
