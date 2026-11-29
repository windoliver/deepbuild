import assert from 'node:assert/strict';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { affected, evidence, fixture, plain, prints, sandbox, TEST, workspace } from './acceptance/2820/helpers.mjs';

const PLAIN = 'tests/fixture-spawn/plain.test.mjs';

test('a job whose process cannot be started is reported with its spawn error, and the run ends with its count line instead of crashing', TEST, async (t) => {
  const box = sandbox(t);
  const fx = fixture(box, { ...workspace(box, { 'fixture-a': prints('fixture-a') }), [PLAIN]: plain(PLAIN) });
  chmodSync(join(fx.cwd, 'scripts/lease'), 0o644);
  const run = await affected(box, fx, [PLAIN]);
  const all = evidence(run, box, fx);
  assert.doesNotMatch(run.stderr, /EBADF/, `the run crashed closing a job's log twice\n${all}`);
  assert.match(run.stdout, /spawn \S*scripts\/lease EACCES/, `the run did not report the spawn error\n${all}`);
  assert.match(run.stdout, /^\w+ affected: \d+ new, /m, `the run did not end with its count line\n${all}`);
  assert.notEqual(run.status, 0, all);
});
