import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AC, FLOOR_DARK, FLOOR_LIT, ROOMS, type JsonObject, type V3, angleBetween, atmosphereOf, bake, box, camera, channelsWithin, failsNaming,
  gridIrradiance, none, only, physicalSky, probeIn, probePointsOf, project, readGrid, requireMetal, roomsDoc, runGpu, sessionDoc, sun, sub,
  toward, useDir, useGpu, view3dCall, writeJson,
} from '../447/helpers.ts';

const ZENITH_TRANSMITTANCE: V3 = [0.936, 0.864, 0.759];
const ZENITH_TOLERANCE = 0.01;
const GRID_TOLERANCE = 0.03;
const BEHIND_THE_WALL_SHARE = 0.01;
const ZENITH_SIZE: [number, number] = [64, 48];

const gpu = useGpu();
const dir = useDir();

function zenithDoc(): JsonObject {
  return sessionDoc('zenith', ZENITH_SIZE, {
    cam: camera([0, 1.7, 0], [0, 1.7, -10], 60),
    sky: physicalSky(),
    sun: sun(100_000, toward(90)),
    ground: box([200, 0.2, 200], [0, -0.1, 0]),
  });
}

function zenithCall(out: string): JsonObject {
  return view3dCall({ doc: writeJson(out, 'zenith', zenithDoc()), size: ZENITH_SIZE, atmosphere: true });
}

function zenithTransmittanceFailures(reply: JsonObject, what: string): string[] {
  const frame = only(reply, what);
  const { sun: key } = atmosphereOf(frame, what);
  expect(key.light, `${what}: the atmosphere tints the key sun`).toBe('sun');
  return channelsWithin(key.transmittance, ZENITH_TRANSMITTANCE, ZENITH_TOLERANCE, `${what}: the key sun's transmittance from the ground at the zenith`);
}

function floorPixel(p: V3): [number, number] {
  return project(ROOMS.cam, p);
}

describe('#447 criterion 11, second blind redraft: zenith transmittance and the probe grid', () => {
  it(`${AC[11]} at the default atmosphere the key sun's zenith transmittance is exp(−τ) per channel within 1%, and the baked grid as shaded matches its CPU reference within 3% at 10 floor points with under 1% of the lit room's irradiance behind the wall`, () => {
    requireMetal();
    const bin = gpu(); const out = dir();
    const doc = writeJson(out, 'rooms', roomsDoc());
    const { inputs, grid } = bake(bin, out, doc, 'grid');
    const cpuGrid = readGrid(readFileSync(grid.path));
    const floor = [...FLOOR_LIT, ...FLOOR_DARK];
    const [zenith, rooms] = runGpu(bin, out, [
      zenithCall(out),
      view3dCall({ doc, size: ROOMS.size, probes: true, bakes: { 'bake.rooms': { inputs: inputs.key, grid: grid.sha } }, probe_points: floor.map(floorPixel) }),
    ]);

    const failures = zenithTransmittanceFailures(zenith!, 'the default atmosphere');

    const frame = only(rooms!, 'the rooms with their baked grid');
    const row = probeIn(frame, 'grid', 'the rooms');
    expect(row.ready && row.grid === grid.sha, `the rooms' irradiance probe reads the light job's grid ${grid.sha}, got ${JSON.stringify(row)}`).toBe(true);
    const points = probePointsOf(frame, 'the rooms');
    expect(points.length, 'one probe point per floor point asked').toBe(floor.length);
    const shaded = points.map((p, i) => {
      const what = `floor point ${JSON.stringify(floor[i])} at pixel ${JSON.stringify(p.at)}`;
      const off = Math.hypot(...sub(p.position, floor[i]!));
      if (!(off < 0.1)) failures.push(`${what}: the pixel shows ${JSON.stringify(p.position)}, ${off.toFixed(3)} m from the floor point`);
      if (!(angleBetween(p.normal, [0, 1, 0]) < 1)) failures.push(`${what}: the pixel's normal ${JSON.stringify(p.normal)} is not the floor's`);
      if (p.irradiance === null) failures.push(`${what}: the probe grid gives no irradiance`);
      return { what, point: p, irradiance: p.irradiance ?? ([0, 0, 0] as V3) };
    });

    const lit = shaded.slice(0, FLOOR_LIT.length);
    for (const { what, point, irradiance } of lit) {
      failures.push(...channelsWithin(irradiance, gridIrradiance(cpuGrid, point.position, point.normal), GRID_TOLERANCE, `${what}: the grid's irradiance against its CPU reference`));
    }
    const litMean = [0, 1, 2].map((c) => lit.reduce((s, x) => s + x.irradiance[c]!, 0) / lit.length) as V3;
    for (const { what, irradiance } of shaded.slice(FLOOR_LIT.length)) {
      irradiance.forEach((e, c) => {
        if (!(e < BEHIND_THE_WALL_SHARE * litMean[c]!)) failures.push(`${what}: behind the wall, channel ${c} reads ${e.toPrecision(4)}, not under 1% of the lit room's ${litMean[c]!.toPrecision(4)}`);
      });
    }
    none(failures, 'zenith transmittance and the probe grid');
  });

  it(`${AC[11]} a planted ozone of half the width (ozone_half_width) fails the zenith transmittance check, naming the green channel alone`, () => {
    requireMetal();
    const bin = gpu(); const out = dir();
    const [zenith] = runGpu(bin, out, [zenithCall(out)], 'ozone_half_width');
    const failures = zenithTransmittanceFailures(zenith!, 'the atmosphere with ozone_half_width');
    failsNaming(failures, ['the green channel'], 'an ozone of half the width');
    expect(failures.filter((f) => !f.includes('the green channel')), 'only the green channel moves past 1%').toEqual([]);
  });
});
