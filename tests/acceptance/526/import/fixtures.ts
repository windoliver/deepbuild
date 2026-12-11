import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { axisAngle, translation, type Matrix } from '../../1988/glb.ts';
import { GlbWriter } from '../../435/import/fixtures.ts';
import { HERE, type JsonObject } from './helpers.ts';

interface Vertex { p: [number, number, number]; joints: number[]; weights: number[] }

function mat4s(w: GlbWriter, ms: Matrix[]): number {
  const view = w.view(Buffer.from(new Float32Array(ms.flat()).buffer));
  return w.accessor({ bufferView: view, componentType: 5126, count: ms.length, type: 'MAT4' });
}

function jointSet(w: GlbWriter, rows: number[][]): number {
  const view = w.view(Buffer.from(new Uint16Array(rows.flat()).buffer));
  return w.accessor({ bufferView: view, componentType: 5123, count: rows.length, type: 'VEC4' });
}

const slot = (v: number[], set: number): number[] => [0, 1, 2, 3].map((k) => v[set * 4 + k] ?? 0);

function skinnedPrimitive(w: GlbWriter, vertices: Vertex[]): JsonObject {
  const sets = vertices.some((v) => v.weights.length > 4) ? 2 : 1;
  const attributes: JsonObject = {
    POSITION: w.positions(vertices.flatMap((v) => v.p)),
    NORMAL: w.floats(vertices.flatMap(() => [0, 0, 1]), 'VEC3'),
  };
  for (let set = 0; set < sets; set++) {
    attributes[`JOINTS_${set}`] = jointSet(w, vertices.map((v) => slot(v.joints, set)));
    attributes[`WEIGHTS_${set}`] = w.floats(vertices.flatMap((v) => slot(v.weights, set)), 'VEC4');
  }
  return { attributes, indices: w.indices(vertices.map((_, i) => i)) };
}

const f32 = (m: Matrix): Matrix => Array.from(new Float32Array(m));

interface Rig { bytes: Buffer; ibms: Matrix[] | null; vertices: Vertex[]; skinJoints: number[] }
interface RigSpec { nodes: JsonObject[]; scene: number[]; meshNode: number; skinJoints: number[]; ibms: Matrix[] | null; vertices: Vertex[]; animations: ((w: GlbWriter) => JsonObject[]) | undefined }

function rig(spec: RigSpec): Rig {
  const nodes = spec.nodes.map((n, i) => (i === spec.meshNode ? { ...n, mesh: 0, skin: 0 } : { ...n }));
  const w = new GlbWriter({ asset: { version: '2.0', generator: 'acceptance 526 import' }, scenes: [{ nodes: spec.scene }], nodes });
  w.json['meshes'] = [{ name: 'skinned', primitives: [skinnedPrimitive(w, spec.vertices)] }];
  const ibms = spec.ibms ? spec.ibms.map(f32) : null;
  w.json['skins'] = [{ joints: spec.skinJoints, ...(ibms ? { inverseBindMatrices: mat4s(w, ibms) } : {}) }];
  if (spec.animations) w.json['animations'] = spec.animations(w);
  return { bytes: w.build(), ibms, vertices: spec.vertices, skinJoints: spec.skinJoints };
}

const one = (joint: number): Pick<Vertex, 'joints' | 'weights'> => ({ joints: [joint], weights: [1] });
const triangleOn = (influence: Pick<Vertex, 'joints' | 'weights'>): Vertex[] => [
  { p: [0, 0, 0], ...one(0) },
  { p: [1, 0, 0], ...influence },
  { p: [0, 1, 0], ...one(0) },
];

function starRig(joints: number, influence: Pick<Vertex, 'joints' | 'weights'>): Rig {
  const nodes: JsonObject[] = [{ name: 'root', children: Array.from({ length: joints - 1 }, (_, k) => k + 1) }];
  for (let k = 1; k < joints; k++) nodes.push({ name: `j${k}`, translation: [k * 0.01, 1, 0] });
  nodes.push({ name: 'body' });
  return rig({
    nodes, scene: [0, joints], meshNode: joints, skinJoints: Array.from({ length: joints }, (_, k) => k),
    ibms: Array.from({ length: joints }, (_, k) => (k === 0 ? translation([0, 0, 0]) : translation([-k * 0.01, -1, 0]))),
    vertices: triangleOn(influence), animations: undefined,
  });
}

export const sixInfluencesGlb = (): Buffer => starRig(6, { joints: [0, 1, 2, 3, 4, 5], weights: [0.25, 0.125, 0.125, 0.125, 0.125, 0.25] }).bytes;
export const fourInfluencesGlb = (): Buffer => starRig(6, { joints: [1, 2, 3, 4], weights: [0.25, 0.25, 0.25, 0.25] }).bytes;
export const bonesGlb = (joints: number): Buffer => starRig(joints, one(1)).bytes;

