import { join } from 'node:path';
import { ITEM, generatedHeads, headDoc, payload } from '../482/budgets/helpers.ts';
import { look as plainLook } from '../419/helpers.ts';
import { writeAsset } from '../526/gpu/helpers.ts';
import { box, channel, material, obj, writeJson, type JsonObject } from '../476/helpers.ts';

export const SECONDS = 60;
const CARRIED = 'carried';
const SIZE_THE_CHECK_ADMITS: [number, number] = [2560, 1600];
const WRITER = 'agent:thread-alpha';
const STAND_TOP = 1.45;
const BALL = 0.03;

const RAYS: JsonObject = {
  rays: 'auto', effects: ['shadows', 'reflections', 'ao', 'gi'], reflections: { max_roughness: 0.6 }, ao: { length: 1 }, gi: { bounces: 1 },
  per_sample: { shadow: 1, reflection: 1, ao: 1, gi: 1 },
};

const BESIDE: Record<string, JsonObject> = {
  stand_mat: material({ base_color: [0.45, 0.42, 0.38, 1], roughness: 0.15 }),
  red: material({ base_color: [0.6, 0.08, 0.06, 1], roughness: 0.5 }),
  stand: box([1.4, 0.04, 1.4], [0, STAND_TOP - 0.02, 0], { material: 'stand_mat' }),
  lamp: { kind: 'light.point@1', params: { power: 8, color: [1, 0.9, 0.8], radius: 0.03, range: 6, shadow: false }, at: { pos: [-0.35, 2.05, 0.35] } },
  bounce: { kind: 'light.probe@1', params: { type: 'irradiance', size: [1.4, 0.8, 1.4], irradiance: { spacing: 0.35, bounces: 1 } }, at: { pos: [0, STAND_TOP + 0.4, 0] } },
  haze: { kind: 'volume@1', params: { kind: 'fog', shape: 'box', size: [0.5, 0.3, 0.5], density: 0.3, albedo: [1, 1, 1], edge: 0 }, at: { pos: [-0.3, STAND_TOP + 0.15, -0.3] } },
  title: { kind: 'mark.text@1', params: { text: 'Envelope', font: 'body', size: 0.05, size_space: 'world', paint: { fill: { role: 'ink' } } }, at: { pos: [0.08, STAND_TOP + 0.2, -0.3] } },
  dropped: { kind: 'ball@1', params: { radius: BALL }, at: { pos: [-0.16, STAND_TOP + BALL, 0.02] }, material: 'red' },
  [CARRIED]: box([0.05, 0.05, 0.05], [0, STAND_TOP + 0.025, -0.3], { material: 'red' }),
};

const WORLD: JsonObject = {
  kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 477, mode: 'dynamic',
  capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 4, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
  contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
  shapes: { stand: { kind: 'box', half: [0.7, 0.02, 0.7] }, ball: { kind: 'sphere', radius: BALL } },
  bodies: {
    stand: { kind: 'static', shapes: [{ shape: 'stand', contact_material: 'm' }], pose: { pos: [0, STAND_TOP - 0.02, 0] } },
    dropped: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [-0.16, STAND_TOP + 0.4, 0.02] }, mass: 0.1 },
  },
  outputs: { dropped: { from: 'dropped', read: 'pose', to: 'items/dropped/at' } },
};

interface Run { seconds: number; warmup?: number; report?: ['frames'] }
export function envelopeCall(out: string, pixels: [number, number], { seconds, ...rest }: Run): JsonObject {
  const { hair } = generatedHeads();
  const asset = writeAsset(out, hair.glb);
  const head = headDoc({ sha: hair.sha, size: SIZE_THE_CHECK_ADMITS, view: 'head', subsurface: true, strands: true, clip: 'turn', seconds: SECONDS });
  const items: JsonObject = { ...obj(head['items'], 'the head\'s items') };
  Object.entries(BESIDE).forEach(([id, item], k) => { items[id] = { id, name: id, order: `b${String(k).padStart(4, '0')}`, ...item }; });
  const scene = payload({
    ...head, title: 'The combined envelope with rays', description: `Every pass on at once beside ray-traced light, around ${ITEM}: a #477 acceptance fixture.`,
    requires: { modules: { scene3d: '^1', physics: '^1' }, kinds: ['light.probe@1.1'] }, light_policy: RAYS, worlds: { world: WORLD }, items,
    channels: { carry: channel(`items/${CARRIED}/at/pos/0`, [[0, 0], [SECONDS, 0.15]]) },
  });
  return {
    call: 'envelope', look: { ...plainLook(), history: { mode: 'antialias', window: 8 } }, writer: WRITER, store: join(out, 'store'), scene: writeJson(out, 'scene', scene),
    assets: { [asset.sha]: asset.path }, render: { seconds, pixels }, ...rest,
  };
}
