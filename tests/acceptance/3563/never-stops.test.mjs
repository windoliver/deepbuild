import assert from 'node:assert/strict';
import test from 'node:test';
import { AC2, firstDifference, mergeBase, NEVER_STOPS, scenarioOf, script, simulateAtMergeBase, simulateHere } from './scheduler.mjs';

test(`${AC2} simulate on docs/spikes/3539/scripts/never-stops.json gives the trace the merge base gives`, async () => {
  const { path, script: s } = script(NEVER_STOPS);
  const base = mergeBase();
  const [here, atBase] = [await simulateHere(), await simulateAtMergeBase()];
  const trace = JSON.parse(JSON.stringify(here(scenarioOf(s))));
  const baseTrace = JSON.parse(JSON.stringify(atBase(scenarioOf(s))));
  const difference = firstDifference(trace, baseTrace);
  console.log(`${AC2}: ${path} at the merge base ${base.slice(0, 9)}: ${baseTrace.runs.length} runs, here ${trace.runs.length}; ${difference ?? 'the same trace'}`);
  assert.equal(difference, null, `${path}, in which the person's session never stops, must give the trace the merge base ${base.slice(0, 9)} gives; the first difference: ${difference}`);
});
