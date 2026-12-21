import { GlbWriter } from '../1988/glb.ts';
import { applyPoint, boxVerts, buildGlb, channelsOf, palettes, quat, readGlb, skinOf, skinned, translate, unit, worldsAt, type V3, type Vert } from '../526/evaluation/rig.ts';
import { sha256, type JsonObject } from '../526/gpu/helpers.ts';
import { sceneDoc } from '../528/bounds/helpers.ts';
import { world } from '../2009/helpers.ts';

export const FPS = 4;
export const FRAMES = 3;
export const LIFT: V3 = [0, 0.03, 0];
const OFFSET_MAX = 0.04;
const COLUMNS = 6;
const ROWS = 4;
const BAD_PAST_X = 0.25;
const QUIET_NAN_BITS = 0x7fc00000;
const CLIP = 'wave';
const WORLD = 'yard';

export const FLAPS = { flap_zero: { op: 'zero_normal', at: [-0.6, 0, 0] as V3 }, flap_nan: { op: 'nan_normal', at: [0.3, 0, 0] as V3 } } as const;
export type Flap = keyof typeof FLAPS;
export const FLAP_IDS = Object.keys(FLAPS) as Flap[];
export const SLAB = 'slab';
const SLAB_AT: V3 = [0, -0.6, 0];

const sheet: Vert[] = Array.from({ length: ROWS * COLUMNS }, (_, v) => {
  const column = v % COLUMNS;
  const row = Math.floor(v / COLUMNS);
  return { p: [0.1 * column, 0.1 * row, 0.02 * Math.sin(column)], n: unit([0.3 + 0.05 * column, 0.1 * row - 0.15, 1]), w: [[column < 4 ? 'base' : 'hinge', 1]] };
});
const sheetTriangles = Array.from({ length: (ROWS - 1) * (COLUMNS - 1) }, (_, q) => {
  const a = Math.floor(q / (COLUMNS - 1)) * COLUMNS + (q % (COLUMNS - 1));
  return [a, a + 1, a + COLUMNS, a + 1, a + COLUMNS + 1, a + COLUMNS];
}).flat();
const flapGlb = buildGlb({
  nodes: [{ name: 'base' }, { name: 'hinge', parent: 'base', t: [0.35, 0, 0] }], joints: ['base', 'hinge'], verts: sheet, tris: sheetTriangles,
  animations: {
    [CLIP]: [
      { node: 'base', path: 'rotation', times: [0, 1], values: [quat([0, 1, 0], 20), quat([0, 1, 0], 80)] },
      { node: 'hinge', path: 'rotation', times: [0, 1], values: [quat([1, 0, 0], -10), quat([1, 0, 0], 50)] },
    ],
  },
});
const slabBox = boxVerts([-0.2, 0, -0.1], [0.2, 0.1, 0.1], () => []);
const slabGlb = ((): Buffer => {
  const w = new GlbWriter();
  const attributes = { POSITION: w.accessor(slabBox.verts.map((v) => v.p), 'VEC3', 5126, true), NORMAL: w.accessor(slabBox.verts.map((v) => v.n), 'VEC3') };
  const swell = w.accessor(slabBox.verts.map((v) => [0, v.p[1], 0]), 'VEC3', 5126, true);
  const indices = w.accessor(slabBox.tris.map((i) => [i]), 'SCALAR', 5125);
  w.json.nodes = [{ name: SLAB, mesh: 0 }];
  w.json.scenes = [{ nodes: [0] }];
  w.json.meshes = [{ name: SLAB, primitives: [{ attributes, indices, mode: 4, targets: [{ POSITION: swell }] }], extras: { targetNames: ['swell'] } }];
  return w.bytes();
})();
export const ASSETS = [flapGlb, slabGlb];
const FLAP_SHA = sha256(flapGlb);
const SLAB_SHA = sha256(slabGlb);

export interface Vertices { positions: number[][]; normals: number[][] }
const rig = readGlb(flapGlb);
const bind = skinOf(rig);
export const isBad = (v: number): boolean => bind.positions[v]![0]! > BAD_PAST_X;
export const FIRST_BAD = bind.positions.findIndex((_, v) => isBad(v));
const written = ([x, y, z]: number[]): number[] => [y!, z!, x!];
export function flapAt(flap: Flap, t: number, drawn: boolean): Vertices {
  const palette = palettes(bind, worldsAt(rig, channelsOf(rig, CLIP), t), translate(FLAPS[flap].at));
  const moved = drawn ? bind.positions.map((p) => p.map((x, i) => x + LIFT[i]!)) : bind.positions;
  const turn = (n: number[], v: number): number[] => {
    const joint = bind.jointsOf[v]![bind.weightsOf[v]!.indexOf(1)]!;
    const origin = applyPoint(palette[joint]!, [0, 0, 0]);
    return unit(applyPoint(palette[joint]!, n).map((x, i) => x - origin[i]!) as V3);
  };
  return { positions: skinned({ ...bind, positions: moved }, palette), normals: bind.normals.map((n, v) => turn(drawn && !isBad(v) ? written(n) : n, v)) };
}
export const slabAt = (lifted: boolean): number[][] => slabBox.verts.map((v) => v.p.map((x, i) => Math.fround(x) + SLAB_AT[i]! + (lifted ? LIFT[i]! : 0)));

