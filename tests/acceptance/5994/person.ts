import { GlbWriter, axisAngle, type Quat } from '../1988/glb.ts';
import { ARM_OUT, JOINTS, body, jointIndex } from '../526-redraft-ac15/body.ts';
import { SKELETON } from '../944/rig.ts';
import { kgOf, type JsonObject } from './helpers.ts';

const ARM_IN = (ARM_OUT * 180) / Math.PI - 9;
const ELBOW = 14;
const TURNS: Record<string, Quat> = Object.fromEntries((['l', 'r'] as const).flatMap((s) => {
  const inward = s === 'l' ? -ARM_IN : ARM_IN;
  return [[`shoulder_${s}`, axisAngle('Z', inward / 2)], [`upper_arm_${s}`, axisAngle('Z', inward)], [`elbow_${s}`, axisAngle('X', -ELBOW / 2)], [`forearm_${s}`, axisAngle('X', -ELBOW)]] as [string, Quat][];
}));

export const STAND = 'stand';
export function standingPerson(seconds: number): Buffer {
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
  const input = w.accessor([[0], [seconds]], 'SCALAR', 5126, true);
  const turned = Object.entries(TURNS);
  w.json.animations = [{
    name: STAND,
    samplers: turned.map(([, q]) => ({ input, output: w.accessor([q, q], 'VEC4'), interpolation: 'LINEAR' })),
    channels: turned.map(([name], i) => ({ sampler: i, target: { node: jointIndex(name), path: 'rotation' } })),
  }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 5994: a standing person' };
  return w.bytes();
}

const SIZES: Record<string, { radius: number; length?: number }> = {
  pelvis: { radius: 0.1 }, spine: { radius: 0.085 }, chest: { radius: 0.09, length: 0.15 }, neck: { radius: 0.045 }, head: { radius: 0.085, length: 0.1 },
  upper_arm: { radius: 0.045 }, forearm: { radius: 0.04 }, thigh: { radius: 0.065 }, shin: { radius: 0.05 }, foot: { radius: 0.022 },
};
export const PERSON_MAP: JsonObject = Object.fromEntries(SKELETON.map((b) => [b.name === 'pelvis' ? 'hips' : b.name, {
  ...SIZES[b.name.replace(/_[lr]$/, '')]!, mass: kgOf(b.name), swing: [b.swing, b.swing], twist: b.twist, mode: 'free',
}]));
