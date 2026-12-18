import { Surface, coveredArea, gridLayout, pillowBox, shelfLayout, tube, writeGlb, type Joint, type V3 } from './gltf.ts';

export interface Fixture { mesh: Buffer; rigged?: Buffer; lod0?: Buffer; triangles: number }

export const CRATE_TRIANGLES = 48_000;
export function denseCrate(): Fixture {
  const s = new Surface();
  pillowBox(s, [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5], [60, 70, 60], 0.02);
  return { mesh: writeGlb(s, { name: 'crate' }), triangles: s.triangles };
}

export function threeMaterialCrate(): Fixture {
  const s = new Surface();
  pillowBox(s, [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5], [12, 12, 12], 0.02, (face) => Math.floor(face / 2));
  return { mesh: writeGlb(s, { name: 'crate', materials: 3 }), triangles: s.triangles };
}

export const LOW_FILL = 0.35;
export function lowFillCrate(): Fixture & { fill: number } {
  const s = new Surface();
  pillowBox(s, [-0.4, -0.4, -0.4], [0.4, 0.4, 0.4], [10, 10, 10], 0.015);
  const side = Math.sqrt(LOW_FILL / 6);
  const uv = gridLayout(s, 3, 1 / 3, side / 0.8);
  return { mesh: writeGlb(s, { name: 'crate' }), lod0: writeGlb(s, { name: 'crate', uv1: uv }), triangles: s.triangles, fill: coveredArea(s, uv) };
}

export const INTERIOR_TRIANGLES = 400;
export function sealedBoxCrate(): Fixture & { interior: string[] } {
  const s = new Surface();
  pillowBox(s, [-0.4, -0.4, -0.4], [0.4, 0.4, 0.4], [10, 10, 10], 0.015);
  const outside = s.triangles;
  pillowBox(s, [-0.1, -0.15, -0.2], [0.1, 0.15, 0.2], [2, 6, 11], 0, () => 1);
  const uv = shelfLayout(s, 1024, 512, 8).uv;
  return {
    mesh: writeGlb(s, { name: 'crate' }), lod0: writeGlb(s, { name: 'crate', uv1: uv }), triangles: s.triangles,
    interior: Array.from({ length: s.triangles - outside }, (_, i) => `1:${i}`),
  };
}

export const ARM_BONES = ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'];
export const HAND_BONES = ['LeftHand', 'RightHand'];
export const HEIGHT = 1.8;
export const GROUND_OFFSET = -0.9;

export interface Character extends Fixture { joints: Joint[]; fit: number; bounds: number; density: number; fill: number; heads: number }

export function character(headHeight: number, turnDegrees = 0): Character {
  const headBottom = HEIGHT - headHeight;
  const torsoTop = headBottom - 0.06;
  const armY = torsoTop - 0.08;
  const joints: Joint[] = [
    { name: 'Hips', at: [0, 0.88, 0], parent: -1 },
    { name: 'Spine', at: [0, 1.15, 0], parent: 0 },
    { name: 'Head', at: [0, headBottom, 0], parent: 1 },
    { name: 'LeftArm', at: [0.26, armY, 0], parent: 1 },
    { name: 'LeftForeArm', at: [0.55, armY, 0], parent: 3 },
    { name: 'LeftHand', at: [0.78, armY, 0], parent: 4 },
    { name: 'RightArm', at: [-0.26, armY, 0], parent: 1 },
    { name: 'RightForeArm', at: [-0.55, armY, 0], parent: 6 },
    { name: 'RightHand', at: [-0.78, armY, 0], parent: 7 },
    { name: 'LeftUpLeg', at: [0.11, 0.84, 0], parent: 0 },
    { name: 'LeftLeg', at: [0.11, 0.45, 0], parent: 9 },
    { name: 'LeftFoot', at: [0.11, 0.08, 0], parent: 10 },
    { name: 'RightUpLeg', at: [-0.11, 0.84, 0], parent: 0 },
    { name: 'RightLeg', at: [-0.11, 0.45, 0], parent: 12 },
    { name: 'RightFoot', at: [-0.11, 0.08, 0], parent: 13 },
  ];
  const s = new Surface();
  for (const side of [1, -1]) {
    const leg = side > 0 ? 9 : 12;
    tube(s, 1, [0.11 * side, 0, 0], 0.84, 0.085, 40, 30, (p) => (p[1] > 0.45 ? leg : p[1] > 0.08 ? leg + 1 : leg + 2));
    const arm = side > 0 ? 3 : 6;
    tube(s, 0, [0.26 * side, armY, 0], 0.64 * side, 0.055, 32, 24, (p) => (Math.abs(p[0]) < 0.55 ? arm : Math.abs(p[0]) < 0.78 ? arm + 1 : arm + 2));
  }
  tube(s, 1, [0, 0.88, 0], torsoTop - 0.88, 0.19, 64, 24, (p) => (p[1] < 1.15 ? 0 : 1));
  tube(s, 1, [0, headBottom, 0], headHeight, 0.11, 48, 12, () => 2);
  const layout = shelfLayout(s, 2048, 1024, 8);
  const fit = capsuleFit(s, joints, (name) => !ARM_BONES.includes(name));
  const bounds = capsuleFit(s, joints, () => true);
  const turn = (p: V3): V3 => {
    const a = (turnDegrees * Math.PI) / 180;
    return [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1] + GROUND_OFFSET, -p[0] * Math.sin(a) + p[2] * Math.cos(a)];
  };
  s.map(turn);
  const placed = joints.map((j) => ({ ...j, at: turn(j.at) }));
  return {
    mesh: writeGlb(s, { name: 'body' }),
    rigged: writeGlb(s, { name: 'body', joints: placed }),
    lod0: writeGlb(s, { name: 'body', joints: placed, uv1: layout.uv }),
    triangles: s.triangles, joints: placed, fit, bounds, density: layout.density, fill: layout.covered, heads: HEIGHT / headHeight,
  };
}

function capsuleFit(s: Surface, joints: Joint[], counts: (bone: string) => boolean): number {
  const xs: number[] = [];
  const zs: number[] = [];
  for (let v = 0; v < s.bone.length; v++) if (counts(joints[s.bone[v]!]!.name)) { xs.push(s.pos[3 * v]!); zs.push(s.pos[3 * v + 2]!); }
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  return Math.max(...xs.map((x, i) => Math.hypot(x - cx, zs[i]! - cz)));
}

export const DOOR = { width: 0.9, height: 2, thickness: 0.04, bulge: 0.004 } as const;
export function door(origin: 'hinge' | 'centre'): Fixture {
  const s = new Surface();
  pillowBox(s, [0, 0, -DOOR.thickness], [DOOR.width, DOOR.height, 0], [10, 20, 2], DOOR.bulge);
  const xs = s.pos.filter((_, i) => i % 3 === 0);
  const zs = s.pos.filter((_, i) => i % 3 === 2);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  s.map((p) => (origin === 'hinge' ? [p[0] - x0, p[1], p[2] - z1] : [p[0] - (x0 + x1) / 2, p[1], p[2] - (z0 + z1) / 2]));
  return { mesh: writeGlb(s, { name: 'door' }), triangles: s.triangles };
}

export const BRACKET = { x: 0.13, y: 0.1, z: 0.05 } as const;
export function bracket(): Fixture {
  const s = new Surface();
  pillowBox(s, [-BRACKET.x / 2, 0, -BRACKET.z / 2], [BRACKET.x / 2, BRACKET.y, BRACKET.z / 2], [4, 4, 2], 0);
  return { mesh: writeGlb(s, { name: 'bracket' }), triangles: s.triangles };
}