const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
const lanes = (id: string, x: string): JsonObject => Object.fromEntries(['x', 'y', 'z'].map((c) => [`${id}${c}`, step('split@1', { x, pick: c })]));
const FLAGGED: JsonObject = { px: step('split@1', { x: 'p', pick: 'x' }), bad: step('gt@1', { a: 'px', b: BAD_PAST_X }), ...lanes('n', 'n') };
const ZERO_PAST_X: JsonObject = {
  ...FLAGGED, turned: step('compose@1', { x: 'ny', y: 'nz', z: 'nx' }), zero: step('const@1', { value: [0, 0, 0], type: 'vec3' }), written: step('select@1', { f: 'turned', t: 'zero', cond: 'bad' }),
};
const nanLane = (out: string, from: string): JsonObject => ({
  [`${out}_bits`]: step('bitcast@1', { x: from, to: 'u32' }), [`${out}_kept`]: step('select@1', { f: `${out}_bits`, t: 'quiet', cond: 'bad' }), [`${out}_out`]: step('bitcast@1', { x: `${out}_kept`, to: 'f32' }),
});
const NAN_PAST_X: JsonObject = {
  ...FLAGGED, quiet: step('const@1', { value: QUIET_NAN_BITS, type: 'u32' }), ...nanLane('x', 'ny'), ...nanLane('y', 'nz'), ...nanLane('z', 'nx'),
  written: step('compose@1', { x: 'x_out', y: 'y_out', z: 'z_out' }),
};
const operator = (about: string, origin: 'composed' | 'pack', steps: JsonObject, outputs: JsonObject, rest: JsonObject = {}): JsonObject =>
  ({ kind: 'gpu.material@1', params: { kind: 'material', origin, about, inputs: {}, steps, outputs, cost: { ns_per_px: 50 }, ...rest } });
const BIND_INPUTS: JsonObject = { p: { type: 'vec3', from: { bind: 'position' } }, n: { type: 'vec3', from: { bind: 'normal' } } };
const inBind = (about: string, origin: 'composed' | 'pack', steps: JsonObject, outputs: JsonObject, inputs: JsonObject = BIND_INPUTS): JsonObject =>
  operator(about, origin, { ...steps, lift: step('const@1', { value: LIFT, type: 'vec3' }) }, { vertex_offset: 'lift', ...outputs }, { vertex_space: 'bind', offset_max: OFFSET_MAX, inputs });
const shaded = (op: string): JsonObject => ({ kind: 'material@1', params: { base_color: [0.6, 0.6, 0.6, 1], roughness: 0.8, op } });
const mesh = (sha: string, pos: V3, material?: string): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos }, ...(material ? { material } : {}) });

const STAGE: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 3], target: [0, 0, 0], fov: 45, near: 0.05, far: 50 } },
  sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.7, 1], low: [0.7, 0.7, 0.7, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } },
};
const EXTRA: JsonObject = { requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' } };

export const invalidNormalsDoc = (): JsonObject => sceneDoc('invalid-normals-286', {
  title: 'Two flaps with invalid normals and a lifted slab', span: '2s', fps: FPS, assets: { flap: FLAP_SHA, slab: SLAB_SHA },
  items: {
    ...STAGE,
    zero_normal: inBind('Lifts each vertex, turns its normal, and writes a zero normal past x = 0.25 m.', 'composed', ZERO_PAST_X, { vertex_normal: 'written' }),
    nan_normal: inBind('Lifts each vertex, turns its normal, and writes a NaN normal past x = 0.25 m.', 'pack', NAN_PAST_X, { vertex_normal: 'written' }),
    lift_only: inBind('Lifts each vertex.', 'composed', {}, {}, {}),
    zero_mat: shaded('zero_normal'), nan_mat: shaded('nan_normal'), lift_mat: shaded('lift_only'),
    flap_zero: mesh(FLAP_SHA, FLAPS.flap_zero.at, 'zero_mat'), flap_nan: mesh(FLAP_SHA, FLAPS.flap_nan.at, 'nan_mat'), [SLAB]: mesh(SLAB_SHA, SLAB_AT, 'lift_mat'),
  },
  extra: { ...EXTRA, clips: { [CLIP]: { from_asset: { asset: 'flap', animation: CLIP } } }, placements: Object.fromEntries(FLAP_IDS.map((id) => [`${id}_waves`, { clip: CLIP, slots: { item: id }, start: '0s' }])) },
});

export const nanEmissionDoc = (origin: 'composed' | 'pack'): JsonObject => sceneDoc(`nan-emission-286-${origin}`, {
  title: 'The NaN steps written to emission', span: '2s', fps: FPS, assets: { flap: FLAP_SHA },
  items: {
    ...STAGE,
    nan_emission: operator('Writes the NaN normal\'s steps to emission.', origin, { ...NAN_PAST_X, p: step('position@1', { space: 'world' }), n: step('normal@1', { space: 'object' }) }, { emission: 'written' }),
    glow: shaded('nan_emission'), flap_glow: mesh(FLAP_SHA, [0, 0, 0], 'glow'),
  },
  extra: EXTRA,
});

export function colliderCall(doc: JsonObject): JsonObject {
  const yard = world({
    contact_materials: { ground: { friction: 0.8, restitution: 0, density: 1000 } }, shapes: { [SLAB]: { kind: 'mesh', from: { item: SLAB } } },
    bodies: { [SLAB]: { kind: 'static', shapes: [{ shape: SLAB, contact_material: 'ground' }] } },
  });
  return { call: 'built_shapes', scene: { ...doc, worlds: { [WORLD]: yard }, 'physics.assets': { [SLAB_SHA]: slabGlb.toString('base64') } }, world: WORLD };
}
