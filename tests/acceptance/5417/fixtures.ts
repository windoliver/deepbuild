import { GlbWriter } from '../435/import/fixtures.ts';
import type { JsonObject } from '../435/import/helpers.ts';
import { readAccessor } from '../1988/glb.ts';
import { GLTF_RULES, multiply, negQ, quat, sampleChannel, trs, type Glb, type Matrix, type SamplerRules, type V3 } from '../526/evaluation/rig.ts';

export const ITEM = 'lidded';
export const NODE = 'lid';
export const LIGHT = `${ITEM}#light0`;
export const TURN_FADE = 'turn_fade';
export const GLOW = 'glow';
export const POINTER = {
  rotation: '/nodes/1/rotation',
  baseColor: '/materials/0/pbrMetallicRoughness/baseColorFactor',
  light: '/extensions/KHR_lights_punctual/lights/0/intensity',
} as const;
export const INTENSITY = 3;
export const AT_REST_COLOR = [0.5, 0.5, 0.5, 1];
export const ROTATION_ENDS_S = 1.5;
const AXIS: V3 = [0.2, 1, 0.1];

const SQUARE = [-0.2, 0, -0.2, 0.2, 0, -0.2, 0.2, 0, 0.2, -0.2, 0, 0.2];
const UP = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];

type Key = [string, number[], number[][], 'SCALAR' | 'VEC4'];

export function pointersGlb(): Buffer {
  const w = new GlbWriter({
    extensionsUsed: ['KHR_animation_pointer', 'KHR_lights_punctual'],
    extensions: { KHR_lights_punctual: { lights: [{ name: 'key', type: 'directional', intensity: INTENSITY, color: [1, 1, 1] }] } },
    scenes: [{ nodes: [0] }],
    materials: [{ name: 'paint', pbrMetallicRoughness: { baseColorFactor: AT_REST_COLOR, metallicFactor: 0, roughnessFactor: 0.6 } }],
  });
  w.json['meshes'] = [{ name: 'lid', primitives: [{ attributes: { POSITION: w.positions(SQUARE), NORMAL: w.floats(UP, 'VEC3') }, indices: w.indices([0, 2, 1, 0, 3, 2]), material: 0 }] }];
  w.json['nodes'] = [
    { name: 'stand', translation: [0, 0.5, 0], children: [1, 2] },
    { name: NODE, mesh: 0, translation: [0.3, 0, 0] },
    { name: 'lamp', rotation: quat([1, 0, 0], -60), extensions: { KHR_lights_punctual: { light: 0 } } },
  ];
  const clip = (name: string, keys: Key[]): JsonObject => {
    const samplers = keys.map(([, times, values, type]) => ({
      input: w.floats(times, 'SCALAR', { min: [times[0]!], max: [times[times.length - 1]!] }),
      output: w.floats(values.flat(), type),
      interpolation: 'LINEAR',
    }));
    const channels = keys.map(([pointer], sampler) => ({ sampler, target: { path: 'pointer', extensions: { KHR_animation_pointer: { pointer } } } }));
    return { name, samplers, channels };
  };
  w.json['animations'] = [
    clip(TURN_FADE, [
      [POINTER.rotation, [0, 0.35, ROTATION_ENDS_S], [quat(AXIS, 20), quat(AXIS, 140), negQ(quat(AXIS, 230))], 'VEC4'],
      [POINTER.baseColor, [0, 0.6, 1.25, 2], [[0.8, 0.2, 0.1, 1], [0.1, 0.7, 0.3, 1], [0.2, 0.3, 0.9, 0.5], [0.95, 0.9, 0.05, 1]], 'VEC4'],
    ]),
    clip(GLOW, [
      [POINTER.rotation, [0, 2], [[0, 0, 0, 1], quat(AXIS, 90)], 'VEC4'],
      [POINTER.light, [0, 0.8, 2], [[12], [40], [7]], 'SCALAR'],
    ]),
  ];
  return w.build();
}

export interface PointerTrack { pointer: string; times: number[]; values: number[][]; interpolation: string }
interface Anim { name: string; channels: { sampler: number; target: { path?: string; extensions?: { KHR_animation_pointer?: { pointer: string } } } }[]; samplers: { input: number; output: number; interpolation?: string }[] }

export function pointerTracks(g: Glb, name: string): PointerTrack[] {
  const anim = ((g.json.animations ?? []) as Anim[]).find((a) => a.name === name);
  if (!anim) throw Error(`the file holds no animation named ${name}`);
  return anim.channels.map((c) => {
    const s = anim.samplers[c.sampler]!;
    const pointer = c.target.extensions?.KHR_animation_pointer?.pointer ?? `node channel ${c.target.path ?? ''}`;
    return { pointer, times: readAccessor(g, s.input).map((r) => r[0]!), values: readAccessor(g, s.output), interpolation: s.interpolation ?? 'LINEAR' };
  });
}

export function sampled(track: PointerTrack, t: number, rules: SamplerRules = GLTF_RULES): number[] {
  const path = track.pointer.endsWith('/rotation') ? 'rotation' : 'value';
  return sampleChannel({ node: -1, path, times: track.times, values: track.values, interpolation: track.interpolation }, t, rules);
}

export interface State { world: Matrix; color: number[]; intensity: number }
interface FileNode { translation?: number[]; rotation?: number[]; scale?: number[] }

export function stateAt(g: Glb, animation: string | null, t: number, rules: SamplerRules = GLTF_RULES): State {
  const keyed = new Map((animation === null ? [] : pointerTracks(g, animation)).map((track) => [track.pointer, sampled(track, t, rules)]));
  const nodes = g.json.nodes as FileNode[];
  const local = (n: FileNode, r?: number[]): Matrix => trs(n.translation ?? [0, 0, 0], r ?? n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1]);
  const world = multiply(local(nodes[0]!), local(nodes[1]!, keyed.get(POINTER.rotation)));
  const material = (g.json.materials as { pbrMetallicRoughness: { baseColorFactor: number[] } }[])[0]!;
  const light = (g.json.extensions as { KHR_lights_punctual: { lights: { intensity: number }[] } }).KHR_lights_punctual.lights[0]!;
  return { world, color: keyed.get(POINTER.baseColor) ?? material.pbrMetallicRoughness.baseColorFactor, intensity: keyed.get(POINTER.light)?.[0] ?? light.intensity };
}
