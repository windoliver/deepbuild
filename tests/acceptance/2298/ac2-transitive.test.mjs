import assert from 'node:assert/strict';
import test from 'node:test';
import { shippedScripts } from './helpers.mjs';
import { judgeTransitive, shown } from './judges.mjs';

test('#2298.60dc3cf1 AC2: a GPL crate two levels below a crate the rules list fails the license reading, which names it and the chain that pulls it in', () => {
  const { reading, problems } = judgeTransitive(shippedScripts);
  assert.match(reading.output, /^PASS deps: /m, 'the deps check of the repo rules passes the fixture workspace, so the crate two levels above the GPL crate is one the rules list');
  assert.ok(problems.length === 0, shown(problems));
});
