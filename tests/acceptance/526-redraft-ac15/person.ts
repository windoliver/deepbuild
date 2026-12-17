import { GlbWriter, animationNamed, multiply, readAccessor, readGlb, worldMatrices, type Matrix, type Vec3 } from '../1988/glb.ts';
import { JOINTS, body, jointIndex } from './body.ts';
import { CYCLE_S, poseAt } from './gait.ts';

export const SPAN_S = 5.7;
const KEYS_PER_S = 60;
export const RIGHT_STRIKE_S = 2.3;
export const strideAt = (t: number): number => (t - RIGHT_STRIKE_S) / CYCLE_S;
export const keyTimes = Array.from({ length: Math.round(SPAN_S * KEYS_PER_S) + 1 }, (_, k) => k / KEYS_PER_S);

export function walkingPerson(): Buffer {
  const w = new GlbWriter();
  const { positions, normals, triangles, colors, joints, weights } = body();
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'), COLOR_0: w.accessor(colors, 'VEC3'),
    JOINTS_0: w.accessor(joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const inverseBindMatrices = w.accessor(JOINTS.map(({ at: [x, y, z] }) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]), 'MAT4');
  w.json.nodes = [
    ...JOINTS.map(({ name, parent, at }) => {
      const from = parent === null ? [0, 0, 0] : JOINTS[jointIndex(parent)]!.at;
      const children = JOINTS.flatMap((j, k) => (j.parent === name ? [k] : []));
      return { name, translation: at.map((v, c) => v - from[c]!), ...(children.length ? { children } : {}) };
    }),
    { name: 'person', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, JOINTS.length] }];
  w.json.materials = [{ name: 'cloth and skin', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.8 } }];
  w.json.meshes = [{ name: 'person', primitives: [{ attributes, indices, material: 0, mode: 4 }] }];
  w.json.skins = [{ name: 'person', joints: JOINTS.map((_, i) => i), inverseBindMatrices, skeleton: 0 }];
  const poses = keyTimes.map((t) => poseAt(strideAt(t)));
  const input = w.accessor(keyTimes.map((t) => [t]), 'SCALAR', 5126, true);
  const samplers = [
    { input, output: w.accessor(poses.map((p) => p.hips), 'VEC3'), interpolation: 'LINEAR' },
    ...JOINTS.map(({ name }) => ({ input, output: w.accessor(poses.map((p) => p.turns[name]!), 'VEC4'), interpolation: 'LINEAR' })),
  ];
  const channels = samplers.map((_, i) => ({ sampler: i, target: i === 0 ? { node: 0, path: 'translation' } : { node: i - 1, path: 'rotation' } }));
  w.json.animations = [{ name: 'walk', samplers, channels }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 526 redraft ac15: a walking person' };
  return w.bytes();
}

interface Posed { bones: Record<string, Matrix>; placed: (vertices: number[]) => Vec3[] }
export interface Posing { at: (t: number) => Posed; rest: number[][] }
export function posing(glb: Buffer): Posing {
  const g = readGlb(glb);
  const clip = animationNamed(g, 'walk')!;
  const skin = g.json.skins[0];
  const { POSITION, JOINTS_0, WEIGHTS_0 } = g.json.meshes[0].primitives[0].attributes;
  const [rest, joints, weights, bind] = [POSITION, JOINTS_0, WEIGHTS_0, skin.inverseBindMatrices].map((i) => readAccessor(g, i)) as [number[][], number[][], number[][], Matrix[]];
  const at = (t: number): Posed => {
    const worlds = worldMatrices(g, clip, t);
    const palette = (skin.joints as number[]).map((node, j) => multiply(worlds.get(node)!, bind[j]!));
    return {
      bones: Object.fromEntries((skin.joints as number[]).map((node) => [g.json.nodes[node].name, worlds.get(node)!])),
      placed: (vertices) => vertices.map((v) => [0, 1, 2].map((r) => joints[v]!.reduce((sum, j, k) => {
        const [m, p] = [palette[j]!, rest[v]!];
        return sum + weights[v]![k]! * (m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
      }, 0)) as Vec3),
    };
  };
  return { at, rest };
}
