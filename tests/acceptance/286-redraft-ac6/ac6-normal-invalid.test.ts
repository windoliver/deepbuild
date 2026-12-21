import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failsNaming, none, requireMetal, useBin, useDir } from '../526/gpu/helpers.ts';
import { STILL_ARM, steppedArm } from './arm.ts';
import {
  ID, TIMEOUT, WANTED_NOTICES, auditFailures, checkedFailures, drawBendingArms, drawnFailures, invalidNormalOperator, physicsHashes, raisedNotices,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();

describe(`${ID} an invalid vertex normal`, () => {
  it(`${ID} a vertex_normal of zero and one of NaN each keep that vertex's own normal while the others lean, and raise operator.normal_invalid once per operator at each of 4 times, naming the first such vertex`, () => {
    requireMetal();
    const frames = drawBendingArms(gpu(), dir());
    none(drawnFailures(frames), 'the arms drawn');
    expect(frames.map(raisedNotices), 'each frame holds one operator.normal_invalid per operator').toEqual(frames.map(() => WANTED_NOTICES));
  }, TIMEOUT);

  it(`${ID} the evaluated vertices, the geometry audit and physics read the arms as if they had no vertex steps`, () => {
    requireMetal();
    const out = dir();
    none(checkedFailures(drawBendingArms(gpu(), out)), 'the arms evaluated for checks');
    none(auditFailures(show(), join(out, 'audit'), invalidNormalOperator), 'the geometry audit');
    const without = physicsHashes(show(), join(out, 'without'), STILL_ARM.glb, null);
    expect(physicsHashes(show(), join(out, 'moved'), steppedArm([]).glb, null), 'physics reads arms whose file holds the moved vertices differently').not.toEqual(without);
    expect(physicsHashes(show(), join(out, 'stepped'), STILL_ARM.glb, invalidNormalOperator), 'physics bakes the arms as it bakes them without the operators').toEqual(without);
  }, TIMEOUT);

  it(`${ID} the planted program that writes the zero normal fails, naming the item and the vertex`, () => {
    requireMetal();
    failsNaming(drawnFailures(drawBendingArms(gpu(), dir(), 'normal_invalid_written')), ['zero_arm vertex 6: the drawn normal'], 'normal_invalid_written');
  }, TIMEOUT);
});
