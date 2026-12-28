import { describe, it } from 'vitest';
import { LEVEL, assetScene, fromAsset, staticWorld } from '../927/fixtures.ts';
import { AC, TIMEOUT, agreeCall, agreeFailsNaming, agreedOf } from '../927/helpers.ts';
import { envPlantsOn, prebuildWithEnvPlants } from './env-plants.ts';

prebuildWithEnvPlants();

const level = () => assetScene([LEVEL], { level_w: staticWorld({ floor: { kind: 'mesh', from: fromAsset(LEVEL, 'floor') } }) });

describe(`${AC[3]} physics.agree casts ray grids against a glTF level's floor and a crate's hull, and catches a floor built from the second level of detail (redraft 5297)`, () => {
  it(`${AC[3]} a planted floor built from the asset's second level of detail (part_from_lod1) fails physics.agree, naming the ray and the gap (redraft 5297)`, () => {
    const [agreed] = envPlantsOn([agreeCall(level(), ['floor'])], 'part_from_lod1');
    agreeFailsNaming(agreedOf(agreed, 'the floor built from LOD1'), 'floor', 'the floor built from LOD1');
  }, TIMEOUT);
});
