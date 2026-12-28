import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eightInfluenceSkin } from './fixture.mjs';
import { eightInfluenceRefusalProblems, probeEntryFor } from './probe.mjs';

test('#1995.2ab6313b the refusal judge fails a JOINTS_0-only reader that admits the 8-influence file and passes a refusal naming WEIGHTS_1 and 8', () => {
  const plantedAdmission = { sha256: 'planted', importer: 'planted JOINTS_0 reader', code: undefined, errors: [], meshes: 1, skins: 1, probe: { mesh: { max_influences: 4 } } };
  const plantedProblems = eightInfluenceRefusalProblems(plantedAdmission);
  assert.ok(plantedProblems.some((problem) => problem.includes('admitted')), `the judge passed a JOINTS_0-only admission: ${plantedProblems.join(' | ')}`);
  const refusal = { sha256: 'control', code: 'influences_unread', path: '/meshes/0/primitives/0/attributes/WEIGHTS_1', what: 'WEIGHTS_1 gives vertex 0 8 influences', errors: ['WEIGHTS_1 gives vertex 0 8 influences'] };
  assert.deepEqual(eightInfluenceRefusalProblems(refusal), []);
});

test('#1995.2ab6313b the probe refuses a skinned file with 8 influences a vertex through JOINTS_1 and WEIGHTS_1, naming the attribute and the count 8', { timeout: 100 * 60_000 }, () => {
  const entry = probeEntryFor(eightInfluenceSkin(), 'eight-influences');
  const problems = eightInfluenceRefusalProblems(entry);
  assert.deepEqual(problems, []);
});
