import { GlbWriter } from '../../435/import/fixtures.ts';
import type { JsonObject } from './helpers.ts';

export const EXTRAS = {
  node: { batch: 7, weight: 0.25, hinged: true, label: 'lid', tags: ['oak', 'brass'], spec: { rev: 3, sealed: false }, note: null },
  mesh: { lod: 0, budget: 1.5, source: 'hand-written', ids: [11, 12] },
  material: { finish: 'satin', gloss: 0.625, layers: 2, waxed: true },
} satisfies Record<string, JsonObject>;
export const ATTRIBUTES = ['COLOR_0', 'NORMAL', 'POSITION', 'TEXCOORD_0', 'TEXCOORD_1'];
export const UV_SETS = 2;
export const VERTEX_COLORS = 1;
export const CURVE_KEYS = 4;

export function lidGlb(): Buffer {
  const w = new GlbWriter({
    scenes: [{ nodes: [0] }],
    materials: [{ name: 'lacquer', pbrMetallicRoughness: { baseColorFactor: [0.7, 0.45, 0.25, 1], metallicFactor: 0, roughnessFactor: 0.4 }, extras: EXTRAS.material }],
  });
  const positions = [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0.5, 0.2, 0.5];
  const attributes = {
    POSITION: w.positions(positions),
    NORMAL: w.floats([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 'VEC3'),
    TEXCOORD_0: w.floats([0, 0, 1, 0, 1, 1, 0, 1, 0.5, 0.5], 'VEC2'),
    TEXCOORD_1: w.floats([0.1, 0.1, 0.4, 0.1, 0.4, 0.4, 0.1, 0.4, 0.25, 0.25], 'VEC2'),
    COLOR_0: w.floats([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0.5, 0.5, 0.5, 1], 'VEC4'),
  };
  const indices = w.indices([0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0]);
  w.json['meshes'] = [{ name: 'lid', primitives: [{ attributes, indices, material: 0 }], extras: EXTRAS.mesh }];
  w.json['nodes'] = [{ name: 'lid', mesh: 0, translation: [0, 0.5, 0], extras: EXTRAS.node }];
  const input = w.floats([0, 0.5, 1, 1.5], 'SCALAR', { min: [0], max: [1.5] });
  const output = w.floats([
    0, 0, 0, 0, 0.5, 0, 0, 0.2, 0,
    0, 0.1, 0, 0, 0.6, 0, 0, 0.1, 0,
    0, -0.1, 0, 0, 0.7, 0, 0, -0.2, 0,
    0, 0, 0, 0, 0.5, 0, 0, 0, 0,
  ], 'VEC3');
  w.json['animations'] = [{ name: 'bob', samplers: [{ input, output, interpolation: 'CUBICSPLINE' }], channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] }];
  return w.build();
}
