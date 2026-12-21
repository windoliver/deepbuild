import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, box, envSky, finalCall, finalOf, frameAt, framesOf, idsOf, linearOf, luminance, material, materialOf, matte, obj, perspective, pixelsOf, runFinals,
  sceneDoc, str, sub, uniformHdr, useGpu, writeJson, type Ids, type JsonObject, type Planted, type Rgb32, type Size,
} from '../178/helpers.ts';

const gpu = useGpu();
let suiteDir = '';
beforeAll(() => { suiteDir = mkdtempSync(join(tmpdir(), 'deep-178-ac15a-')); });
afterAll(() => { if (suiteDir) rmSync(suiteDir, { recursive: true, force: true }); suiteDir = ''; });

const SIZE: Size = [192, 144];
const TILE = 0.03;
const COLUMNS = 27;
const ROWS = 19;
const DARK = 0.35;
const LIGHT = 0.65;
const REGIONS = ['glass_slab', 'mirror'] as const;
const INSET = 3;
const TOLERANCE = 0.1;

function checkerUnderGlassAndMirrorDoc(env: string): JsonObject {
  const tiles: Record<string, JsonObject> = {};
  for (let i = 0; i < COLUMNS; i++) for (let j = 0; j < ROWS; j++) {
    if ((i + j) % 2 !== 0) continue;
    const x = (i - (COLUMNS - 1) / 2) * TILE; const z = (j - (ROWS - 1) / 2) * TILE - 0.015;
    tiles[`tile_${i}_${j}`] = box([TILE, 0.002, TILE], [x, 0.001, z], 'checker_dark');
  }
  return sceneDoc('ac15-redraft-a-checker', SIZE, {
    cam: perspective([0, 0.55, 0.78], [0, 0.02, -0.08], 40),
    sky: envSky(env),
    checker_dark: matte([DARK, DARK, DARK]),
    checker_light: matte([LIGHT, LIGHT, LIGHT]),
    ground_grey: matte([0.5, 0.5, 0.5]),
    canopy_black: matte([0, 0, 0]),
    clear_glass: material({ base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5 }),
    mirror_metal: material({ base_color: [1, 1, 1, 1], metallic: 1, roughness: 0 }),
    ground: box([4, 0.01, 4], [0, -0.017, 0], 'ground_grey'),
    checker_base: box([COLUMNS * TILE, 0.01, ROWS * TILE], [0, -0.005, -0.015], 'checker_light'),
    ...tiles,
    canopy: box([1.4, 0.02, 1.4], [0, 0.61, -0.1], 'canopy_black'),
    glass_slab: box([0.36, 0.02, 0.44], [-0.17, 0.04, -0.02], 'clear_glass'),
    mirror: box([0.26, 0.16, 0.01], [0.18, 0.08, -0.305], 'mirror_metal'),
  });
}

interface Frame { light: Rgb32; ids: Ids }
interface Scene { doc: JsonObject; path: string; env: { sha: string; path: string } }
function renderChecker(out: string, scene: Scene, samples: number, denoise: 'none' | 'oidn', planted?: Planted): Frame {
  const what = `the checker final at ${samples} samples, denoise ${denoise}${planted ? `, planted ${planted}` : ''}`;
  const [reply] = runFinals(gpu(), out, [finalCall(scene.path, { path: { samples, denoise }, size: SIZE, targets: ['linear', 'ids'], store: sub(out, 'store'), assets: { [scene.env.sha]: scene.env.path } })], planted);
  const frame = frameAt(framesOf(reply!, what), 0, what);
  const receipt = finalOf(reply!, what);
  expect(receipt.samples, `${what}: receipt.final.samples`).toBe(samples);
  if (denoise === 'none') expect(receipt.denoise, `${what}: receipt.final.denoise`).toBe('none');
  else expect(str(obj(receipt.denoise, `${what}: receipt.final.denoise`)['tool'], `${what}: receipt.final.denoise.tool`)).toMatch(/^oidn@/);
  return { light: linearOf(out, frame, SIZE, what), ids: idsOf(out, frame, what) };
}

let shared: (Scene & { reference: Frame }) | null = null;
function sceneWithReference(): Scene & { reference: Frame } {
  if (shared) return shared;
  const env = uniformHdr(suiteDir);
  const doc = checkerUnderGlassAndMirrorDoc(env.sha);
  const path = writeJson(suiteDir, 'checker-doc', doc);
  const reference = renderChecker(sub(suiteDir, 'reference'), { doc, path, env }, 4096, 'none');
  shared = { doc, path, env, reference };
  return shared;
}

function edgeContrast(img: Rgb32, pixels: [number, number][]): number {
  const held = new Set(pixels.map(([x, y]) => y * img.width + x));
  let sum = 0; let pairs = 0;
  for (const [x, y] of pixels) for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    if (!held.has((y + dy) * img.width + x + dx)) continue;
    const d = luminance(img, x, y) - luminance(img, x + dx, y + dy);
    sum += d * d; pairs += 1;
  }
  expect(pairs, 'neighbouring pixel pairs inside the region').toBeGreaterThan(0);
  return Math.sqrt(sum / pairs);
}

function contrastFailures(denoised: Rgb32, reference: Frame, doc: JsonObject): string[] {
  const failures: string[] = [];
  for (const id of REGIONS) {
    const what = materialOf(doc, id);
    const pixels = pixelsOf(reference.ids, SIZE, id, INSET);
    expect(pixels.length, `${what}: pixels ${INSET} px inside its silhouette in the object-ID pass`).toBeGreaterThanOrEqual(400);
    const want = edgeContrast(reference.light, pixels);
    const got = edgeContrast(denoised, pixels);
    expect(want, `${what}: the 4,096-sample reference shows the checker's edge contrast`).toBeGreaterThan(0);
    const off = got / want - 1;
    if (Math.abs(off) > TOLERANCE) {
      failures.push(`${what}: edge contrast ${got.toPrecision(4)} is ${(Math.abs(off) * 100).toFixed(1)}% ${off < 0 ? 'below' : 'above'} the 4,096-sample reference's ${want.toPrecision(4)}, more than 10%`);
    }
  }
  return failures;
}

describe('AC15 #178.1c504593 the denoiser albedo through glass and in a mirror', () => {
  it(`${AC[15]} a clear glass slab and a mirror over a checker floor at 16 samples with denoise oidn keep the checker's edge contrast through and in them within 10% of the 4,096-sample undenoised reference`, () => {
    const scene = sceneWithReference();
    const denoised = renderChecker(sub(suiteDir, 'denoised'), scene, 16, 'oidn');
    const failures = contrastFailures(denoised.light, scene.reference, scene.doc);
    expect(failures, `the checker's edge contrast through the slab and in the mirror:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[15]} a planted albedo of 1 at the first delta hit lets the denoiser blur the checker and fails, naming the material`, () => {
    const scene = sceneWithReference();
    const planted = renderChecker(sub(suiteDir, 'planted'), scene, 16, 'oidn', 'denoise_albedo_one_at_delta_hit');
    const failures = contrastFailures(planted.light, scene.reference, scene.doc);
    expect(failures.length, 'the planted albedo of 1 at the first delta hit fails the edge-contrast check, but it found nothing wrong').toBeGreaterThan(0);
    expect(
      failures.some((f) => /material (clear_glass|mirror_metal)\): edge contrast .* below /.test(f)),
      `a failure names the glass's or the mirror's material and finds the checker blurred; the failures were:\n  ${failures.join('\n  ')}`,
    ).toBe(true);
  }, TIMEOUT);
});
