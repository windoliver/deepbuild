import { describe, it } from 'vitest';
import {
  AC, FLOOR_DARK, FLOOR_LIT, ROOMS, type JsonObject, type V3, atmosphereOf, bake, box, camera, channelsWithin, failsNaming, matte, none, only,
  physicalSky, probePointsOf, project, requireMetal, roomsDoc, runGpu, runLightJob, sessionDoc, shIrradiance, sun, useDir, useGpu, view3dCall,
  writeJson, zenithTransmittance, type GpuPlanted,
} from './helpers.ts';

const ID = AC[11];
const bin = useGpu();
const dir = useDir();
const DEFAULT: V3 = [0.936, 0.864, 0.759];
const HALF_OZONE: V3 = [0.931, 0.851, 0.758];

function zenithReading(planted?: GpuPlanted): V3 {
  const out = dir();
  const doc: JsonObject = sessionDoc('zenith', [96, 64], {
    cam: camera([0, 0.5, 0], [0, 0.5, 10], 60), sky: physicalSky(), ground_mat: matte(0.3),
    ground: box([200, 0.2, 200], [0, -0.1, 0], { material: 'ground_mat' }), sun: sun(100_000, [-90, 0, 0], { shadow: true }),
  });
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'zenith', doc), size: [96, 64], atmosphere: true })], planted);
  return atmosphereOf(only(reply!, 'the zenith sun'), 'the zenith sun').sun.transmittance;
}

describe(`${ID} the zenith transmittance and the grid against its reference`, () => {
  it(`${ID} at the default atmosphere the key sun's zenith transmittance from the ground is exp(−τ) per channel, about (0.936, 0.864, 0.759) within 1%, and a planted ozone of half the width reads about (0.931, 0.851, 0.758) and fails naming the green channel`, () => {
    requireMetal();
    const closed = zenithTransmittance();
    none(channelsWithin(closed, DEFAULT, 0.01, 'the closed form exp(−τ) of the default fields'), 'the reference against the issue\'s numbers');
    const got = zenithReading();
    none([...channelsWithin(got, closed, 0.01, 'the zenith transmittance against exp(−τ)'), ...channelsWithin(got, DEFAULT, 0.01, 'the zenith transmittance')], 'the default atmosphere');
    const planted = zenithReading('ozone_half_width');
    none(channelsWithin(planted, HALF_OZONE, 0.01, 'the planted ozone\'s reading'), '--planted ozone_half_width reads as the issue says');
    failsNaming(channelsWithin(planted, DEFAULT, 0.01, 'the zenith transmittance'), ['the green channel'], '--planted ozone_half_width');
  }, 1_800_000);

  it(`${ID} the baked grid matches its CPU reference within 3% at 10 lit floor points, and behind the wall it reads under 1% of the lit room's irradiance`, () => {
    requireMetal();
    const out = dir();
    const doc = writeJson(out, 'rooms', roomsDoc());
    const baked = bake(bin(), out, doc, 'grid');
    const points = [...FLOOR_LIT, ...FLOOR_DARK];
    const [reply] = runGpu(bin(), out, [view3dCall({
      doc, size: ROOMS.size, probes: true, probe_points: points.map((p) => project(ROOMS.cam, p)),
      assets: { [baked.grid.sha]: baked.grid.path }, bakes: { 'bake.rooms': { inputs: baked.inputs.key, grid: baked.grid.sha } },
    })]);
    const read = probePointsOf(only(reply!, 'the baked rooms'), 'the baked rooms');
    const lum = (e: V3): number => 0.2126 * e[0] + 0.7152 * e[1] + 0.0722 * e[2];
    const failures: string[] = [];
    if (read.length !== points.length) failures.push(`${read.length} probe points reported for ${points.length} asked`);
    let litMean = 0;
    FLOOR_LIT.forEach((p, i) => {
      const at: V3 = [p[0], 0.01, p[2]];
      const probe = Buffer.from(JSON.stringify({ cells: [1, 1, 1], bounds: { min: [at[0] - 0.005, at[1] - 0.005, at[2] - 0.005], max: [at[0] + 0.005, at[1] + 0.005, at[2] + 0.005] } }));
      const grid = runLightJob({ probe: 'reference', rays: 4096, bounces: 2, seed: 447 }, baked.inputs.scene, probe);
      const len = grid.readUInt32LE(0); const body = grid.subarray(4 + len);
      const sh = Array.from({ length: 12 }, (_, k) => body.readFloatLE(k * 4));
      const want = lum(shIrradiance(sh, [0, 1, 0]));
      litMean += want / FLOOR_LIT.length;
      const got = read[i]?.irradiance;
      if (!got) { failures.push(`lit floor point ${i}: no irradiance reported`); return; }
      if (!(Math.abs(lum(got) - want) <= 0.03 * want)) failures.push(`lit floor point ${i} at (${p.join(', ')}): the grid gives ${lum(got).toFixed(4)}, the CPU reference ${want.toFixed(4)}, off ${((Math.abs(lum(got) - want) / want) * 100).toFixed(2)}%`);
    });
    FLOOR_DARK.forEach((p, i) => {
      const got = read[FLOOR_LIT.length + i]?.irradiance;
      const v = got ? lum(got) : NaN;
      if (!(v < 0.01 * litMean)) failures.push(`floor point ${i} behind the wall at (${p.join(', ')}): ${v.toFixed(4)}, not under 1% of the lit room's ${litMean.toFixed(4)}`);
    });
    none(failures, 'the grid against its CPU reference');
  }, 1_800_000);
});
