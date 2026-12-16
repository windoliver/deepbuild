import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ID, builtProbe, mergeBase, probeReading } from './helpers.mjs';
import { runFolder, suiteEdits } from './suites.mjs';

const TIMEOUT = 6 * 3_600_000;
const SUITES = ['420', '420-redraft-5544', '423', '425', '2142'];
const DROPS_NORMALIZED = 'quantized_unnormalized';
const FLIPS_TANGENT_SIGN = 'tangent_sign_flipped';

describe(`${ID[3]} the #420, #423, #425 and #2142 suites pass unchanged`, () => {
  for (const n of SUITES) {
    const folder = `tests/acceptance/${n}`;
    test(`${ID[3]} ${folder}/ is the merge base's byte for byte, no file added or gone, and every test the lanes run from it passes`, () => {
      const base = mergeBase();
      const changed = suiteEdits(folder, base);
      assert.deepEqual(changed, [], `FAIL: ${folder} is not unchanged from the merge base ${base.slice(0, 12)}: ${changed.join('; ')}`);
      const run = runFolder(folder);
      console.log(`${folder} at ${base.slice(0, 12)}: ${run.passed} passed, ${run.failed.length} failed, ${run.blocked.length} blocked, ${run.inconclusive.length} not judged here, in ${run.ran.length} files; by hand only, not run: ${run.byHand.join(', ') || 'none'}`);
      assert.deepEqual(run.failed, [], `FAIL: ${folder} does not pass:\n  ${run.failed.join('\n  ')}`);
      assert.deepEqual(run.blocked, [], `BLOCKED: ${folder}'s tests that could not run:\n  ${run.blocked.join('\n  ')}`);
      assert.deepEqual(run.ran, run.expected, `BLOCKED: ${folder}'s run reported other files than the ones the lanes run`);
      assert.deepEqual(run.inconclusive, [], `INCONCLUSIVE: ${folder}'s tests this machine can't judge, so this is no pass:\n  ${run.inconclusive.join('\n  ')}`);
      assert.ok(run.passed > 0, `INCONCLUSIVE: no test of ${folder} ran`);
    }, { timeout: TIMEOUT });
  }
});

describe(`${ID[3]} the loader's normalized-integer accessor and tangent-sign reads, and the planted loaders that break them`, () => {
  let probe;
  before(() => { probe = builtProbe('change'); }, { timeout: TIMEOUT });

  test(`${ID[3]} gltf::mesh reads a normalized unsigned-short TEXCOORD_0 as fractions of 65,535 and each TANGENT row with the bitangent sign the file holds`, () => {
    const check = probeReading(probe, ['check']);
    assert.deepEqual(check.faults, [], `FAIL: the loader misreads the quad:\n  ${check.faults.join('\n  ')}`);
  }, { timeout: TIMEOUT });

  test(`${ID[3]} planted ${DROPS_NORMALIZED}: a loader that drops normalized integer scaling fails the TEXCOORD_0 read`, () => {
    const check = probeReading(probe, ['check', DROPS_NORMALIZED]);
    assert.equal(check.listed, true, `${DROPS_NORMALIZED} is not in gltf::PLANTED`);
    assert.ok(check.faults.some((f) => f.startsWith('uv0 reads')), `FAIL: the loader planted ${DROPS_NORMALIZED} still reads the normalized TEXCOORD_0 as the file holds it: ${JSON.stringify(check.faults)}`);
  }, { timeout: TIMEOUT });

  test(`${ID[3]} planted ${FLIPS_TANGENT_SIGN}: a loader that flips each tangent's bitangent sign fails the TANGENT read`, () => {
    const check = probeReading(probe, ['check', FLIPS_TANGENT_SIGN]);
    assert.equal(check.listed, true, `${FLIPS_TANGENT_SIGN} is not in gltf::PLANTED`);
    assert.ok(check.faults.some((f) => f.startsWith('tangents read')), `FAIL: the loader planted ${FLIPS_TANGENT_SIGN} still reads each TANGENT's bitangent sign as the file holds it: ${JSON.stringify(check.faults)}`);
  }, { timeout: TIMEOUT });
});
