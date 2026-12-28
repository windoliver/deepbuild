import { arr, num, str } from '../526/gpu/helpers.ts';
import { obj, passCountDoc, passLook, view3d, type JsonObject } from '../526-redraft-b/helpers.ts';
import { CHARACTER, COUNT_FRAME, FPS, VERTICES } from '../526-redraft-b/reference.ts';

export const AC2 = 'AC2 #286.3afa0968';
export const OP = 'swell';
export const SKIN = 'swelling_skin';
export const EIGHT_PASSES = ['cascade.0', 'cascade.1', 'cascade.2', 'color', 'local.spot_a.0', 'local.spot_b.0', 'local.spot_c.0', 'prepass'];

const SWELL: JsonObject = {
  kind: 'gpu.material@1',
  params: {
    kind: 'material', origin: 'composed', about: 'Pushes every vertex 5 mm out along its normal in bind space.',
    vertex_space: 'bind', offset_max: 0.01,
    inputs: { n: { type: 'vec3', from: { bind: 'normal' } } },
    steps: { out: { op: 'mul@1', args: { a: 'n', b: 0.005 } } },
    outputs: { vertex_offset: 'out' },
    cost: { ns_per_px: 50 },
  },
};

export function eightPassDoc(sha: string): JsonObject {
  const scene = passCountDoc(sha);
  const items = obj(scene['items'], 'the scene items');
  const character = obj(items[CHARACTER], `the ${CHARACTER} item`);
  const spot = obj(items['spot_a'], 'the spot_a item');
  const added = (id: string, k: number, item: JsonObject): JsonObject => ({ layer: character['layer']!, ...item, id, name: id, order: `b${String(k).padStart(4, '0')}` });
  return {
    ...scene, title: 'A walking character a material swells, drawn in eight passes',
    requires: { modules: { scene3d: '^1', effects: '^1' } },
    light_policy: { shadowed: { spots: 3 } },
    items: {
      ...items,
      spot_c: added('spot_c', 0, { ...spot, at: { pos: [0, 3, 0.8], rot: [-90, 0, 0] } }),
      [OP]: added(OP, 1, SWELL),
      [SKIN]: added(SKIN, 2, { kind: 'material@1', params: { base_color: [0.7, 0.6, 0.5, 1], roughness: 0.8, op: OP } }),
      [CHARACTER]: { ...character, material: SKIN },
    },
  };
}

export const eightPassCall = (doc: string, asset: { sha: string; path: string }): JsonObject =>
  view3d({ doc, asset, look: passLook(false), from: COUNT_FRAME, frames: 1, fps: FPS, extra: { counts: true, capture: [COUNT_FRAME], targets: ['final'] } });

export interface StepRow { pass: string; item: string; op: string; vertices: number }
export function vertexStepsOnCharacter(frame: JsonObject, what: string): StepRow[] {
  const rows = arr(obj(frame['counts'], `${what}: the frame's counts`)['vertex_steps'], `${what}: the frame's counts.vertex_steps`);
  return rows
    .map((r, i) => {
      const o = obj(r, `${what}: vertex_steps[${i}]`);
      return { pass: str(o['pass'], `${what}: vertex_steps[${i}].pass`), item: str(o['item'], `${what}: vertex_steps[${i}].item`), op: str(o['op'], `${what}: vertex_steps[${i}].op`), vertices: num(o['vertices'], `${what}: vertex_steps[${i}].vertices`) };
    })
    .filter((r) => r.item === CHARACTER && r.op === OP);
}
export const verticesOf = (rows: readonly StepRow[]): number => rows.reduce((s, r) => s + r.vertices, 0);
export function onceFailures(rows: readonly StepRow[]): string[] {
  if (verticesOf(rows) === VERTICES && rows.every((r) => r.pass === 'preskin')) return [];
  const passes = rows.map((r) => `${r.pass} (${r.vertices})`).join(', ') || 'none';
  return [`frame ${COUNT_FRAME}: ${OP}'s vertex steps ran on ${verticesOf(rows)} vertices of ${CHARACTER}, ${VERTICES} wanted once in the pre-skin; the passes they ran in: ${passes}`];
}
