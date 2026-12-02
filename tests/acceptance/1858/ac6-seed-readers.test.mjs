import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, shown } from './helpers.mjs';
import { drawnBreaks, drawnDocument, hashOfId, motionDocument, sceneDocument, sceneSeeds, staggerX } from './seeded.mjs';

const A = 'brook-north';
const B = 'brook-south';

test(`${AC.ac6} two documents with no seed and different IDs give different drawn-line breaks`, { timeout: 3_600_000 }, () => {
  const a = drawnBreaks(drawnDocument(A));
  const b = drawnBreaks(drawnDocument(B));
  assert.ok(a.length > 2 && b.length > 2, `the line breaks into runs in both documents: ${a.length} and ${b.length} runs`);
  assert.notDeepEqual(a, b, `the documents ${A} and ${B}, with no seed, break the same line at the same places, first runs ${shown(a.slice(0, 3))}`);
});

test(`${AC.ac6} drawn marks, scene3d and the motion module read one seed for a document with no seed, hash(id), the seed the motion module reads today`, { timeout: 3_600_000 }, () => {
  for (const id of [A, B]) {
    const seed = hashOfId(id);
    const solids = sceneSeeds(sceneDocument(id));
    assert.ok(solids.block !== undefined, `scene3d evaluated the block with its material operator: ${shown(solids)}`);
    assert.equal(solids.block, seed.toString(), `scene3d reads the seed of ${id}, which has none, as ${solids.block}, not hash(id) = ${seed}`);
    assert.deepEqual(drawnBreaks(drawnDocument(id)), drawnBreaks(drawnDocument(id), seed), `drawn marks break ${id}'s line with no seed as with seed hash(id) = ${seed}`);
    assert.notDeepEqual(staggerX(motionDocument(id), seed), staggerX(motionDocument(id), 7n), `the motion module's seeded stagger moves with the seed`);
    assert.deepEqual(staggerX(motionDocument(id)), staggerX(motionDocument(id), seed), `the motion module staggers ${id} with no seed as with seed hash(id) = ${seed}`);
  }
});
