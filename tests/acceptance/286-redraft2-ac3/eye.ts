import {
  aboutX, axisAngle, f32, frameOf, localOf, material, matrixGap, matrixOf, operator, patch, playedDoc, quatMultiply, skinnedGlb, step, trs, unit, valueOf, vec3, type JsonObject, type Skin,
  type V3, type Vec3,
} from './helpers.ts';

export const EYE = 'eye';
const CLIP = 'close';
const SPAN_S = 3;
export const EYE_FPS = 20;
export const EYE_FRAMES = 41;
export const CLOSURES = [{ frame: 0, closure: 0 }, { frame: 20, closure: 0.5 }, { frame: 40, closure: 1 }] as const;
const CLOSED_S = 2;
export const closureAt = (frame: number): number => Math.min(1, frame / EYE_FPS / CLOSED_S);

const RADII: V3 = [0.012, 0.01, 0.011];
const CENTRE: V3 = [0, 0.03, 0.06];
const LID_SCALE = 1.1;
const HEAD = quatMultiply(axisAngle('Y', 40), axisAngle('Z', 20));
const RAD = Math.PI / 180;

const onBall = (q: Vec3): Vec3 => q.map((x, k) => CENTRE[k]! + x * RADII[k]!) as Vec3;
const ballNormal = (p: Vec3): Vec3 => unit(p.map((x, k) => (x - CENTRE[k]!) / RADII[k]! ** 2));
function part(name: string, rows: number, columns: number, sphere: (u: number, v: number) => Vec3, lid: number): Skin {
  const s = patch((u, v) => onBall(sphere(u, v)), rows, columns, ballNormal);
  return { name, ...s, joints: s.positions.map(() => [1, 0, 0, 0]), weights: s.positions.map(() => [1, 0, 0, 0]), lid: s.positions.map(() => lid) };
}
const cap = (from: number, to: number) => (u: number, v: number): Vec3 => {
  const off = (from + (to - from) * u) * RAD; const round = v * 2 * Math.PI;
  return [Math.sin(off) * Math.cos(round), Math.sin(off) * Math.sin(round), Math.cos(off)];
};
const lidPatch = (u: number, v: number): Vec3 => {
  const across = (-85 + 170 * v) * RAD; const up = (25 + 150 * u) * RAD;
  return [LID_SCALE * Math.sin(across), LID_SCALE * Math.cos(across) * Math.sin(up), LID_SCALE * Math.cos(across) * Math.cos(up)];
};
export const eyeGlb = skinnedGlb(
  [{ name: 'neck', at: [0, 0, 0], children: [1] }, { name: 'head', at: [0, 0.01, 0], children: [2] }, { name: 'closure', at: [0, 0.02, 0] }],
  [part('pupil', 8, 64, cap(0, 12), 0), part('iris', 12, 64, cap(12, 30), 0), part('sclera', 60, 64, cap(30, 180), 0), part('lid', 60, 68, lidPatch, 1)],
  CLIP,
  [
    { joint: 1, times: [0, SPAN_S], rotations: [HEAD, HEAD] },
    { joint: 2, times: [0, CLOSED_S, SPAN_S], rotations: [axisAngle('X', 0), axisAngle('X', 90), axisAngle('X', 90)] },
  ],
);