export const ORDER_ITEM_AT: [number, number, number] = [0.5, 0, -1];
export function jointOrderRig(): Rig {
  return rig({
    nodes: [
      { name: 'Rig Root', translation: [0, 1, 0], rotation: axisAngle('Z', 30), children: [4, 1] },
      { name: 'Bone', translation: [0, 0.5, 0], rotation: axisAngle('X', 45), children: [5] },
      { name: 'Bone', translation: [0, 1, 0], rotation: axisAngle('Z', 30), children: [3] },
      { translation: [0, 1, 0], rotation: axisAngle('Y', -60) },
      { name: 'Body Mesh!', translation: [5, 5, 5], scale: [2, 2, 2] },
      { name: '', translation: [0.2, 0, 0], scale: [1, 2, 1], children: [2] },
    ],
    scene: [0], meshNode: 4, skinJoints: [3, 2, 1],
    ibms: [translation([0, -3, 0]), translation([0, -2, 0]), translation([0, -1, 0])],
    vertices: [
      { p: [0, 0, 0], joints: [0], weights: [1] },
      { p: [1, 0, 0], joints: [1], weights: [1] },
      { p: [0, 1, 0], joints: [2], weights: [1] },
      { p: [1, 1, 0], joints: [0, 1, 2], weights: [0.5, 0.25, 0.25] },
      { p: [0, 1, 0], joints: [2], weights: [1] },
      { p: [1, 0, 0], joints: [1], weights: [1] },
    ],
    animations: undefined,
  });
}
export const JOINT_ORDER_BONES = [
  { id: 'rig_root', node: 0, name: 'Rig Root', joint: false },
  { id: 'bone_1', node: 1, name: 'Bone', joint: true },
  { id: 'bone_2', node: 2, name: 'Bone', joint: true },
  { id: 'node_3', node: 3, name: null, joint: true },
  { id: 'body_mesh_', node: 4, name: 'Body Mesh!', joint: false },
  { id: 'node_5', node: 5, name: '', joint: false },
];

const LEG_NODES: JsonObject[] = [
  { name: 'hip', translation: [0, 1, 0], children: [1, 3, 4, 5] },
  { name: 'knee', translation: [0.5, 0, 0], rotation: axisAngle('Z', 90) },
  { name: 'leg' },
  { name: 'toe_a', translation: [0, -1, 0.1] },
  { name: 'toe_b', translation: [0, -1, 0.2] },
  { name: 'toe_c', translation: [0, -1, 0.3] },
];
const LEG_VERTICES: Vertex[] = [
  { p: [0, 0, 0], joints: [0], weights: [1] },
  { p: [1, 0, 0], joints: [1], weights: [1] },
  { p: [0, 1, 0], joints: [0, 1], weights: [0.5, 0.5] },
];
type Animations = (w: GlbWriter) => JsonObject[];
const legRig = (ibms: boolean, animations?: Animations, vertices: Vertex[] = LEG_VERTICES, skinJoints = [0, 1]): Rig => rig({
  nodes: LEG_NODES, scene: [0, 2], meshNode: 2, skinJoints,
  ibms: ibms ? skinJoints.map(() => translation([0, 0, 0])) : null, vertices, animations,
});

function kneeAnimation(times: number[], values: number[], path: 'translation' | 'rotation', interpolation: string): Animations {
  return (w) => {
    const input = w.floats(times, 'SCALAR', { min: [Math.min(...times)], max: [Math.max(...times)] });
    const output = w.floats(values, path === 'rotation' ? 'VEC4' : 'VEC3');
    return [{ name: 'bend', samplers: [{ input, output, interpolation }], channels: [{ sampler: 0, target: { node: 1, path } }] }];
  };
}

export const CONFORMANCE: Record<string, () => Rig> = {
  'no-inverse-bind-matrices': () => legRig(false),
  'negative-input-time': () => legRig(true, kneeAnimation([-0.5, 0.5, 1], [0.5, 0, 0, 0.6, 0, 0, 0.7, 0, 0], 'translation', 'LINEAR')),
  'duplicate-input-time': () => legRig(true, kneeAnimation([0, 0.5, 0.5, 1], [0.5, 0, 0, 0.6, 0, 0, 0.6, 0, 0, 0.7, 0, 0], 'translation', 'LINEAR')),
  'non-unit-rotation-key': () => legRig(true, kneeAnimation([0, 1], [0, 0, 0, 1, 0, 0, 0, 2], 'rotation', 'LINEAR')),
  'one-key-cubicspline': () => legRig(true, kneeAnimation([0], [0, 0, 0, 0.5, 0, 0, 0, 0, 0], 'translation', 'CUBICSPLINE')),
  'fifth-influence': () => legRig(true, undefined, [
    { p: [0, 0, 0], joints: [0], weights: [1] },
    { p: [1, 0, 0], joints: [0, 1, 2, 3, 4], weights: [0.25, 0.25, 0.25, 0.125, 0.125] },
    { p: [0, 1, 0], joints: [1], weights: [1] },
  ], [0, 1, 3, 4, 5]),
};

interface ConformanceScene {
  scene: string;
  format_rules: Record<string, { imports: true } | { code: string; path: string }>;
  our_limits: Record<string, { code: string; count: number }>;
}
export const conformanceScene = (): ConformanceScene =>
  JSON.parse(readFileSync(join(HERE, 'fixtures', 'parity', 'io', 'gltf-conformance.scene'), 'utf8')) as ConformanceScene;
