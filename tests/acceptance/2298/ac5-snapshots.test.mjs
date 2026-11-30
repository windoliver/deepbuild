import assert from 'node:assert/strict';
import test from 'node:test';
import { sameCommand } from './helpers.mjs';
import { judgeSnapshots, shippedStep, shown } from './judges.mjs';

test('#2298.69c686df AC5: as the release preflight runs it, the advisories step reads BLOCKED, naming the row, when a snapshot is absent from the cache, and BLOCKED, naming the date, when a snapshot was committed 15 days before the run; at 14 days it runs; and no check of the local preflight runs it', () => {
  const step = shippedStep();
  const problems = judgeSnapshots(step);
  assert.ok(problems.length === 0, shown(problems));
  const local = step.lanes.checks.filter(({ name, commands }) => name === 'advisories' || commands.some((command) => step.commands.some((own) => sameCommand(own, command))));
  assert.deepEqual(local.map(({ name }) => name), [], 'a check of the local preflight runs the advisories step');
});
