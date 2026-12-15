import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOC as DOC_2248, FPS, evalCall, numbersOf, physics, runShow, scenario, sceneBake, showBin, showCall, unpresented, valueAt } from '../2248/helpers.ts';
import { isObject as isObjectReply } from '../191/helpers.ts';
import { world, type JsonObject, type JsonValue } from '../4356/helpers.ts';
import { camera } from '../1918/helpers.ts';

export { FPS, TIMEOUT, prebuild, prebuildShow, show, useTemp } from '../2248/helpers.ts';

export const CRITERIA = { 1: '#4812.90dcd404', 2: '#4812.c51ea6b3' } as const;

export const FORMATTED = 'shown';
export const PLAIN = 'whole';
export const FORMATTED_TEMPLATE = '{value:.1} °/s';
export const PLAIN_TEMPLATE = '{value} °/s';
export const textPath = (readout: string): string => `items/${readout}/params/text`;
export const SECOND_FRAME = FPS;
export const FRAMES = Array.from({ length: FPS + 1 }, (_, f) => f);
export const HASH_TIMES = [0, FPS / 2, FPS].map((f) => (f * 705_600_000) / FPS);

const SPIN_INERTIA = 0.5;
const SPIN_TORQUE = 1;

export function spinScene(readouts: Record<string, string>): JsonObject {
  const outputs: JsonObject = {};
  for (const id of Object.keys(readouts)) outputs[`to_${id}`] = { from: 'axle', read: 'joint_velocity', to: id };
  const rig = world({
    shapes: { ball: { kind: 'sphere', radius: 0.1 } },
    bodies: { wheel: { kind: 'dynamic', shapes: [{ shape: 'ball' }], pose: { pos: [0, 0, 0] }, mass: 1, inertia: [SPIN_INERTIA, SPIN_INERTIA, SPIN_INERTIA], sleep: false } },
    joints: { axle: { kind: 'hinge', a: 'world', b: 'wheel', frame_a: { anchor: [0, 0, 0], axis: [0, 0, 1] }, frame_b: { anchor: [0, 0, 0], axis: [0, 0, 1] }, motor: { mode: 'velocity', target: 10_000, max_torque: SPIN_TORQUE, hz: 10, damping_ratio: 1 } } },
    outputs,
  });
  const items: Record<string, JsonObject> = { cam: camera([0, 0, 6], [0, 0, 0]) };
  for (const [id, template] of Object.entries(readouts)) items[id] = { kind: 'overlay.text@1', params: { anchor: 'corner', role: 'readout', template } };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], i) => { withIds[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title: 'A spinning wheel and its readouts', description: 'A hinge turned by a constant 1 N·m writes its joint_velocity to readouts: a #4812 acceptance fixture.',
    size: [640, 360], camera: 'cam', transport: { span: '1s', frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1' } },
    worlds: { rig }, items: withIds,
  };
}

export const DOC = (n: number): string => DOC_2248(n).replace('2248', '4812');

export function playTexts(scene: JsonObject, doc: string, evidence: string, readouts: string[], frames: number[]): { presented: string; texts: Record<string, JsonValue | undefined>[] } {
  const replies = runShow(showBin('full'), scenario(evidence, [doc], [showCall(doc, scene), ...frames.map((f) => evalCall(doc, f, readouts.map(textPath)))]), 'the scene, played');
  return { presented: unpresented(replies[0]), texts: frames.map((_, i) => Object.fromEntries(readouts.map((r) => [r, valueAt(replies[1 + i], textPath(r))]))) };
}

export function writtenValues(scene: JsonObject, readout: string): { values: number[]; problems: string[] } {
  const [baked] = physics([sceneBake(scene, 120)]);
  return numbersOf(baked, `to_${readout}`, 'the scene\'s world baked 1 s');
}

export function frameHashes(scene: JsonObject, doc: string, evidence: string): { presented: string; hashes: string[]; reply: JsonValue | undefined } {
  const replies = runShow(showBin('full'), scenario(evidence, [doc], [showCall(doc, scene), { call: 'determinism', doc, display_hz: FPS, at_times: HASH_TIMES, compare: 'cross_machine' }]), 'the scene, recorded');
  const record = replies[1]?.['record'];
  const frames = isObjectReply(record) && Array.isArray(record['frames']) ? record['frames'] : [];
  const hashes = frames.map((f) => (isObjectReply(f) && isObjectReply(f['raster_2d']) ? String(f['raster_2d']['raw']) : ''));
  return { presented: unpresented(replies[0]), hashes, reply: replies[1] };
}

const HERE = dirname(fileURLToPath(import.meta.url));
export const baseHashes = (): string[] => (JSON.parse(readFileSync(join(HERE, 'base-frame-hashes.json'), 'utf8')) as { hashes: string[] }).hashes;
