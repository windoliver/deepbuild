import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { aloneReasons } from '../../../scripts/lanes.mjs';

const PROBE = 'tests/acceptance/125/probe/';

test('#5382.06d9535a #125\'s probe/ lane file gives a why whose first words lanes.mjs reads as the folder\'s alone reason: binary, timing or shared: <resource>', () => {
  const { why } = JSON.parse(readFileSync(new URL(`../../../${PROBE}lane.json`, import.meta.url), 'utf8'));
  const reason = aloneReasons[PROBE];
  assert.match(reason ?? '', /^(?:binary|timing|shared: \S.*)$/, `lanes.mjs reads the reason ${JSON.stringify(reason)} for ${PROBE}, whose lane file's why is ${JSON.stringify(why)}`);
  assert.ok(why.startsWith(reason), `the reason ${JSON.stringify(reason)} lanes.mjs gives ${PROBE} is not the first words of its lane file's why, ${JSON.stringify(why)}`);
});
