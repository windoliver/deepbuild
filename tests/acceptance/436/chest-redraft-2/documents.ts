import { chestDocument, chestGlb, CHEST_TRIANGLES } from '../../1914/fixtures.ts';
import { GlbWriter } from '../../435/import/fixtures.ts';
import { putEvidence } from '../../1938/helpers.ts';
import { CAMERA, material, obj, sceneOf, type JsonObject } from '../../434/export/helpers.ts';

export { CHEST_TRIANGLES };
export const CHEST_LODS = [CHEST_TRIANGLES, 1600, 500];
export const CHEST_MATERIAL = 'wood';
export const CHEST_METALLIC = 0.25;
export const chestRoughness = ([x, , z]: number[]): number => 0.6 + 0.2 * Math.sin(2 * Math.PI * 2.9 * (x! - z!) + 0.7);
export const HULL_SIZE = [1.1, 0.75, 0.6];

const MADE_HERE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
const meshAsset = (sha: string): JsonObject => ({ sha256: sha, kind: 'mesh', license: MADE_HERE });

export function chestDoc(evidence: string): JsonObject {
  const sha = putEvidence(evidence, chestGlb());
  const look = obj(chestDocument()['items'], 'the chest look\'s items');
  return sceneOf('chest-436', {
    cam: CAMERA,
    wood: { kind: 'material@1', params: obj(look['wood'], 'wood')['params']! },
    grain: { kind: 'gpu.material@1', params: obj(look['grain'], 'grain')['params']! },
    chest: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, material: CHEST_MATERIAL, at: { pos: [0, 0, 0] } },
  }, {
    requires: { modules: { scene3d: '^1', effects: '^1' } },
    assets: { chest_mesh: meshAsset(sha) },
    worlds: {
      yard: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed: 436, mode: 'dynamic',
        capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 8, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' }, checkpoint: { every: 60 },
        contact_materials: { oak: { friction: 0.6, restitution: 0, density: 700 } },
        shapes: { hull: { kind: 'box', half: HULL_SIZE.map((s) => s / 2) } },
        bodies: { chest: { kind: 'static', shapes: [{ shape: 'hull', contact_material: 'oak' }], pose: { pos: [0.5, 0.375, 0.25] } } },
      },
    },
  });
}

const MAPS = ['base_color', 'normal', 'metallic', 'roughness', 'emission'];
export const CHEST_EXPORT: JsonObject = {
  keep: { ids: 'extras' },
  jobs: {
    cut: { kind: 'unwrap', tool: 'xatlas@1.1.0', input: 'chest_mesh', out: 'chest_uv1', params: { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 } },
    look: { kind: 'bake', tool: 'deep-bake@1.0.0', input: 'chest_uv1', out: MAPS, params: { from: 'document', mode: 'atlas', maps: MAPS, size: 1024, uv: 'uv1', padding: 16 } },
    levels: { kind: 'simplify', tool: 'meshoptimizer@1.3.1', input: 'chest_uv1', out: 'chest_lods', params: { levels: CHEST_LODS.slice(1).map((max) => ({ ratio: 1, max_triangles: max })) } },
  },
  textures: { size: 1024, maps: MAPS, uv: 'uv1', mode: 'atlas' },
  lods: { from: 'jobs', levels: CHEST_LODS.map((triangles) => ({ triangles })) },
  collision: { from: 'yard', body: 'chest' },
};

export const CRATES = Array.from({ length: 24 }, (_, i) => [(i % 6) * 1.5, Math.floor(i / 6) * 1.25, i * 0.125]);
export function cratesDoc(): JsonObject {
  return sceneOf('crates-436', {
    cam: CAMERA,
    paint: material({ base_color: [0.6, 0.45, 0.3, 1], roughness: 0.8 }),
    crate: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: CRATES[0]! }, material: 'paint' },
    crates: { kind: 'instance@1', params: { of: ['crate'], pos: CRATES }, at: { pos: [0, 0, 0] } },
  });
}

export const SHEET_SIZE = [4, 0.5, 2];
export function sheetDoc(evidence: string, cap: number): JsonObject {
  const n = Math.ceil(Math.sqrt((cap * 1.1) / 2));
  const [width, height, depth] = SHEET_SIZE;
  const values: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) values.push((i / n) * width!, (height! / 2) * (1 + Math.sin((i / n) * 4 * Math.PI) * Math.cos((j / n) * 2 * Math.PI)), (j / n) * depth!);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i;
    indices.push(a, a + n + 1, a + n + 2, a, a + n + 2, a + 1);
  }
  const w = new GlbWriter({ scenes: [{ nodes: [0] }], nodes: [{ name: 'sheet', mesh: 0 }] });
  w.json['meshes'] = [{ name: 'sheet', primitives: [{ attributes: { POSITION: w.positions(values.map(Math.fround)) }, indices: w.indices(indices) }] }];
  const sha = putEvidence(evidence, w.build());
  return sceneOf('sheet-436', {
    cam: CAMERA,
    sheet: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  }, { assets: { sheet_mesh: meshAsset(sha) } });
}
