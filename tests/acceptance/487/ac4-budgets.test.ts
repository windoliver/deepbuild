import { describe, expect, it } from 'vitest';
import {
  AC, GRASS, HD, HOUSE_LOOK, PAN_FUNCTION, TIMEOUT, WALL, baseGpu, blade, frames, houseDoc, inconclusive, judge, lightFunctionsOf, median, none, readRuns,
  requireMetal, runGpu, shown, shownReadings, spot, starFunction, starPng, swayMaterial, swayOperator, useDir, useGpu, view3dCall, wallDoc,
  wallSpot, writeJson, writeNamed, type JsonObject, type JsonValue, type Readings,
} from './helpers.ts';

const ID = AC[4];
const bin = useGpu();
const dir = useDir();
const RUNS = 5;
const HOUSE_FRAMES = 24;
const SETTLED = 4;

function houseGpuMs(exe: string, cel: boolean, what: string): number {
  const out = dir();
  const [reply] = runGpu(exe, out, [view3dCall({ doc: writeJson(out, 'house', houseDoc(cel)), look: HOUSE_LOOK, size: HD, frames: HOUSE_FRAMES, fps: 30, capture: [], timings: true })]);
  const times = frames(reply!, what).slice(SETTLED).map((f, k) => {
    expect(typeof f['gpu_ms'], `${what}: frame ${k + SETTLED} reports its gpu_ms`).toBe('number');
    return f['gpu_ms'] as number;
  });
  expect(times.length, `${what}: ${HOUSE_FRAMES - SETTLED} settled frames`).toBe(HOUSE_FRAMES - SETTLED);
  return median(times);
}

function decided(name: string, judged: JsonObject, readings: Readings): void {
  console.log(`${ID} ${name}: ${shownReadings(readings)} → ${String(judged['status'])}${judged['reason'] ? ` (${String(judged['reason'])})` : ''}`);
  expect(judged['status'], `${name}: ${shown(judged as JsonValue, 3000)}`).not.toBe('FAIL');
  if (judged['status'] !== 'PASS') inconclusive(`${name}: ${String(judged['reason'] ?? judged['status'])}; ${shownReadings(readings)}`);
}

function lightFunctionDoc(out: string): { doc: string; assets: Record<string, string> } {
  const star = writeNamed(out, starPng(), 'png');
  const items: Record<string, JsonObject> = {
    star: starFunction(star.sha), pan: PAN_FUNCTION,
    pan_spot: spot(WALL.power, [0.6, 0.6, 1.5], [0, 0, 0], { inner: 30, outer: 35, range: 1000, function: 'pan', normalize: 'flux' }),
    sway: swayOperator('Sways each tip 0.3 m along +x.', GRASS.offsetMax), sway_mat: swayMaterial('sway'),
    grass_0: blade(-0.5, 'sway_mat', 0.3), grass_1: blade(0, 'sway_mat', 0.3), grass_2: blade(0.5, 'sway_mat', 0.3),
  };
  return { doc: writeJson(out, 'still', wallDoc('still-wall', wallSpot({ function: 'star', normalize: 'flux' }), items)), assets: { [star.sha]: star.path } };
}

function stillFailures(f: JsonObject[]): string[] {
  const failures: string[] = [];
  const first = f[0];
  if (!first || !Array.isArray(first['encoded']) || first['encoded'].length === 0) failures.push(`the still scene's first frame encodes nothing, so it draws nothing at all: ${shown(first?.['encoded'] ?? null)}`);
  for (const frame of f.slice(1)) {
    const at = `frame ${String(frame['frame'])}`;
    if (!Array.isArray(frame['encoded'])) failures.push(`${at} reports no encoded batches (counts)`);
    else if (frame['encoded'].length) failures.push(`${at} encodes ${frame['encoded'].length} batches while nothing changes: ${shown(frame['encoded'], 300)}`);
    for (const key of ['meshes_built', 'instances_written']) if (frame[key] !== 0) failures.push(`${at}: ${key} is ${shown(frame[key] ?? null)} while nothing changes`);
    const uploads = frame['element_uploads'];
    if (typeof uploads !== 'object' || uploads === null || Array.isArray(uploads)) failures.push(`${at} reports no element_uploads (counts)`);
    else if (Object.values(uploads).some((v) => Array.isArray(v) && v.length > 0)) failures.push(`${at} uploads elements while nothing changes: ${shown(uploads, 300)}`);
  }
  if (f.length < 2) failures.push(`the still scene drew ${f.length} frames, not one and the frames after it`);
  return failures;
}

describe(`${ID} the budgets on the reference Mac, compared with the merge base`, () => {
  it(`${ID} the house with a three-band cel response on every material costs no more GPU time at 1080p than the merge base's house with the default lobe, within 2%, by five runs after warm-up`, async () => {
    requireMetal();
    const base = baseGpu();
    houseGpuMs(base.bin, false, 'warm-up: the merge base\'s house');
    houseGpuMs(bin(), true, 'warm-up: the cel house');
    const readings = await readRuns(RUNS, (k) => {
      const plain = houseGpuMs(base.bin, false, `run ${k + 1}: the merge base ${base.sha.slice(0, 12)}'s house with the default lobe`);
      const cel = houseGpuMs(bin(), true, `run ${k + 1}: the house with the cel response on every material`);
      return cel / plain;
    });
    decided('the cel house\'s median GPU time ÷ the merge base\'s default house, at most 1.02', await judge(1.02, readings), readings);
  }, TIMEOUT * 2);

  it(`${ID} normalizing a light function takes under 5 ms per light and sampled time at check, by five fresh runs, and a still scene with light functions and a vertex offset draws nothing after its first frame`, async () => {
    requireMetal();
    const readings = await readRuns(RUNS, (k) => {
      const out = dir();
      const { doc, assets } = lightFunctionDoc(out);
      const [reply] = runGpu(bin(), out, [view3dCall({ doc, size: WALL.size, assets, light_functions: true, capture: [0], targets: ['linear'] })]);
      const rows = lightFunctionsOf(frames(reply!, `run ${k + 1}`)[0]!, `run ${k + 1}`);
      expect(rows.map((r) => r.light).sort(), `run ${k + 1}: both lights with a function are normalized`).toEqual(['gobo_spot', 'pan_spot']);
      return Math.max(...rows.flatMap((r) => r.samples.map((s) => s.ms)));
    });
    const out = dir();
    const { doc, assets } = lightFunctionDoc(out);
    const [still] = runGpu(bin(), out, [view3dCall({ doc, size: WALL.size, assets, frames: 4, fps: 4, capture: 'every', targets: ['final'], counts: true })]);
    none(stillFailures(frames(still!, 'the still scene')), 'a still scene draws nothing');
    decided('the slowest normalization of a light and a sampled time, under 5 ms', await judge(5, readings), readings);
  }, TIMEOUT);
});

