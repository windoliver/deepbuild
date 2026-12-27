import { AO } from '../526/gpu/helpers.ts';
import { ITEM, generatedHeads, headDoc, payload } from '../482/budgets/helpers.ts';
import { look, type JsonObject, type V3Item } from './helpers.ts';

export const SPAN = 60;
export const RAY_EFFECTS = ['shadows', 'reflections', 'ao', 'gi'];
const MOVERS = 12;
const FALLING = 8;

export const envelopeLook = (): JsonObject => ({ ...look({ tone: 'filmic' }), id: 'look-477', ao: AO, history: { mode: 'antialias', window: 8 } });

const matte = (base: V3Item, roughness: number): JsonObject => ({ kind: 'material@1', params: { base_color: [...base, 1], roughness } });
const box = (size: V3Item, pos: V3Item, material: string, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material, ...extra });
const CAMERA: JsonObject = { projection: 'perspective', position: [1.6, 2.3, 2.6], target: [0, 1.64, -0.01], fov: 30, near: 0.05, far: 20 };
const moverId = (k: number): string => `mover_${k}`;

function world(): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 477, mode: 'dynamic',
    capacity: { bodies: FALLING + 1, shapes: FALLING + 1, joints: 0, contacts: 256, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { ground: { friction: 0.6, restitution: 0 }, block: { friction: 0.5, restitution: 0, density: 500 } },
    shapes: { slab: { kind: 'box', half: [0.8, 0.02, 0.8] }, cube: { kind: 'box', half: [0.02, 0.02, 0.02] } },
    bodies: {
      ground: { kind: 'static', pos: [0, 1.5, 0], shapes: [{ shape: 'slab', contact_material: 'ground' }] },
      falling: { kind: 'dynamic', each: 'falling', shapes: [{ shape: 'cube', contact_material: 'block' }] },
    },
    outputs: { falling: { from: 'falling#*', read: 'pose', to: 'items/falling' } },
  };
}

function addedItems(): Record<string, JsonObject> {
  const items: Record<string, JsonObject> = {
    stand_mat: matte([0.4, 0.4, 0.45], 0.2),
    block_mat: matte([0.8, 0.45, 0.2], 0.6),
    stand: box([1.6, 0.04, 1.6], [0, 1.5, 0], 'stand_mat'),
    lamp: { kind: 'light.point@1', params: { power: 40, radius: 0.05, color: [1, 0.9, 0.8], range: 6, shadow: true }, at: { pos: [0.4, 2.1, 0.4] } },
    bounce: { kind: 'light.probe@1', params: { type: 'irradiance', size: [1.6, 1.2, 1.6] }, at: { pos: [0, 2, 0] } },
    haze: { kind: 'volume@1', params: { kind: 'fog', shape: 'box', size: [1.4, 0.5, 1.4], density: 0.3, edge: 0.5 }, at: { pos: [0, 1.75, 0] } },
    cube: box([0.04, 0.04, 0.04], [0, 0, 0], 'block_mat', { visible: false }),
    falling: {
      kind: 'instance@1',
      params: { of: ['cube'], ids: Array.from({ length: FALLING }, (_, k) => k), pos: Array.from({ length: FALLING }, (_, k) => [-0.35 + 0.1 * k, 1.9 + 0.05 * k, 0.25]), rot: Array.from({ length: FALLING }, () => [0, 0, 0, 1]) },
    },
    caption: { kind: 'text@1', params: { text: 'Every pass on at once', font: 'body', size: 24, box: { w: 400, h: 32 } }, at: { pos: [24, 24, 0] } },
  };
  for (let k = 0; k < MOVERS; k++) items[moverId(k)] = box([0.05, 0.05, 0.05], [-0.6, 1.545, -0.6 + 0.1 * k], 'block_mat');
  return items;
}

const crossing = (k: number): JsonObject => ({
  target: `items/${moverId(k)}/at/pos/0`, type: 'f32',
  keys: { k0: { t: '0s', value: -0.6, interp: 'linear' }, k1: { t: `${SPAN}s`, value: 0.6, interp: 'linear' } },
});

export interface EveryPass { doc: JsonObject; assets: { sha: string; bytes: Buffer } }
export function everyPassScene(size: [number, number], volume: boolean): EveryPass {
  const { hair } = generatedHeads();
  const doc = payload(headDoc({ sha: hair.sha, size, view: 'head', subsurface: true, strands: true, clip: 'turn', seconds: SPAN }));
  const items = doc['items'] as JsonObject;
  items['cam'] = { ...(items['cam'] as JsonObject), params: CAMERA };
  Object.entries(addedItems()).filter(([id]) => volume || id !== 'haze').forEach(([id, item], k) => { items[id] = { id, name: id, order: `b${String(k).padStart(4, '0')}`, ...item }; });
  return {
    doc: {
      ...doc, title: 'The combined envelope with rays', description: `${ITEM}: skin, hair, rays, fog, history, a physics world and text at once: a #477 acceptance fixture.`,
      light_policy: { rays: 'auto', effects: RAY_EFFECTS, ao: { length: 1 } }, worlds: { drop: world() },
      channels: Object.fromEntries(Array.from({ length: MOVERS }, (_, k) => [`cross_${k}`, crossing(k)])),
    },
    assets: { sha: hair.sha, bytes: hair.glb },
  };
}
