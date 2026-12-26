import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, box, ball, envSky, failsNaming, finalCall, finalOf, fmt, frameAt, framesOf, idsOf, linearOf, matte, none, perspective, runFinals,
  sceneDoc, sub, uniformHdr, useDir, useGpu, writeJson, type JsonObject, type Planted, type Rgb32, type Size, type V3,
} from '../178/helpers.ts';
import { pathTracedBlockMeans, type Slab } from './cpu.ts';

const gpu = useGpu();
const dir = useDir();

const FURNACE: Size = [128, 128];
function hemisphereBowl(radius: number, wall: number): JsonObject {
  const arc = (r: number, from: number, to: number): [number, number, boolean][] =>
    Array.from({ length: 33 }, (_, k) => { const a = ((from + ((to - from) * k) / 32) * Math.PI) / 180; return [Math.abs(r * Math.cos(a)), r * Math.sin(a), false]; });
  return { kind: 'lathe@1', params: { outline: [...arc(radius, -90, 0), ...arc(radius - wall, 0, -90)], segments: 256, caps: 'none', shade: 'flat' } };
}
function whiteFurnaceDoc(env: string): JsonObject {
  return sceneDoc('redraft-a-white-furnace', FURNACE, {
    cam: perspective([0, 2, 2.6], [0, 0.1, 0], 45), sky: envSky(env), albedo_one: matte([1, 1, 1]),
    bowl: { ...hemisphereBowl(0.35, 0.03), at: { pos: [-0.5, 0.2, 0.2] }, material: 'albedo_one' },
    corner_floor: box([0.8, 0.04, 0.8], [0.5, -0.2, 0], 'albedo_one'),
    corner_wall: box([0.8, 0.8, 0.04], [0.5, 0.2, -0.38], 'albedo_one'),
    ball: ball(0.2, [-0.35, 0.55, -0.5], 'albedo_one'),
  });
}
function pixelsOffOne(planted?: Planted): string[] {
  const out = dir(); const env = uniformHdr(out); const doc = whiteFurnaceDoc(env.sha);
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'white-furnace', doc), { path: { samples: 1024 }, size: FURNACE, store: sub(out, 'store'), assets: { [env.sha]: env.path } })], planted);
  const what = 'the white furnace';
  expect(finalOf(reply!, what).samples, `${what} traced 1,024 samples a pixel`).toBe(1024);
  const frame = frameAt(framesOf(reply!, what), 0, what);
  const light = linearOf(out, frame, FURNACE, what); const ids = idsOf(out, frame, what);
  const off = new Map<string, { count: number; worst: number; at: string }>();
  for (let y = 0; y < FURNACE[1]; y++) for (let x = 0; x < FURNACE[0]; x++) for (let c = 0; c < 3; c++) {
    const v = light.at(x, y, c);
    if (Math.abs(v - 1) <= 0.01) continue;
    const item = ids(x, y) ?? 'the environment'; const seen = off.get(item) ?? { count: 0, worst: 1, at: '' };
    seen.count += 1;
    if (!(Math.abs(seen.worst - 1) >= Math.abs(v - 1))) { seen.worst = v; seen.at = `(${x}, ${y}) ${'rgb'[c]}`; }
    off.set(item, seen);
  }
  return [...off].map(([item, s]) => `${item}: ${s.count} pixel channels more than 1% off 1, the worst ${fmt(s.worst)} at ${s.at}`);
}

