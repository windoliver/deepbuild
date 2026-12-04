import { describe, expect, it } from 'vitest';
import { AC, RIGHT, TIMEOUT, checkGapFailures, failuresName, fixtureBytes, gapFailures, itemFailures, mustConvert, planted, prebuild, startInLimitFailures, stillBake, type PlantedName } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[2];
const FILE = 'hinge.urdf';
const JOINT = 'elbow';
const CHILD = 'upper';

function judged(convert: ReturnType<typeof planted>): string[] {
  const c = mustConvert(convert, fixtureBytes(FILE));
  return [...gapFailures(c.world), ...checkGapFailures(c.world), ...startInLimitFailures(c.world, stillBake(c.world)), ...itemFailures(c.document, c.world)];
}

describe(`${ID} the placed joint's anchors meet and its child link is drawn where its body is`, () => {
  it(`${ID} in the two-link document ${JOINT}'s two anchors meet within 1 mm, the check raises no physics.articulation_gap, the joint starts inside its limits and ${CHILD}'s item is drawn where its body is`, () => {
    const failures = judged(RIGHT);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  for (const [twin, name] of [['leaves_links_at_zero_pose', JOINT], ['leaves_item_at_zero_pose', CHILD]] as [PlantedName, string][]) {
    it(`${ID} (planted: ${twin}) a converter that ${twin.replaceAll('_', ' ')} fails, naming ${name}`, () => {
      const failures = judged(planted(twin));
      expect(failuresName(failures, name), failures.join('\n')).toBe(true);
    }, TIMEOUT);
  }
});
