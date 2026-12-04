import { describe, expect, it } from 'vitest';
import {
  AC, WAVES_MATERIAL, WAVES_OP, bake, brief, decodePng, encodePng, encoded, failure, frame, gltf, keptNothing, look, materialAt, plant, proof, runGpu, sceneDocument,
  stored, tempDir, texel, tilePlane, tilePoint, waves, withWorld, writeAsset,
  type Image, type MapName,
} from './helpers.ts';

const TILE = 1;
const SIZE = 64;
const RENDER = 512;
const MAPS: MapName[] = ['base_color', 'normal', 'roughness'];

const params = (size: number, maps: MapName[]) => ({ mode: 'tile' as const, maps, size, tiles: { materials: ['waves_mat'], tile: TILE, periodic: false } });

function changesEveryTexel(want: Record<string, [number, number, number, number][]>): string[] {
  const flat: string[] = [];
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    for (const [di, dj] of [[1, 0], [0, 1]] as const) {
      if (i + di >= SIZE || j + dj >= SIZE) continue;
      const moved = MAPS.some((m) => want[m]![j * SIZE + i]!.some((v, c) => Math.abs(v - want[m]![(j + dj) * SIZE + i + di]![c]!) > 1));
      if (!moved) flat.push(`(${i}, ${j}) to (${i + di}, ${j + dj})`);
    }
  }
  return flat;
}

