import { describe, expect, it } from 'vitest';
import { DARK_SKY, failsNaming, none, px, readIds, readPng, requireMetal, sun, useDir, useGpu, type Ids } from '../428/helpers.ts';
import { list, orthoProject, worlds, type Image, type Ortho } from '../428/reference.ts';
import { AC4, ASSET, RUN_TIMEOUT, TEXTURE_ENCODING, drawSample, fetchByHash, importIds, type Fetched } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const VIEW: Ortho = { target: [1.75, -1, 0], viewWidth: 12, size: [720, 600] };
const ROWS = ['base color', 'emission', 'metallic-roughness'];
const COLUMNS = ['factors only', 'a 1 × 1 texture', 'the same texture with a gamma value', 'the same texture with an ICC profile'];

function sphereOf(f: Fetched, material: number): { id: string; at: [number, number] } {
  const g = f.gltf; const w = worlds(g); const idOf = importIds(g);
  const ni = list(g, 'nodes').findIndex((n) => typeof n['mesh'] === 'number' && (list(g, 'meshes')[n['mesh']]!['primitives'] as { material: number }[]).some((p) => p.material === material));
  expect(ni, `a node of TextureEncodingTest draws material ${material}`).toBeGreaterThanOrEqual(0);
  const m = w.get(ni)!;
  const [x, y] = orthoProject(VIEW, [m[0][3], m[1][3], m[2][3]]);
  return { id: `${ASSET}#${idOf.get(ni)}`, at: [Math.round(x), Math.round(y)] };
}

const insideBy2 = (ids: Ids, id: string, x: number, y: number): boolean => {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (ids.at(x + dx, y + dy) !== id) return false;
  return true;
};

function rowFailures(f: Fetched, final: Image, ids: Ids): string[] {
  const failures: string[] = [];
  ROWS.forEach((row, r) => {
    const spheres = COLUMNS.map((_, c) => sphereOf(f, 4 * r + c));
    const [first] = spheres;
    const offsets = spheres.map((s) => [s.at[0] - first!.at[0], s.at[1] - first!.at[1]] as const);
    const pairs: [number, number][] = [];
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) pairs.push([a, b]);
    const off = new Map<string, { n: number; worst: number }>();
    let judged = 0; let brightest = 0;
    for (let y = 0; y < final.height; y++) for (let x = 0; x < final.width; x++) {
      if (!spheres.every((s, c) => insideBy2(ids, s.id, x + offsets[c]![0], y + offsets[c]![1]))) continue;
      judged++;
      const codes = offsets.map(([dx, dy]) => px(final, x + dx, y + dy));
      brightest = Math.max(brightest, ...codes[0]!);
      for (const [a, b] of pairs) {
        const by = Math.max(...[0, 1, 2].map((k) => Math.abs(codes[a]![k]! - codes[b]![k]!)));
        if (by <= 1) continue;
        const key = `row ${row}: column ${COLUMNS[a]} and column ${COLUMNS[b]}`;
        const e = off.get(key) ?? { n: 0, worst: 0 };
        e.n++; e.worst = Math.max(e.worst, by);
        off.set(key, e);
      }
    }
    if (judged < 1000) failures.push(`row ${row}: only ${judged} pixels lie 2 px inside all four of its spheres`);
    if (brightest < 32) failures.push(`row ${row}: its factors-only sphere reads at most code ${brightest}, so the light shows nothing to compare`);
    for (const [key, e] of off) failures.push(`${key} differ by up to ${e.worst} code values at ${e.n} of ${judged} pixels`);
  });
  return failures;
}

async function encodingFailures(planted?: string): Promise<string[]> {
  requireMetal();
  const out = dir();
  const f = await fetchByHash(TEXTURE_ENCODING, out);
  const { drawn } = drawSample(bin(), out, f, VIEW, { sky: DARK_SKY, sun: sun(Math.PI, [0, 0, 0]) }, ['final', 'ids'], planted);
  return rowFailures(f, readPng(out, drawn.frame.final, 'TextureEncodingTest: final'), readIds(out, drawn.frame, 'TextureEncodingTest: ids'));
}

describe(`${AC4} TextureEncodingTest`, () => {
  it(`${AC4} TextureEncodingTest, fetched by hash on first use and never committed: the four models of each row render within one 8-bit code value of each other with tone map none`, async () => {
    none(await encodingFailures(), 'TextureEncodingTest under a sun behind the camera, tone map none');
  }, RUN_TIMEOUT);

  it(`${AC4} a planted importer that decodes the metallic-roughness map from sRGB, or one that applies the image's gamma, fails, naming the row and the column`, async () => {
    const fromSrgb = await encodingFailures('mr_from_srgb');
    failsNaming(fromSrgb, ['row metallic-roughness: column factors only and column a 1 × 1 texture'], 'mr_from_srgb');
    const withGamma = await encodingFailures('applies_image_gamma');
    failsNaming(withGamma, ROWS.map((row) => `row ${row}: column factors only and column the same texture with a gamma value`), 'applies_image_gamma');
  }, RUN_TIMEOUT);
});
