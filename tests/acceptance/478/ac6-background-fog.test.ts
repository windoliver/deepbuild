import { describe, it } from 'vitest';
import {
  AC, FROXELS, type JsonObject, camera, failsNaming, matte, box, none, plainSky, refusalNames, requireMetal, runGpu, sessionDoc, shown, sun, toward, useDir, useGpu,
  view3dCall, writeJson, type GpuPlanted,
} from './helpers.ts';

const ID = AC[6];
const bin = useGpu();
const dir = useDir();
const SIZE: [number, number] = [160, 100];
const SKY = 'dusk_sky';

function skyDoc(fog: string | number[]): JsonObject {
  return sessionDoc(`froxels-fog-${typeof fog === 'string' ? fog : 'color'}`, SIZE, {
    cam: camera([0, 1.7, -8], [0, 1, 10], 55),
    [SKY]: plainSky({ top: [0.3, 0.4, 0.6, 1], low: [0.6, 0.6, 0.6, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.2, 0.2, 0.2], fog, fog_density: 0.02, fog_curve: 'exp', froxels: FROXELS }),
    stone: matte(0.5), ground: box([100, 0.2, 100], [0, -0.1, 0], { material: 'stone' }), block: box([2, 2, 2], [0, 1, 6], { material: 'stone' }),
    sun: sun(50_000, toward(30), { shadow: true }),
  });
}

function backgroundFogFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const [background, colored] = runGpu(bin(), out, [
    view3dCall({ doc: writeJson(out, 'background', skyDoc('background')), size: SIZE }),
    view3dCall({ doc: writeJson(out, 'colored', skyDoc([0.5, 0.5, 0.5])), size: SIZE }),
  ], planted);
  const failures: string[] = [];
  if (typeof background!['code'] !== 'string' || background!['code'] === 'unsupported_platform') failures.push(`the sky ${SKY} with froxels and fog: background checks, not refused: ${shown(background).slice(0, 300)}`);
  else if (!refusalNames(background!, SKY)) failures.push(`the refusal of froxels with fog: background doesn't name the sky ${SKY}: ${shown(background)}`);
  if (colored!['code'] !== undefined) failures.push(`the sky ${SKY} with froxels and fog: color is refused: ${shown(colored)}`);
  return failures;
}

describe(`${ID} background fog under the froxel grid`, () => {
  it(`${ID} a sky with froxels and fog: background is refused at check naming the sky, the same sky with fog: color checks, and a planted check that lets background fog through fails naming the sky`, () => {
    requireMetal();
    none(backgroundFogFailures(), 'the check of background fog under the grid');
    failsNaming(backgroundFogFailures('froxels_take_background_fog'), [SKY], '--planted froxels_take_background_fog');
  }, 1_800_000);
});