describe(`${AC[2]} Each baked texel is the canvas's evaluation of the material at that texel's centre`, () => {
  it(`${AC[2]} every texel of the right bake's base_color, normal and roughness maps equals the canvas at u = (i + 0.5) ÷ size within one code, on a material that changes in every texel`, async () => {
    await withWorld(async (w) => {
      const doc = waves();
      const ran = await bake(w, doc, params(SIZE, MAPS));
      expect(ran.status, brief(ran)).toBe('done');
      const points = Array.from({ length: SIZE * SIZE }, (_, k) => tilePoint(k % SIZE, Math.floor(k / SIZE), SIZE, TILE));
      const surfaces = materialAt(tempDir(), doc, 'waves_mat', points, null);
      const want: Record<string, [number, number, number, number][]> = {};
      const wrong: string[] = [];
      for (const m of MAPS) {
        const map = decodePng(await stored(w, ran, m));
        expect([map.width, map.height], `${m} is ${SIZE} × ${SIZE}`).toEqual([SIZE, SIZE]);
        want[m] = surfaces.map((s) => encoded(m, s));
        for (let k = 0; k < SIZE * SIZE; k++) {
          const got = texel(map, k % SIZE, Math.floor(k / SIZE));
          if (got.some((v, c) => Math.abs(v - want[m]![k]![c]!) > 1)) wrong.push(`${m} texel (${k % SIZE}, ${Math.floor(k / SIZE)}) is ${got.join(', ')}, the canvas evaluates ${want[m]![k]!.join(', ')}`);
        }
      }
      const flat = changesEveryTexel(want);
      proof('ac2-texels.json', { outputs: ran.outputs, receipt: JSON.parse((await stored(w, ran, 'receipt')).toString('utf8')), wrong: wrong.slice(0, 40), unchanged: flat.slice(0, 40) });
      expect(flat, 'neighbouring texels the fixture leaves within one code in every map').toEqual([]);
      expect(wrong.length, `texels off the canvas by more than one code:\n${wrong.slice(0, 20).join('\n')}`).toBe(0);
    });
  }, 1_800_000);

  it(`${AC[2]} on the same mesh under the same light, the baked material's frame equals the procedural one's within 2 codes on 99.9% of pixels`, async () => {
    await withWorld(async (w) => {
      const ran = await bake(w, waves(), params(RENDER, ['base_color', 'normal', 'metallic', 'roughness']));
      expect(ran.status, brief(ran)).toBe('done');
      const bytes: Record<string, Buffer> = {};
      const baked: Record<string, Image> = {};
      for (const m of ['base_color', 'normal', 'metallic', 'roughness']) { bytes[m] = await stored(w, ran, m); baked[m] = decodePng(bytes[m]!); }
      const out = tempDir();
      const plane = writeAsset(out, 'plane.gltf', gltf(tilePlane(TILE)));
      const color = writeAsset(out, 'base_color.png', bytes['base_color']!);
      const normal = writeAsset(out, 'normal.png', bytes['normal']!);
      const mr = writeAsset(out, 'metallic_roughness.png', encodePng(RENDER, RENDER, (x, y) => [0, texel(baked['roughness']!, x, y)[0], texel(baked['metallic']!, x, y)[0], 255]));
      const assets = Object.fromEntries([plane, color, normal, mr].map((a) => [a.sha, a.path]));
      const uv1 = (sha: string) => ({ sha256: sha, uv: 'uv1' });
      const scene = (material: Record<string, unknown>, extra: Record<string, unknown>) => sceneDocument('plane', [RENDER, RENDER], {
        cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [TILE / 2, TILE / 2, 20], target: [TILE / 2, TILE / 2, 0], view_width: TILE } },
        sun: { kind: 'light.sun@1', params: { illuminance: 2.5, color: [1, 1, 1] }, at: { rot: [-35, 25, 0] } },
        ...extra,
        surface: material,
        plane: { kind: 'mesh.asset@1', params: { sha256: plane.sha, node: 0 }, at: { pos: [0, 0, 0] }, material: 'surface' },
      });
      const procedural = writeAsset(out, 'procedural.json', Buffer.from(JSON.stringify(scene({ ...WAVES_MATERIAL }, { waves: WAVES_OP }))));
      const bakedDoc = writeAsset(out, 'baked.json', Buffer.from(JSON.stringify(scene({ kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 1, roughness: 1, maps: { base_color: uv1(color.sha), metallic_roughness: uv1(mr.sha) }, normal_map: uv1(normal.sha) } }, {}))));
      const call = (doc: string) => ({ call: 'view3d', doc, look: look(), size: [RENDER, RENDER], frames: 1, capture: [0], targets: ['final'], assets });
      const replies = runGpu(out, [call(procedural.path), call(bakedDoc.path)]);
      const a = frame(out, replies[0], 'the procedural material');
      const b = frame(out, replies[1], 'the baked material');
      let close = 0; let lo = 255; let hi = 0;
      for (let y = 0; y < RENDER; y++) for (let x = 0; x < RENDER; x++) {
        const p = texel(a, x, y); const q = texel(b, x, y);
        if ([0, 1, 2].every((c) => Math.abs(p[c]! - q[c]!) <= 2)) close++;
        lo = Math.min(lo, p[0]!); hi = Math.max(hi, p[0]!);
      }
      const share = close / (RENDER * RENDER);
      proof('ac2-render.json', { outputs: ran.outputs, within2: share, procedural_red_range: [lo, hi] });
      expect(hi - lo, 'the procedural frame shows the material\'s waves').toBeGreaterThan(50);
      expect(share, 'the share of pixels within 2 codes of the procedural frame').toBeGreaterThanOrEqual(0.999);
    });
  }, 1_800_000);

  it(`${AC[2]} the planted corner-samples bake shifts the pattern by half a texel and fails bake.texels naming the map, storing nothing`, async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'corner-samples');
      const ran = await bake(w, waves(), params(SIZE, MAPS), undefined, tool);
      const { check, reason } = failure(ran);
      proof('ac2-planted-corner-samples.json', { reply: ran.outcome.value });
      expect(check).toBe('bake.texels');
      expect(reason).toMatch(/\b(base_color|normal|roughness)\b/);
      expect(reason).toMatch(/texel \(\d+, \d+\)/);
      expect(await keptNothing(w, ran)).toEqual([]);
    });
  }, 1_800_000);
});
