import { wavyGrid } from '../../1984-redraft-a/fixtures.ts';
import { GlbWriter } from '../../435/import/fixtures.ts';
import type { JsonObject } from '../../1729/helpers.ts';

const f32 = (v: number[]): number[] => Array.from(new Float32Array(v));
const repeat = (v: number[], n: number): number[] => Array.from({ length: n }, () => v).flat();

export function ridgeGlb(): Buffer {
  const grid = wavyGrid(12, 8, [-1.5, 0, -1], [3, 0.6, 2]);
  const w = new GlbWriter({ scenes: [{ nodes: [0] }], nodes: [{ name: 'ridge', mesh: 0 }] });
  w.json['meshes'] = [{ name: 'ridge', primitives: [{ attributes: { POSITION: w.positions(f32(grid.positions)), TEXCOORD_0: w.floats(f32(grid.uvs), 'VEC2') }, indices: w.indices(grid.indices) }] }];
  return w.build();
}

export const TARGETS = 52;
const TARGET_NAMES = Array.from({ length: TARGETS }, (_, k) => `shape_${String(k).padStart(2, '0')}`);
const delta = (count: number, k: number, salt: number, scale: number): number[] =>
  f32(Array.from({ length: count * 3 }, (_, i) => Math.sin((k + 1) * 12.9898 + i * 78.233 + salt * 37.719) * scale));
export const FACE_VERTICES = { face: 40, brows: 12, teeth: 8 } as const;
export function faceGlb(): Buffer {
  const w = new GlbWriter({ scenes: [{ nodes: [0] }], nodes: [{ name: 'face', mesh: 0 }] });
  const face = wavyGrid(7, 4, [-0.1, 1.5, 0], [0.2, 0.02, 0.15]);
  const brows = wavyGrid(5, 1, [-0.08, 1.62, 0.02], [0.16, 0.01, 0.02]);
  const teeth = wavyGrid(3, 1, [-0.03, 1.52, 0.05], [0.06, 0.005, 0.01]);
  const up = (n: number): number => w.floats(repeat([0, 1, 0], n), 'VEC3');
  const facePrim = {
    attributes: { POSITION: w.positions(f32(face.positions)), NORMAL: up(FACE_VERTICES.face) }, indices: w.indices(face.indices),
    targets: TARGET_NAMES.map((_, k) => ({ POSITION: w.positions(delta(FACE_VERTICES.face, k, 1, 0.01)), NORMAL: w.floats(delta(FACE_VERTICES.face, k, 2, 0.05), 'VEC3') })),
  };
  const browPrim = {
    attributes: { POSITION: w.positions(f32(brows.positions)) }, indices: w.indices(brows.indices),
    targets: TARGET_NAMES.map((_, k) => ({ POSITION: w.positions(delta(FACE_VERTICES.brows, k, 3, 0.005)) })),
  };
  const teethPrim = { attributes: { POSITION: w.positions(f32(teeth.positions)), NORMAL: up(FACE_VERTICES.teeth) }, indices: w.indices(teeth.indices) };
  w.json['meshes'] = [{ name: 'face', primitives: [facePrim, browPrim, teethPrim], weights: new Array(TARGETS).fill(0), extras: { targetNames: TARGET_NAMES } }];
  return w.build();
}

export interface Pair { name: string; differs: RegExp; a: Buffer; b: Buffer }
type Fill = (w: GlbWriter, which: 0 | 1) => { attributes: JsonObject; targets?: JsonObject[]; skinned?: boolean };
function triangleGlb(k: number, fill: Fill, which: 0 | 1): Buffer {
  const w = new GlbWriter({});
  const position = w.positions(f32([2 * k, 0, 0, 2 * k + 1, 0, 0, 2 * k, 1, 0]));
  const more = fill(w, which);
  const prim: JsonObject = { attributes: { POSITION: position, ...more.attributes }, indices: w.indices([0, 1, 2]), ...(more.targets ? { targets: more.targets } : {}) };
  w.json['meshes'] = [{ name: 'tri', primitives: [prim], ...(more.targets ? { weights: [0], extras: { targetNames: ['lift'] } } : {}) }];
  if (more.skinned) {
    w.json['nodes'] = [{ name: 'tri', mesh: 0, skin: 0 }, { name: 'root', children: [2] }, { name: 'tip', translation: [0, 1, 0] }];
    w.json['scenes'] = [{ nodes: [0, 1] }];
    const ibm = Buffer.from(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1]).buffer);
    w.json['skins'] = [{ joints: [1, 2], inverseBindMatrices: w.accessor({ bufferView: w.view(ibm), componentType: 5126, count: 2, type: 'MAT4' }) }];
  } else {
    w.json['nodes'] = [{ name: 'tri', mesh: 0 }];
    w.json['scenes'] = [{ nodes: [0] }];
  }
  return w.build();
}
const FILLS: [string, RegExp, Fill][] = [
  ['uv0', /TEXCOORD_0/, (w, i) => ({ attributes: { TEXCOORD_0: w.floats(i ? [0.25, 0.25, 0.75, 0.25, 0.25, 0.75] : [0, 0, 1, 0, 0, 1], 'VEC2') } })],
  ['normals', /NORMAL/, (w, i) => ({ attributes: { NORMAL: w.floats(f32(repeat(i ? [0, 0.6, 0.8] : [0, 0, 1], 3)), 'VEC3') } })],
  ['color', /COLOR_0/, (w, i) => ({ attributes: { COLOR_0: w.floats(repeat(i ? [0, 0, 1, 1] : [1, 0, 0, 1], 3), 'VEC4') } })],
  ['skin', /JOINTS_0|WEIGHTS_0/, (w, i) => ({
    attributes: {
      JOINTS_0: w.accessor({ bufferView: w.view(Buffer.from(repeat(i ? [1, 0, 0, 0] : [0, 1, 0, 0], 3))), componentType: 5121, count: 3, type: 'VEC4' }),
      WEIGHTS_0: w.floats(repeat(i ? [0.25, 0.75, 0, 0] : [0.5, 0.5, 0, 0], 3), 'VEC4'),
    },
    skinned: true,
  })],
  ['morph', /target/i, (w, i) => ({ attributes: {}, targets: [{ POSITION: w.positions(f32(i ? [0, 0, 0.1, 0, 0, 0.2, 0, 0, 0.3] : [0, 0, 0.1, 0, 0, 0.1, 0, 0, 0.1])) }] })],
];
export function pairs(): Pair[] {
  return FILLS.map(([name, differs, fill], k) => ({ name, differs, a: triangleGlb(k, fill, 0), b: triangleGlb(k, fill, 1) }));
}

export const GLASS: JsonObject = {
  base_color: [1, 1, 1, 1], roughness: 0.1, transmission: 1,
  absorption: { thickness: 0.02, attenuation: { color: [0.5, 0.8, 1], distance: 0.02 } },
  dispersion: 1, iridescence: { weight: 1, ior: 1.3, thickness: 400 }, specular_color: [1, 0, 0],
};
export const POLISH: JsonObject = { base_color: [0.8, 0.8, 0.8, 1], roughness: 0.3, specular_level: 0.7 };
export const box = (size: number[], pos: number[], material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
