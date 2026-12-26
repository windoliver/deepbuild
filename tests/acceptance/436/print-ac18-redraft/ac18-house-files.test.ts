import { it } from 'vitest';
import { useBuild } from '../../1938/helpers.ts';
import type { World } from '../../1986/helpers.ts';
import {
  AC18, TIMEOUT, assumedFrame, binaryLittleEndianPlyWithVertexColors, convertedBackIn, expectSourceHashes, exportHouse, objWithItsMtlAndBaseColorMap, worldHolding,
  type HouseExport,
} from './helpers.ts';

const show = useBuild();
let house: HouseExport | undefined;
let world: Promise<World> | undefined;
const exported = (): HouseExport => (house ??= exportHouse(show()));
const holdingTheFiles = (): Promise<World> => (world ??= worldHolding(exported()));

it(`${AC18}: the house's OBJ with its MTL and base color map converts back in through #439 with house.glb's position, normal, uv0 and color hashes`, async () => {
  const { obj, side } = objWithItsMtlAndBaseColorMap(exported());
  const frame = assumedFrame(exported().receipt, 'obj');
  const converted = await convertedBackIn(await holdingTheFiles(), 'obj', obj, side, frame);
  expectSourceHashes(exported().source, converted, 'house.obj');
}, TIMEOUT);

it(`${AC18}: the house's binary little-endian PLY with vertex colors converts back in through #439 with house.glb's position, normal, uv0 and color hashes`, async () => {
  const ply = binaryLittleEndianPlyWithVertexColors(exported());
  const frame = assumedFrame(exported().receipt, 'ply');
  const converted = await convertedBackIn(await holdingTheFiles(), 'ply', ply, [], frame);
  expectSourceHashes(exported().source, converted, 'house.ply');
}, TIMEOUT);
