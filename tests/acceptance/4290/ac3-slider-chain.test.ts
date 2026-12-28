import { describe, expect, it } from 'vitest';
import { AC, DEG_TOLERANCE, RIGHT, SLIDE_TOLERANCE, TIMEOUT, checkGapFailures, failuresName, fixtureBytes, gapFailures, mustConvert, placedJointFailures, planted, prebuild, stillBake, type PlantedName } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[3];
const SLIDE = { file: 'slide.urdf', joint: 'slide', at: 0.02 } as const;
const CHAIN = { file: 'chain.urdf', first: 'shoulder', second: 'elbow', at: -4.0 } as const;

function slideFailures(convert: ReturnType<typeof planted>): string[] {
  const c = mustConvert(convert, fixtureBytes(SLIDE.file));
  return placedJointFailures(c, stillBake(c.world), SLIDE.joint, SLIDE.at, SLIDE_TOLERANCE, 'm');
}

function chainFailures(convert: ReturnType<typeof planted>): string[] {
  const c = mustConvert(convert, fixtureBytes(CHAIN.file));
  const gaps = [...gapFailures(c.world), ...checkGapFailures(c.world)];
  if (gaps.length) return gaps;
  const baked = stillBake(c.world);
  const second = baked.start[CHAIN.second];
  return [
    ...placedJointFailures(c, baked, CHAIN.first, CHAIN.at, DEG_TOLERANCE, '°'),
    ...(second !== undefined && Math.abs(second) <= DEG_TOLERANCE ? [] : [`${CHAIN.second}: its joint_coordinate at step 0 reads ${String(second)}°, not 0°`]),
  ];
}

describe(`${ID} a slider is placed in its range, and the links below a placed joint are carried with it`, () => {
  it(`${ID} a prismatic joint with lower 0.02 and upper 0.10 is placed at 0.02 m, its report row in metres`, () => {
    const failures = slideFailures(RIGHT);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} in a three-link chain whose first joint is placed at -4.00° the second and third links are carried with it: each joint's anchors meet within 1 mm`, () => {
    const failures = chainFailures(RIGHT);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: places_at_far_end) a converter that places each joint at the end of its range farthest from 0 fails, naming the slider and the chain's first joint`, () => {
    const slide = slideFailures(planted('places_at_far_end'));
    const chain = chainFailures(planted('places_at_far_end'));
    expect([failuresName(slide, SLIDE.joint), failuresName(chain, CHAIN.first)], [...slide, ...chain].join('\n')).toEqual([true, true]);
  }, TIMEOUT);

  it(`${ID} (planted: leaves_lower_links_behind) a converter that turns the placed joint's child and leaves the links below it at their 0 pose fails, naming the second joint's gap`, () => {
    const twin: PlantedName = 'leaves_lower_links_behind';
    const failures = chainFailures(planted(twin));
    expect(failuresName(failures, CHAIN.second), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
