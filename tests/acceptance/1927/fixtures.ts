import type { JsonObject, JsonValue } from './helpers.ts';
import { symmetricProfile, type V2 } from './reference.ts';

export const WIDTH = 0.1;
export const CUBE = [1, 1, 1];
export const L_OUTLINE: V2[] = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];
export const NOTCH = { x: 1, z: 1, top: 1 };
export const PROFILE: V2[] = [[1, 0], [0.25, 0.25], [0, 1]];

const bevel = (params: JsonObject): JsonObject => ({ kind: 'mod.bevel@1', params: { width: WIDTH, ...params } });
const store = (name: string, field: string): JsonObject => ({ kind: 'mod.store@1', params: { name, domain: 'point', type: 'f32', field } });
export const cube = (...modifiers: JsonObject[]): JsonObject => ({ kind: 'slab@1', params: { size: CUBE }, modifiers });
export const lSlab = (...modifiers: JsonObject[]): JsonObject => ({ kind: 'slab@1', params: { outline: L_OUTLINE, thickness: 1 }, modifiers });

const asJson = (p: V2[]): JsonValue => p.map(([u, v]) => [u, v]);
export const profiled = (profile: V2[], more: JsonObject = {}): JsonObject => cube(bevel({ limit: 'all', profile: asJson(profile), ...more }));

export const TEN: V2[] = symmetricProfile(Array.from({ length: 5 }, (_, k) => [Math.cos((k * Math.PI) / 18), Math.sin((k * Math.PI) / 18)] as V2));

export const BAD_PROFILES: { id: string; what: string; item: JsonObject; names: { points: number[]; fields: string[] } }[] = [
  { id: 'profile_lopsided', what: 'the profile [[1, 0], [0.5, 0.2], [0, 1]], not the same from both ends', item: profiled([[1, 0], [0.5, 0.2], [0, 1]]), names: { points: [1], fields: [] } },
  { id: 'profile_outside', what: 'the profile [[1, 0], [0.5, 1.2], [0, 1]], outside the square', item: profiled([[1, 0], [0.5, 1.2], [0, 1]]), names: { points: [1], fields: [] } },
  { id: 'profile_first', what: 'the profile [[0.9, 0], [0.25, 0.25], [0, 1]], its first point wrong', item: profiled([[0.9, 0], [0.25, 0.25], [0, 1]]), names: { points: [0], fields: [] } },
  { id: 'profile_ten', what: 'a profile of 10 points', item: profiled(TEN), names: { points: [9], fields: ['profile'] } },
  { id: 'profile_segments', what: 'a valid profile beside segments', item: profiled(PROFILE, { segments: 2 }), names: { points: [], fields: ['segments'] } },
];

export const topBevel = (more: JsonObject = {}): JsonObject => bevel({ limit: 'parts', parts: ['top'], segments: 4, ...more });

export const BUILT: Record<string, JsonObject> = {
  cube_profile: profiled(PROFILE),
  cube_sharp: cube(topBevel({ miter: { inner: 'sharp' } })),
  cube_patch: cube(topBevel()),
  l_default: lSlab(topBevel()),
  l_sharp: lSlab(topBevel({ miter: { inner: 'sharp', outer: 'sharp' } })),
  l_patch: lSlab(topBevel({ miter: { inner: 'patch', outer: 'patch' } })),
  cube_cut: cube(bevel({ affect: 'vertices', limit: 'all' })),
  wear_zero: cube(store('wear', 'y'), bevel({ limit: 'weight', weight: 'wear' })),
  wear_half: cube(store('wear', '0.5 + 0.5 * y'), bevel({ limit: 'weight', weight: 'wear' })),
  l_profile_sharp: lSlab(bevel({ limit: 'parts', parts: ['top'], profile: asJson(PROFILE), miter: { inner: 'sharp', outer: 'sharp' } })),
};

export const VERTEX_REFUSALS: { id: string; what: string; item: JsonObject; field: string }[] = [
  { id: 'cut_segments', what: 'affect: vertices with segments: 2', item: cube(bevel({ affect: 'vertices', limit: 'all', segments: 2 })), field: 'segments' },
  { id: 'cut_angle', what: 'affect: vertices with limit: angle', item: cube(bevel({ affect: 'vertices', limit: 'angle' })), field: 'limit' },
];
