import { describe, expect, it } from 'vitest';
import { LEVEL, ROUNDED_CRATE, assetScene, fromAsset, staticWorld } from './fixtures.ts';
import { AC, TIMEOUT, agreeCall, agreeFailsNaming, agreePasses, agreedOf, builtOf, builtShape, builtShapesCall, physicsOn, prebuild, v3s } from './helpers.ts';

prebuild();

const level = () => assetScene([LEVEL], { level_w: staticWorld({ floor: { kind: 'mesh', from: fromAsset(LEVEL, 'floor') } }) });
const crate = () => assetScene([ROUNDED_CRATE], { crate_w: staticWorld({ crate: { kind: 'convex', from: fromAsset(ROUNDED_CRATE, 'crate') } }) });

describe(`${AC[3]} physics.agree casts ray grids against a glTF level's floor and a crate's hull, and catches a floor built from the second level of detail`, () => {
  it(`${AC[3]} mesh {from: {asset, part: "floor"}} is the floor's triangles and passes physics.agree's 64 × 64 grid down and four slanted grids within 1 mm`, () => {
    const s = level();
    const [built, agreed] = physicsOn([builtShapesCall(s), agreeCall(s, ['floor'])]);
    const floor = builtShape(builtOf(built, 'the level'), 'floor', 'mesh', 'the level');
    expect(v3s(floor['triangles'], 'the floor\'s triangles').length, 'the built floor holds the floor part\'s triangles').toBe(LEVEL.parts['floor']!.triangles.length);
    agreePasses(agreedOf(agreed, 'the level\'s floor'), 'the level\'s floor');
  }, TIMEOUT);

  it(`${AC[3]} convex {from} over a crate is at most 64 points and every collided hit comes at or before the drawn hit, within the hull's distance`, () => {
    const s = crate();
    const [built, agreed] = physicsOn([builtShapesCall(s), agreeCall(s, ['crate'])]);
    const hull = builtShape(builtOf(built, 'the crate'), 'crate', 'convex', 'the crate');
    expect(v3s(hull['points'], 'the crate hull\'s points').length, 'the crate\'s hull holds at most 64 points').toBeLessThanOrEqual(64);
    expect(typeof hull['distance'], 'the crate\'s hull states its distance').toBe('number');
    agreePasses(agreedOf(agreed, 'the crate\'s hull'), 'the crate\'s hull');
  }, TIMEOUT);

  it(`${AC[3]} a planted floor built from the asset's second level of detail (part_from_lod1) fails physics.agree, naming the ray and the gap`, () => {
    const [agreed] = physicsOn([agreeCall(level(), ['floor'])], 'part_from_lod1');
    agreeFailsNaming(agreedOf(agreed, 'the floor built from LOD1'), 'floor', 'the floor built from LOD1');
  }, TIMEOUT);
});
