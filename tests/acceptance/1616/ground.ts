import { createHash } from 'node:crypto';
import type { Json, V3 } from '../936-redraft-b/gltf.ts';

const G = 9.81;
const RATE = 120;
const SETTLE_STEPS = 3 * RATE;
const FLOOR_HALF = 100;

type Physics = (call: Json) => Json;
const physics = async (): Promise<Physics> =>
  ((await import(new URL('../../../packages/jobs/game/check/wasm.mjs', import.meta.url).href)) as { physics: Physics }).physics;

const shaOf = (asset: Buffer): string => createHash('sha256').update(asset).digest('hex');
const fromAsset = (shape: Json, asset: string): Json => (shape.from ? { ...shape, from: { ...shape.from, asset } } : shape);
const world = (parts: Json): Json => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], seed: 1616, mode: 'dynamic',
  capacity: { bodies: 8, shapes: 32, joints: 8, contacts: 256, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
  contact_materials: { steel: { friction: 0.8, restitution: 0, density: 1000 } }, ...parts,
});
const sceneOf = (asset: Buffer, parts: Json): Json => ({ worlds: { set: world(parts) }, 'physics.assets': { [shaOf(asset)]: asset.toString('base64') } });

export async function agreement(asset: Buffer, shape: Json): Promise<Json> {
  const shapes = { body: fromAsset(shape, shaOf(asset)) };
  const bodies = { body: { kind: 'static', shapes: [{ shape: 'body', contact_material: 'steel' }] } };
  return (await physics())({ call: 'agree', scene: sceneOf(asset, { shapes, bodies }), world: 'set', shapes: ['body'], grid: 64 });
}

function turned([x, y, z, w]: number[], [a, b, c]: V3): V3 {
  const [tx, ty, tz] = [2 * (y! * c - z! * b), 2 * (z! * a - x! * c), 2 * (x! * b - y! * a)];
  return [a + w! * tx + y! * tz - z! * ty, b + w! * ty + z! * tx - x! * tz, c + w! * tz + x! * ty - y! * tx];
}
const poseOf = (sample: Json | number[]): { pos: number[]; rot: number[] } =>
  (Array.isArray(sample) ? { pos: sample.slice(0, 3), rot: sample.slice(3) } : { pos: sample.pos, rot: sample.rot });

export interface Settled { sag: number; springSag: number }

export async function setDown(asset: Buffer, vehicle: Json): Promise<Record<string, Settled>> {
  const wheels = Object.entries(vehicle.body.vehicle.wheels as Record<string, Json>);
  const restingHeight = Math.max(...wheels.map(([, w]) => w.radius + w.suspension.rest - w.at[1]));
  const shapes = {
    floor: { kind: 'box', half: [FLOOR_HALF, 0.5, FLOOR_HALF] },
    ...Object.fromEntries(Object.entries(vehicle.shapes as Record<string, Json>).map(([name, shape]) => [name, fromAsset(shape, shaOf(asset))])),
  };
  const bodies = {
    ground: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'steel' }], pose: { pos: [0, -0.5, 0] } },
    car: { ...vehicle.body, shapes: (vehicle.body.shapes as Json[]).map((use) => ({ ...use, contact_material: 'steel' })), pose: { pos: [0, restingHeight, 0] }, sleep: false },
  };
  const outputs = { chassis: { from: 'car', read: 'pose' }, ...Object.fromEntries(wheels.map(([name]) => [name, { from: `car#${name}`, read: 'pose' }])) };
  const reply = (await physics())({ call: 'bake', scene: sceneOf(asset, { shapes, bodies, outputs }), world: 'set', track: [], steps: SETTLE_STEPS, frame_rate: `${RATE}/1`, read: ['car'] });
  if (reply.ok !== true) throw Error(`the delivered vehicle wasn't baked: ${JSON.stringify(reply).slice(0, 2000)}`);
  const last = (name: string) => poseOf((reply.outputs.series[name] as (Json | number[])[]).at(-1)!);
  const chassis = last('chassis');
  const back = [-chassis.rot[0]!, -chassis.rot[1]!, -chassis.rot[2]!, chassis.rot[3]!];
  return Object.fromEntries(wheels.map(([name, w]) => {
    const { pos } = last(name);
    const hub = turned(back, [pos[0]! - chassis.pos[0]!, pos[1]! - chassis.pos[1]!, pos[2]! - chassis.pos[2]!]);
    return [name, { sag: w.suspension.rest - (w.at[1] - hub[1]), springSag: G / (2 * Math.PI * w.suspension.hz) ** 2 }];
  }));
}
