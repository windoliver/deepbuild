import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, none, proof } from './helpers.ts';
import { judgeFacing, judgeUnknownAxis } from './judges.ts';

describe(`${AC[10]} a +X result is turned to +Z under a new root node with joints and clips as delivered; a rig or animate on a mesh with no recorded axis is BLOCKED`, () => {
  it(`${AC[10]} the mesh has one root node forward turning +X to +Z, every node, position, inverse bind matrix and channel as delivered, and made_by holds both axes`, async () => {
    const failures = await judgeFacing();
    proof('ac10-facing-right.json', failures);
    none(failures, 'the turned mesh');
  }, TIMEOUT);

  it(`${AC[10]} the planted gen-rotates-vertices turns the positions themselves`, async () => {
    const failures = await judgeFacing('gen-rotates-vertices');
    proof('ac10-facing-planted.json', failures);
    failsNaming(failures, /the positions of mesh body primitive 0 differ/, 'gen-rotates-vertices');
  }, TIMEOUT);

  it(`${AC[10]} rig and animate on a mesh with no recorded forward axis are BLOCKED by mesh.forward naming its SHA-256, with no call`, async () => {
    const failures = await judgeUnknownAxis();
    proof('ac10-axis-right.json', failures);
    none(failures, 'the unknown axis');
  }, TIMEOUT);

  it(`${AC[10]} the planted gen-forward-unchecked calls with the axis unknown`, async () => {
    const failures = await judgeUnknownAxis('gen-forward-unchecked');
    proof('ac10-axis-planted.json', failures);
    failsNaming(failures, /no recorded forward axis, (reached the provider|isn't BLOCKED)/, 'gen-forward-unchecked');
  }, TIMEOUT);
});
