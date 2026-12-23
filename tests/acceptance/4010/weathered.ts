import { FACE_TURN, LIT_FACE, call, faceFillingTheFrame, group, operator, paintedMetal, sceneDoc, step, type AovField, type JsonObject, type Size } from './helpers.ts';

export const SIZE: Size = [128, 128];
const METAL = [0.75, 0.7, 0.6];
const RUST = [0.35, 0.12, 0.04];
const SMOOTHEST = 0.7 * 0.3 + 0.05;
const ROUGHENS = 0.6;
const TILTS = 0.4;
const VARNISHED = 0.5;

const grain = group({ p: 'vec3<f32>', scale: 'f32' }, { cell: 'f32', fine: 'f32', ridges: 'f32' }, {
  q: step('mul@1', { a: 'p', b: 'scale' }),
  cell: step('voronoi_3d@1', { p: 'q', seed: 7, feature: 'f1' }),
  fine: step('fbm_3d@1', { p: 'q', seed: 3, octaves: 3 }),
  unread: step('ridge_3d@1', { p: 'q', seed: 5, octaves: 4 }),
  ridges: step('mul@1', { a: 'unread', b: 0.5 }),
});
const wear = group({ p: 'vec3<f32>', scale: 'f32' }, { wear: 'f32' }, {
  grains: call('grain', { p: 'p', scale: 'scale' }),
  soft: step('mul@1', { a: 'grains.fine', b: 0.3 }),
  raw: step('add@1', { a: 'grains.cell', b: 'soft' }),
  wear: step('smoothstep@1', { lo: 0.15, hi: 0.75, x: 'raw' }),
});
const weathered = group(
  { p: 'vec3<f32>', scale: 'f32', metal: 'vec3<f32>', rust: 'vec3<f32>' },
  { color: 'vec3<f32>', roughness: 'f32', normal: 'vec3<f32>', mask: 'vec4<f32>' },
  {
    worn: call('wear', { p: 'p', scale: 'scale' }),
    color: step('mix@1', { a: 'metal', b: 'rust', t: 'worn.wear' }),
    grit: step('const@1', { value: 0.7, type: 'f32' }),
    polish: step('mul@1', { a: 'grit', b: 0.3 }),
    smoothest: step('add@1', { a: 'polish', b: 0.05 }),
    roughens: step('mul@1', { a: 'worn.wear', b: ROUGHENS }),
    roughness: step('add@1', { a: 'smoothest', b: 'roughens' }),
    tilt: step('mul@1', { a: 'worn.wear', b: TILTS }),
    whole: step('const@1', { value: 1, type: 'f32' }),
    nothing: step('const@1', { value: 0, type: 'f32' }),
    normal: step('compose@1', { x: 'tilt', y: 'nothing', z: 'whole' }),
    painted: step('sub@1', { a: 'whole', b: 'worn.wear' }),
    varnished: step('mul@1', { a: 'painted', b: VARNISHED }),
    mask: step('compose@1', { x: 'whole', y: 'painted', z: 'varnished', w: 'nothing' }),
  },
);
export const WEATHERED_METAL: JsonObject = sceneDoc('weathered-metal', SIZE, 'showpiece', {
  ...LIT_FACE, grain, wear, weathered,
  finish: operator({
    P: step('position@1'),
    metal: step('const@1', { value: METAL, type: 'vec3<f32>' }),
    rust: step('const@1', { value: RUST, type: 'vec3<f32>' }),
    coarse: step('const@1', { value: 2.6, type: 'f32' }),
    scale: step('mul@1', { a: 'coarse', b: 1.3 }),
    idle: call('wear', { p: 'P', scale: 9 }),
    metalwork: call('weathered', { p: 'P', scale: 'scale', metal: 'metal', rust: 'rust' }),
  }, { base_color: 'metalwork.color', roughness: 'metalwork.roughness', normal: 'metalwork.normal', slab_mask: 'metalwork.mask' }, 50),
  painted_metal: paintedMetal('finish'),
  face: faceFillingTheFrame('painted_metal'),
});

export const wearShownBy = (mask: number[]): number => 1 - mask[1]!;
const turn = (FACE_TURN * Math.PI) / 180;
const awayFromTheFace = (normal: number[]): number => normal[0]! * Math.sin(turn) + normal[2]! * Math.cos(turn);
export function asTheGraphSays(field: AovField, value: number[], worn: number): { read: number[]; wanted: number[] } {
  if (field === 'base_color') return { read: value, wanted: METAL.map((metal, lane) => metal + (RUST[lane]! - metal) * worn) };
  if (field === 'roughness') return { read: value, wanted: [SMOOTHEST + ROUGHENS * worn] };
  if (field === 'normal') return { read: [Math.hypot(...value), awayFromTheFace(value)], wanted: [1, 1 / Math.hypot(1, TILTS * worn)] };
  return { read: value, wanted: [1, 1 - worn, VARNISHED * (1 - worn), 0] };
}
