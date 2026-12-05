import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AC, FLOOR_DARK, FLOOR_LIT, ROOMS, type GpuPlanted, type V3, atmosphereOf, bake, camera, channelsWithin, failsNaming, gridIrradiance,
  none, only, physicalSky, probePointsOf, project, readGrid, requireMetal, roomsDoc, runGpu, sessionDoc, sun, toward, useDir, useGpu,
  view3dCall, writeJson, zenithTransmittance,
} from '../447/helpers.ts';

const ISSUE_HALF_WIDTH: V3 = [0.931, 0.851, 0.758];
const SKY_SIZE: [number, number] = [160, 96];

const gpu = useGpu();
const dir = useDir();

function zenithSunTransmittance(planted?: GpuPlanted): V3 {
  requireMetal();
  const doc = sessionDoc('zenith', SKY_SIZE, {
    cam: camera([0, 1.7, 0], [0, 1.7, -10], 60),
    sky: physicalSky(),
    sun: sun(100_000, toward(90)),
  });
  const path = writeJson(dir(), 'zenith', doc);
  const [reply] = runGpu(gpu(), dir(), [view3dCall({ doc: path, size: SKY_SIZE, atmosphere: true })], planted);
  return atmosphereOf(only(reply!, 'the zenith sun'), 'the zenith sun').sun.transmittance;
}

function judgeZenith(got: V3): string[] {
  return channelsWithin(got, zenithTransmittance(), 0.01, 'the key sun\'s zenith transmittance against exp(−τ)');
}

const within = (got: number, want: number, tol: number): boolean => Math.abs(got - want) <= tol * Math.abs(want);

describe('#447 criterion 11, blind redraft', () => {
  it(`${AC[11]} the zenith sun's transmittance is exp(−τ) per channel within 1%, and the baked grid as shaded matches its CPU evaluation within 3% at 10 lit floor points with under 1% of the lit room's irradiance behind the wall`, () => {
    none(judgeZenith(zenithSunTransmittance()), 'the default atmosphere\'s zenith transmittance');

    const docPath = writeJson(dir(), 'rooms', roomsDoc());
    const baked = bake(gpu(), dir(), docPath, 'grid');
    const grid = readGrid(readFileSync(baked.grid.path));
    const targets = [...FLOOR_LIT, ...FLOOR_DARK];
    const [reply] = runGpu(gpu(), dir(), [view3dCall({
      doc: docPath, size: ROOMS.size, probes: true,
      probe_points: targets.map((p) => project(ROOMS.cam, p)),
      bakes: { grid: { inputs: baked.inputs.key, grid: baked.grid.sha } },
    })]);
    const points = probePointsOf(only(reply!, 'the rooms with the baked grid'), 'the rooms with the baked grid');
    expect(points.length, 'one probe point per floor point asked').toBe(targets.length);

    const failures: string[] = [];
    const lit: V3[] = [];
    points.forEach((p, i) => {
      const want = targets[i]!;
      const where = `floor point (${want.join(', ')})`;
      expect(Math.hypot(p.position[0] - want[0], p.position[2] - want[2]) < 0.1 && Math.abs(p.position[1]) < 0.05, `${where}: the shaded point is on the floor there, got (${p.position.join(', ')})`).toBe(true);
      expect(p.irradiance, `${where}: the baked grid is read there`).not.toBeNull();
      if (i < FLOOR_LIT.length) {
        failures.push(...channelsWithin(p.irradiance!, gridIrradiance(grid, p.position, p.normal), 0.03, `${where}: the shaded grid against its CPU evaluation`));
        lit.push(p.irradiance!);
      }
    });
    const litMean = [0, 1, 2].map((c) => lit.reduce((s, e) => s + e[c]!, 0) / lit.length) as V3;
    expect(Math.max(...litMean), 'the lit room has irradiance from the grid').toBeGreaterThan(0);
    points.slice(FLOOR_LIT.length).forEach((p, k) => {
      p.irradiance!.forEach((e, c) => {
        if (!(e < 0.01 * litMean[c]!)) failures.push(`behind the wall at (${FLOOR_DARK[k]!.join(', ')}): the ${['red', 'green', 'blue'][c]} channel reads ${e}, not under 1% of the lit room's mean ${litMean[c]}`);
      });
    });
    none(failures, 'the baked grid as shaded');
  }, 3_600_000);

  it(`${AC[11]} a planted ozone of half the width (ozone_half_width) gives about (0.931, 0.851, 0.758) and fails the zenith judgement, naming the green channel`, () => {
    const got = zenithSunTransmittance('ozone_half_width');
    expect(got.every((g, c) => within(g, ISSUE_HALF_WIDTH[c]!, 0.01)), `the planted zenith transmittance (${got.join(', ')}) is about (${ISSUE_HALF_WIDTH.join(', ')}) within 1%`).toBe(true);
    const failures = judgeZenith(got);
    failsNaming(failures, ['the green channel'], 'the planted ozone of half the width');
    expect(failures.filter((f) => /the (red|blue) channel/.test(f)), 'the failure names the green channel alone').toEqual([]);
  }, 3_600_000);
});
