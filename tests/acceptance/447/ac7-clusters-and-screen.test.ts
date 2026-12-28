import { describe, it } from 'vitest';
import {
  AC, DARK_SKY, type JsonObject, type Pinhole, type V3, area, box, camera, clustersOf, failsNaming, matte, none, only, point, project, readF32, requireMetal,
  runGpu, screenMeanLinear, screenPng, sessionDoc, useDir, useGpu, view3dCall, writeJson, writeNamed, type GpuPlanted,
} from './helpers.ts';

const ID = AC[7];
const bin = useGpu();
const dir = useDir();
const SIZE: [number, number] = [320, 200];

function street(): JsonObject {
  const items: Record<string, JsonObject> = { cam: camera([0, 6, 18], [0, 0, 0], 60), sky: DARK_SKY, road: matte(0.4), ground: box([60, 0.2, 60], [0, -0.1, 0], { material: 'road' }) };
  for (let i = 0; i < 64; i++) {
    const x = -14 + (i % 8) * 4 + ((i * 7) % 3) * 0.3; const z = -14 + Math.floor(i / 8) * 4 + ((i * 5) % 3) * 0.3;
    items[`fill${String((i * 37) % 64).padStart(2, '0')}`] = point(200 + ((i * 53) % 7) * 40, [x, 1.5, z], { fill: true, range: 6, shadow: false });
  }
  return sessionDoc('street', SIZE, items, { budget: { class: 'work_product' } });
}

function orderFailures(planted?: GpuPlanted): string[] {
  const runs = [0, 1].map(() => {
    const out = dir();
    const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'street', street()), size: SIZE, clusters: true })], planted);
    return clustersOf(only(reply!, 'the street'), 'the street');
  });
  const failures: string[] = [];
  if (runs[0]!.length === 0) failures.push('no cluster lists reported');
  if (runs[0]!.length !== runs[1]!.length) failures.push(`two runs report ${runs[0]!.length} and ${runs[1]!.length} clusters`);
  runs[0]!.forEach((c, i) => { if (runs[1]![i] !== c) failures.push(`two runs differ at cluster ${c.split(':')[0]}: ${c.split(': ')[1]} then ${runs[1]![i]?.split(': ')[1]}`); });
  return failures;
}

const TV_CAM: Pinhole = { position: [0, 5, 6], target: [0, 0, 1], fov: 50, size: SIZE };
const FLOOR: V3[] = [[-0.3, 0, 1.2], [0, 0, 1.2], [0.3, 0, 1.2], [-0.3, 0, 1.5], [0, 0, 1.5], [0.3, 0, 1.5]];

function screenFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const png = writeNamed(out, screenPng(), 'png');
  const doc = sessionDoc('screen-room', SIZE, {
    cam: camera(TV_CAM.position, TV_CAM.target, TV_CAM.fov), sky: DARK_SKY, white: matte(0.8),
    floor: box([10, 0.2, 10], [0, -0.1, 0], { material: 'white' }),
    tv: area(2_000, [0, 2, 0], [-90, 0, 0], { size: [0.64, 0.36], emission: png.sha, emission_size: 64, range: 50 }),
  });
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'screen', doc), size: SIZE, targets: ['linear'], assets: { [png.sha]: png.path } })], planted);
  const lin = readF32(out, only(reply!, 'the screen room').linear, SIZE, 'the linear target');
  const sum: V3 = [0, 0, 0];
  for (const p of FLOOR) { const [x, y] = project(TV_CAM, p); for (let c = 0; c < 3; c++) sum[c] = sum[c]! + lin.at(x, y, c); }
  const mean = screenMeanLinear();
  const failures: string[] = [];
  if (!(sum[1] > 0)) return ['the floor under the screen is dark'];
  for (const [c, name] of [[0, 'red'], [2, 'blue']] as const) {
    const got = sum[c] / sum[1]; const want = mean[c] / mean[1];
    if (!(Math.abs(got - want) <= 0.02 * want)) failures.push(`the floor's ${name}/green is ${got.toFixed(4)}, not the screen's mean ${want.toFixed(4)} within 2%`);
  }
  return failures;
}

describe(`${ID} cluster order and a screen's light`, () => {
  it(`${ID} every cluster's light list is the same in two runs, and lists in arrival order differ between runs, naming the cluster`, () => {
    requireMetal();
    none(orderFailures(), 'the street\'s cluster lists');
    failsNaming(orderFailures('cluster_arrival_order'), ['two runs differ at cluster'], '--planted cluster_arrival_order');
  }, 1_800_000);

  it(`${ID} a rect area light taking emission from an image lights the floor in the image's mean color within 2%, and one taking its centre texel fails`, () => {
    requireMetal();
    none(screenFailures(), 'the screen\'s light');
    failsNaming(screenFailures('area_emission_center_texel'), ['the screen\'s mean'], '--planted area_emission_center_texel');
  }, 1_800_000);
});
