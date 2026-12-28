import assert from 'node:assert/strict';
import test from 'node:test';
import { AC1, keptPersonFirst, rowProblems, rowsOf, scenarioOf, script, simulateHere, TWELVE } from './scheduler.mjs';

test(`${AC1} simulate on each of the twelve scripts of docs/spikes/3539/scripts gives the rows of its kept person-first output, place for place`, async () => {
  const simulate = await simulateHere();
  const problems = [];
  for (const name of TWELVE) {
    const { sha, script: s } = script(name);
    const { kept } = keptPersonFirst(name, sha);
    problems.push(...rowProblems(name, rowsOf(simulate(scenarioOf(s))), kept));
  }
  console.log(`${AC1}: ${TWELVE.length} scripts read; ${problems.length} problems`);
  assert.deepEqual(problems, [], `simulate's rows differ from the kept person-first outputs:\n${problems.join('\n')}`);
});