const LID_COLOR: V3 = [0.72, 0.45, 0.36];
const lanes = (from: string, to: string): JsonObject => ({
  [`${to}_x`]: step('split@1', { x: from, pick: 'x' }), [`${to}_y`]: step('split@1', { x: from, pick: 'y' }), [`${to}_z`]: step('split@1', { x: from, pick: 'z' }),
  [to]: step('compose@1', { x: `${to}_x`, y: `${to}_y`, z: `${to}_z`, w: 'zero' }),
});
export const lidOperator = (): JsonObject => operator('Turns the lid about the ball\'s horizontal axis in the space where the ball is a unit sphere, by the turn of the bone `closure`.', {
  centre: vec3(CENTRE), radii: vec3(RADII), zero: f32(0), color: vec3(LID_COLOR),
  from_centre: step('sub@1', { a: 'bind_p', b: 'centre' }), on_sphere: step('div@1', { a: 'from_centre', b: 'radii' }), ...lanes('on_sphere', 'sphere'),
  turned: step('mul@1', { a: 'turn', b: 'sphere' }), turned_p: step('split@1', { x: 'turned', pick: 'xyz' }), scaled: step('mul@1', { a: 'turned_p', b: 'radii' }),
  placed: step('add@1', { a: 'scaled', b: 'centre' }), moved: step('sub@1', { a: 'placed', b: 'bind_p' }), offset: step('mul@1', { a: 'moved', b: 'lid' }),
  sphere_n: step('mul@1', { a: 'bind_n', b: 'radii' }), ...lanes('sphere_n', 'normal'),
  turned_n4: step('mul@1', { a: 'turn', b: 'normal' }), turned_n: step('split@1', { x: 'turned_n4', pick: 'xyz' }), ball_n: step('div@1', { a: 'turned_n', b: 'radii' }),
  n: step('mix@1', { a: 'bind_n', b: 'ball_n', t: 'lid' }),
}, { vertex_offset: 'offset', vertex_normal: 'n', base_color: 'color' }, {
  vertex_space: 'bind', offset_max: 0.02,
  inputs: {
    bind_p: { type: 'vec3', from: { bind: 'position' } }, bind_n: { type: 'vec3', from: { bind: 'normal' }, range: [-1, 1] },
    lid: { type: 'f32', from: { attribute: { name: '_lid', domain: 'point' } }, range: [0, 1] },
    turn: { type: 'mat4x4', from: { bone: { of: `${EYE}#closure`, what: 'rest_relative' } }, range: [-2, 2] },
  },
});

const POSED_CENTRE = ((): V3 => {
  const m = trs([0, 0.01, 0], HEAD, [1, 1, 1]); const [x, y, z] = [CENTRE[0], CENTRE[1] - 0.01, CENTRE[2]];
  return [0, 1, 2].map((r) => m[r]! * x + m[4 + r]! * y + m[8 + r]! * z + m[12 + r]!) as V3;
})();
export function eyeDoc(sha: string, sky: JsonObject, moved: boolean): JsonObject {
  return playedDoc({
    title: 'An eyelid that closes over an eyeball, the head turned and tilted', item: EYE, sha, clip: CLIP, span: SPAN_S,
    stage: {
      cam: {
        kind: 'camera@1',
        params: { projection: 'perspective', position: [POSED_CENTRE[0] + 0.03, POSED_CENTRE[1] + 0.012, POSED_CENTRE[2] + 0.11], target: POSED_CENTRE, fov: 18, near: 0.01, far: 5 },
      },
      sky, sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.97, 0.92] }, at: { rot: [-35, 10, 0] } },
      white: material({ base_color: [0.9, 0.88, 0.85, 1], roughness: 0.25 }), ring: material({ base_color: [0.1, 0.28, 0.42, 1], roughness: 0.25 }), black: material({ base_color: [0.01, 0.01, 0.01, 1], roughness: 0.2 }),
      ...(moved ? { closing: lidOperator() } : {}),
      lid_skin: material({ base_color: [...LID_COLOR, 1], roughness: 0.55, double_sided: true, ...(moved ? { op: 'closing' } : {}) }),
    },
    drawn: { materials: { sclera: 'white', iris: 'ring', pupil: 'black', lid: 'lid_skin' } },
  });
}

const world = (bone: string): string => `items/${EYE}#${bone}/world`;
export const EYE_BONES = [world('neck'), world('head'), world('closure')];
export function closureGaps(frames: Map<number, JsonObject>): string[] {
  return Array.from({ length: EYE_FRAMES }, (_, n) => n).flatMap((n) => {
    const what = `the eye at frame ${n}`;
    const [neck, head, closure] = EYE_BONES.map((path) => matrixOf(valueOf(frameOf(frames, n, what), path, what)));
    if (!neck || !head || !closure) return [`${what}: a bone's world is no matrix`];
    const closed = aboutX(localOf(head, closure)) / 90;
    const turned = matrixGap(localOf(neck, head), trs([0, 0.01, 0], HEAD, [1, 1, 1]));
    return [
      ...(Math.abs(closed - closureAt(n)) <= 1e-5 ? [] : [`${what}: the lid's closure is ${closed.toFixed(5)}, not ${closureAt(n)}`]),
      ...(turned <= 1e-5 ? [] : [`${what}: the head is off its turn of 40° and tilt of 20° by ${turned}`]),
    ];
  });
}
