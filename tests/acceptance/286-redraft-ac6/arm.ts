import { GlbWriter, axisAngle, type Vec3 } from '../1988/glb.ts';
import type { Character } from '../526/gpu/walker.ts';

export const NODE = 'body';
export const CLIP = 'bend';
export const HALF = 0.1;
export const HEIGHT = 1;
export const RINGS = 5;
export const VERTICES = RINGS * 4;
export const OFFSET: Vec3 = [0.06, 0, 0];
export const LEAN: Vec3 = [0, 1, 0];

const CORNERS: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const unit = (a: number[]): Vec3 => { const l = Math.hypot(...a); return a.map((x) => x / l) as Vec3; };

export const positionAt = (vertex: number): Vec3 => {
  const [x, z] = CORNERS[vertex % 4]!;
  return [x * HALF, (Math.floor(vertex / 4) * HEIGHT) / (RINGS - 1), z * HALF];
};
export const ownNormalAt = (vertex: number): Vec3 => { const [x, z] = CORNERS[vertex % 4]!; return unit([x, 0, z]); };
export const leantNormalAt = (vertex: number): Vec3 => unit(ownNormalAt(vertex).map((x, c) => x + LEAN[c]!));

function triangles(): number[][] {
  const out: number[][] = [[0, 1, 2], [0, 2, 3]];
  for (let r = 0; r + 1 < RINGS; r++) for (let c = 0; c < 4; c++) {
    const a = r * 4 + c; const b = r * 4 + ((c + 1) % 4);
    out.push([a, a + 4, b], [b, a + 4, b + 4]);
  }
  const top = (RINGS - 1) * 4;
  return [...out, [top, top + 2, top + 1], [top, top + 3, top + 2]];
}

export function armOf(position: (vertex: number) => Vec3, normal: (vertex: number) => Vec3): Character {
  const w = new GlbWriter();
  const each = Array.from({ length: VERTICES }, (_, v) => v);
  const elbow = (v: number): number => [0, 0, 0.5, 1, 1][Math.floor(v / 4)]!;
  const across = (v: number): number[] => { const n = ownNormalAt(v); return [-n[2], 0, n[0], 1]; };
  const attributes = {
    POSITION: w.accessor(each.map(position), 'VEC3', 5126, true), NORMAL: w.accessor(each.map(normal), 'VEC3'), TANGENT: w.accessor(each.map(across), 'VEC4'),
    JOINTS_0: w.accessor(each.map(() => [0, 1, 0, 0]), 'VEC4', 5123), WEIGHTS_0: w.accessor(each.map((v) => [1 - elbow(v), elbow(v), 0, 0]), 'VEC4'),
  };
  const indices = w.accessor(triangles().flat().map((i) => [i]), 'SCALAR', 5125);
  const inverseBindMatrices = w.accessor([[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -HEIGHT / 2, 0, 1]], 'MAT4');
  w.json.nodes = [{ name: 'root', children: [1] }, { name: 'elbow', translation: [0, HEIGHT / 2, 0] }, { name: NODE, mesh: 0, skin: 0 }];
  w.json.scenes = [{ nodes: [0, 2] }];
  w.json.meshes = [{ name: NODE, primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: NODE, joints: [0, 1], inverseBindMatrices, skeleton: 0 }];
  const input = w.accessor([[0], [0.5], [1]], 'SCALAR', 5126, true);
  const output = w.accessor([0, 45, 90].map((deg) => axisAngle('X', deg)), 'VEC4');
  w.json.animations = [{ name: CLIP, samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 286 redraft of AC6: a skinned arm' };
  return { glb: w.bytes(), bones: ['root', 'elbow'], vertices: VERTICES };
}

export const STILL_ARM = armOf(positionAt, ownNormalAt);
const pushed = (v: number): Vec3 => positionAt(v).map((x, c) => x + OFFSET[c]!) as Vec3;
export const steppedArm = (keeping: readonly number[]): Character => armOf(pushed, (v) => (keeping.includes(v) ? ownNormalAt(v) : leantNormalAt(v)));
