import { add, dot, project, rayAt, rotate, scale, sub, towardSun, type Pinhole, type V3 } from '../428/reference.ts';
import type { Expected } from './match.ts';
import { perChannel, reflected, type Bare } from './reference.ts';

export const CAMERA: Pinhole = { position: [0, 0, 9], target: [0, 0, 0], fov: 40, size: [960, 768] };
export const SUN: V3 = [-25, 35, 0];
export const LUX = Math.PI;
export const PANEL: V3 = [1, 1, 0.02];
export const MATERIALS: Record<string, Bare> = {
  dielectric: { base: [0.8, 0.8, 0.8], metallic: 0, roughness: 0.5 },
  colored_dielectric: { base: [0.15, 0.4, 0.9], metallic: 0, roughness: 0.8 },
  colored_metal: { base: [0.95, 0.6, 0.25], metallic: 1, roughness: 0.9 },
  part_metal: { base: [0.5, 0.65, 0.3], metallic: 0.6, roughness: 0.95 },
};
const TURNS: V3[] = [[10, -30, 0], [0, 0, 0], [-13, 17, 0], [-25, 35, 0], [0, 55, 0]];
const EDGE_PX = 2;

export interface Panel { id: string; material: string; pos: V3; rot: V3 }
export const PANELS: Panel[] = Object.keys(MATERIALS).flatMap((material, row) =>
  TURNS.map((rot, column) => ({ id: `${material}_${column}`, material, pos: [(column - 2) * 1.2, (1.5 - row) * 1.2, 0] as V3, rot })));

export function expectedPixels(panel: Panel): Expected[] {
  const [right, up, n] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((axis) => rotate(panel.rot, axis)) as [V3, V3, V3];
  const face = add(panel.pos, scale(n, PANEL[2] / 2)); const reach = dot(sub(face, CAMERA.position), n);
  const l = towardSun(SUN); const m = MATERIALS[panel.material]!;
  const onFace = (px: number, py: number): [number, number] => {
    const d = rayAt(CAMERA, px, py); const p = sub(add(CAMERA.position, scale(d, reach / dot(d, n))), face);
    return [dot(p, right), dot(p, up)];
  };
  const outline = [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([a, b]) => project(CAMERA, add(face, add(scale(right, a! * PANEL[0]), scale(up, b! * PANEL[1])))));
  const span = (axis: 0 | 1): [number, number] => [Math.ceil(Math.min(...outline.map((p) => p[axis]))), Math.floor(Math.max(...outline.map((p) => p[axis])))];
  const out: Expected[] = [];
  for (let y = span(1)[0]; y < span(1)[1]; y++) for (let x = span(0)[0]; x < span(0)[1]; x++) {
    const corners = [x - EDGE_PX, x + 1 + EDGE_PX].flatMap((px) => [y - EDGE_PX, y + 1 + EDGE_PX].map((py) => onFace(px, py)));
    const inside = corners.every(([a, b]) => Math.abs(a) < PANEL[0] / 2 && Math.abs(b) < PANEL[1] / 2);
    const oneTriangle = [1, -1].every((side) => new Set(corners.map(([a, b]) => Math.sign(a - side * b))).size === 1);
    if (!inside || !oneTriangle) continue;
    const f = reflected(m, n, scale(rayAt(CAMERA, x + 0.5, y + 0.5), -1), l);
    out.push({ x, y, value: perChannel((c) => f[c]! * LUX) });
  }
  return out;
}
