import { add, cross, dot, gltfMaterial, list, rad, scale, trace, traceable, unit, worlds, type Gltf, type JsonObject, type V3 } from '../428/reference.ts';
import { F0_GUARD, reflectance, whiteLobe, type FilmedMetal, type Rgb } from './film-reference.ts';
import { WITHIN } from './helpers.ts';

export const SPHERES = ['Sphere298', 'Sphere203', 'Sphere261', 'Sphere122', 'Sphere82', 'Sphere188', 'Sphere8', 'Sphere192'] as const;
export const TURNS = [20, 50, 65] as const;
export const SIDE = 32;
export const PIXEL = 4e-5;
export const TOWARD_SUN: V3 = [0, 0, 1];
export const ILLUMINANCE = Math.PI / 100;
const AROUND_SUN = 57;
const EDGE = 2;
const DARKEST = 0.02;
const GUARDS = [F0_GUARD, 0];
const UP: V3 = [0, 1, 0];

export interface CloseUp { sphere: string; turn: number; metal: FilmedMetal; target: V3; toEye: V3; mirrored: (x: number, y: number) => number }
export const nameOf = ({ sphere, turn }: Pick<CloseUp, 'sphere' | 'turn'>): string => `${sphere} at ${turn}°`;

function fromSun(degrees: number): V3 {
  const [polar, around] = [rad(degrees), rad(AROUND_SUN)];
  return [Math.sin(polar) * Math.cos(around), Math.sin(polar) * Math.sin(around), Math.cos(polar)];
}

export function closeUps(file: Gltf, turns: readonly number[]): CloseUp[] {
  const nodes = list(file, 'nodes');
  const held = SPHERES.map((sphere) => nodes.findIndex((node) => node['name'] === sphere));
  const alone: Gltf = { ...file, json: { ...file.json, scene: 0, scenes: [{ nodes: held }] } };
  const [placed, traced] = [worlds(alone), traceable(alone)];
  return SPHERES.flatMap((sphere, k) => turns.map((turn) => {
    const { primitives } = list(file, 'meshes')[Number(nodes[held[k]!]!['mesh'])] as { primitives: JsonObject[] };
    const { base, roughness, iridescence } = gltfMaterial(file, Number(primitives[0]!['material'])).lobes;
    const [half, toEye] = [fromSun(turn), fromSun(2 * turn)];
    const centre = placed.get(held[k]!)!.map((row) => row[3]) as V3;
    const target = trace(traced, centre, half, () => true)!.p;
    const forward = scale(toEye, -1);
    const right = unit(cross(forward, UP));
    const mirrored = (x: number, y: number): number => {
      const across = add(scale(right, (x + 0.5 - SIDE / 2) * PIXEL), scale(cross(right, forward), (SIDE / 2 - y - 0.5) * PIXEL));
      const { n } = trace(traced, add(add(target, toEye), across), forward, (hit) => hit.front)!;
      return ILLUMINANCE * whiteLobe(roughness, dot(n, half), dot(n, TOWARD_SUN), dot(n, toEye));
    };
    return { sphere, turn, metal: { color: base, roughness, film: iridescence! }, target, toEye, mirrored };
  }));
}

export const HELD_PIXELS: [number, number][] = Array.from({ length: SIDE * SIDE }, (_, k): [number, number] => [k % SIDE, Math.floor(k / SIDE)])
  .filter((at) => at.every((v) => v >= EDGE && v < SIDE - EDGE));
interface Miss { off: number; said: string }
export function furthest(view: CloseUp, drawn: (x: number, y: number) => Rgb, metal = view.metal): Miss {
  const facing = Math.cos(rad(view.turn));
  const lobes = HELD_PIXELS.map(([x, y]) => view.mirrored(x, y));
  const byGuard = GUARDS.map((guard) => {
    const expected = reflectance(metal, facing, facing, guard);
    return HELD_PIXELS.reduce<Miss>((worst, [x, y], k) => {
      const share = drawn(x, y).map((v) => v / lobes[k]!);
      const off = share.every(Number.isFinite) ? Math.max(...share.map((v, c) => Math.abs(v - expected[c]!) / Math.max(expected[c]!, DARKEST))) : Infinity;
      return off <= worst.off ? worst : { off, said: `${nameOf(view)}, pixel (${x}, ${y}): reflects ${share.map((v) => v.toFixed(4)).join(', ')} for ${expected.map((v) => v.toFixed(4)).join(', ')}, off by ${(100 * off).toFixed(2)}%` };
    }, { off: 0, said: '' });
  });
  return byGuard.reduce((a, b) => (b.off < a.off ? b : a));
}
export const missesOf = (furthests: Miss[]): string[] => furthests.filter(({ off }) => !(off <= WITHIN)).map(({ said }) => said);