const CORNELL: Size = [64, 64];
const BLOCK = 16;
const CORNELL_CAMERA = { position: [0, 1, 0.9] as V3, target: [0, 1, -1] as V3, fov: 60 };
const WHITE: V3 = [0.5, 0.5, 0.5]; const RED: V3 = [0.5, 0.12, 0.1]; const GREEN: V3 = [0.12, 0.5, 0.1];
const CORNELL_SLABS: [string, V3, V3, 'white' | 'red' | 'green'][] = [
  ['floor', [-1.1, -0.1, -1.1], [1.1, 0, 1], 'white'],
  ['back_wall', [-1.1, -0.1, -1.1], [1.1, 2.1, -1], 'white'],
  ['red_wall', [-1.1, -0.1, -1.1], [-1, 2.1, 1], 'red'],
  ['green_wall', [1, -0.1, -1.1], [1.1, 2.1, 1], 'green'],
  ['ceiling_back', [-1.1, 2, -1.1], [1.1, 2.1, 0.1], 'white'],
  ['ceiling_front', [-1.1, 2, 0.6], [1.1, 2.1, 1], 'white'],
  ['ceiling_left', [-1.1, 2, 0.1], [-0.4, 2.1, 0.6], 'white'],
  ['ceiling_right', [0.4, 2, 0.1], [1.1, 2.1, 0.6], 'white'],
  ['tall_block', [-0.7, 0, -0.7], [-0.1, 1.2, -0.1], 'white'],
  ['short_block', [0.15, 0, -0.3], [0.7, 0.6, 0.25], 'white'],
];
const ALBEDOS = { white: WHITE, red: RED, green: GREEN };
function cornellDoc(env: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: perspective(CORNELL_CAMERA.position, CORNELL_CAMERA.target, CORNELL_CAMERA.fov), sky: envSky(env), white: matte(WHITE), red: matte(RED), green: matte(GREEN),
  };
  for (const [id, min, max, mat] of CORNELL_SLABS) items[id] = box([max[0] - min[0], max[1] - min[1], max[2] - min[2]], [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], mat);
  return sceneDoc('redraft-a-cornell-box', CORNELL, items);
}
function blockMeansOf(light: Rgb32): V3[][] {
  return Array.from({ length: CORNELL[1] / BLOCK }, (_, by) => Array.from({ length: CORNELL[0] / BLOCK }, (_, bx) => {
    const sum: V3 = [0, 0, 0];
    for (let y = by * BLOCK; y < (by + 1) * BLOCK; y++) for (let x = bx * BLOCK; x < (bx + 1) * BLOCK; x++) for (let c = 0; c < 3; c++) sum[c]! += light.at(x, y, c);
    return sum.map((s) => s / BLOCK ** 2) as V3;
  }));
}

describe(`${AC[1]} the white furnace and the Cornell box`, () => {
  it(`${AC[1]} a white furnace of albedo-1 diffuse shapes, a bowl and a corner among them, in a uniform environment of radiance 1 renders every pixel at 1 within 1% at 1,024 samples`, () => {
    none(pixelsOffOne(), 'the white furnace at 1,024 samples');
  }, TIMEOUT);

  it(`${AC[1]} a Cornell box at 4,096 samples matches a converged f64 CPU path tracer within 1% on the mean of every 16 × 16 block`, () => {
    const out = dir(); const env = uniformHdr(out);
    const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'cornell', cornellDoc(env.sha)), { path: { samples: 4096 }, size: CORNELL, store: sub(out, 'store'), assets: { [env.sha]: env.path } })]);
    const what = 'the Cornell box';
    expect(finalOf(reply!, what).samples, `${what} traced 4,096 samples a pixel`).toBe(4096);
    const got = blockMeansOf(linearOf(out, frameAt(framesOf(reply!, what), 0, what), CORNELL, what));
    const slabs: Slab[] = CORNELL_SLABS.map(([, min, max, mat]) => ({ min, max, albedo: ALBEDOS[mat] }));
    const want = pathTracedBlockMeans(slabs, { ...CORNELL_CAMERA, side: CORNELL[0] }, BLOCK, 1 << 20, 24, 178);
    const failures: string[] = [];
    want.forEach((row, by) => row.forEach((ref, bx) => ref.forEach((r, c) => {
      const g = got[by]![bx]![c]!;
      if (!(Math.abs(g - r) <= 0.01 * r)) failures.push(`block (${bx}, ${by}) ${'rgb'[c]}: the final's ${fmt(g)} against the CPU path tracer's ${fmt(r)}, ${fmt((100 * (g - r)) / r)}%`);
    })));
    none(failures, 'the Cornell box against the converged f64 CPU path tracer');
  }, TIMEOUT);

  it(`${AC[1]} planted path_cut_short fails the white furnace in the bowl`, () => {
    failsNaming(pixelsOffOne('path_cut_short'), ['bowl'], 'a final whose paths are cut short');
  }, TIMEOUT);

  it(`${AC[1]} planted roulette_without_reweight fails the white furnace in the bowl`, () => {
    failsNaming(pixelsOffOne('roulette_without_reweight'), ['bowl'], 'a final whose roulette biases the paths it keeps');
  }, TIMEOUT);
});
