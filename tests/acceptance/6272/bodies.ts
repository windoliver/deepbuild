import { createHash } from 'node:crypto';
import { carGlb, carParts, type Twist } from '../1616/car.ts';
import { assetScene, fromAsset, staticWorld, type Asset } from '../927/fixtures.ts';
import { boxPart, namedGlb, type Part } from '../927/gltf.ts';
import { cross, dot, sub, type JsonObject, type Scened, type Tri, type V3 } from '../927/helpers.ts';

const CROWN = 0.03;
const PANEL = 1.7;
export const MAX_HULLS = 8;
export const BODY = 'body';
export const WORLD = 'yard';

const HULL_HALF: V3 = [PANEL / 2, 0.3, PANEL];
const CABIN_HALF: V3 = [0.55, 0.25, PANEL / 2];
type Crown = (across: number, along: number) => number;
const parabolic: Crown = (v, w) => CROWN * (1 - (v * v + w * w) / 2);
const domed: Crown = (v, w) => CROWN * (1 - 0.45 * (v * v + w * w) - 0.1 * v * v * w * w);

interface Grid { across: number; hullRows: number; cabinRows: number }

function convexFan(at: (i: number) => V3, [a, b, c, d]: [number, number, number, number]): Tri[] {
  const [pa, pb, pc, pd] = [at(a), at(b), at(c), at(d)];
  const dBelowAbc = dot(cross(sub(pb, pa), sub(pc, pa)), sub(pd, pa)) <= 0;
  return dBelowAbc ? [[a, b, c], [a, c, d]] : [[b, c, d], [b, d, a]];
}

function cabinOnHull({ across: n, hullRows, cabinRows }: Grid, crown: Crown): Part {
  const positions: V3[] = [];
  const triangles: Tri[] = [];
  const add = (p: V3): number => positions.push(p.map(Math.fround) as V3) - 1;
  const quad = (a: number, b: number, c: number, d: number): void => { triangles.push(...convexFan((i) => positions[i]!, [a, b, c, d])); };
  const step = (i: number): number => -1 + (2 * i) / n;
  const rim: [number, number][] = [
    ...Array.from({ length: n }, (_, i): [number, number] => [step(i), -1]),
    ...Array.from({ length: n }, (_, i): [number, number] => [1, step(i)]),
    ...Array.from({ length: n }, (_, i): [number, number] => [step(n - i), 1]),
    ...Array.from({ length: n }, (_, i): [number, number] => [-1, step(n - i)]),
  ];
  const bulged = (half: V3, [u, v, w]: V3): V3 => [
    half[0] * u + (Math.abs(u) === 1 ? u * crown(v, w) : 0),
    half[1] * v + (Math.abs(v) === 1 ? v * crown(u, w) : 0),
    half[2] * w + (Math.abs(w) === 1 ? w * crown(u, v) : 0),
  ];
  const deck = (x: number, z: number): number => 2 * HULL_HALF[1] + crown(x / HULL_HALF[0], z / HULL_HALF[2]);
  const onHull = (p: V3): number => { const [x, y, z] = bulged(HULL_HALF, p); return add([x, y + HULL_HALF[1], z]); };
  const onCabin = (p: V3): number => { const [x, y, z] = bulged(CABIN_HALF, p); return add([x, p[1] === -1 ? deck(x, z) : y + 2 * HULL_HALF[1] + CROWN + CABIN_HALF[1], z]); };
  const ringsOf = (rows: number, on: (p: V3) => number): number[][] =>
    Array.from({ length: rows + 1 }, (_, r) => rim.map(([u, w]) => on([u, -1 + (2 * r) / rows, w])));
  const wall = (lower: number[], upper: number[]): void => lower.forEach((a, i) => { const j = (i + 1) % lower.length; quad(a, upper[i]!, upper[j]!, lower[j]!); });
  const lid = (ring: number[], v: 1 | -1, on: (p: V3) => number): void => {
    const known = new Map(rim.map(([u, w], i) => [`${u} ${w}`, ring[i]!]));
    const at = (i: number, j: number): number => { const key = `${step(i)} ${step(j)}`; if (!known.has(key)) known.set(key, on([step(i), v, step(j)])); return known.get(key)!; };
    for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) {
      const corners: [number, number, number, number] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
      quad(...(v === 1 ? corners : corners.toReversed() as [number, number, number, number]));
    }
  };
  const hull = ringsOf(hullRows, onHull);
  const cabin = ringsOf(cabinRows, onCabin);
  for (const rings of [hull, cabin]) for (let r = 0; r + 1 < rings.length; r += 1) wall(rings[r]!, rings[r + 1]!);
  wall(hull.at(-1)!, cabin[0]!);
  lid(hull[0]!, -1, onHull);
  lid(cabin.at(-1)!, 1, onCabin);
  return { positions, triangles };
}

export const CROWNED = cabinOnHull({ across: 4, hullRows: 4, cabinRows: 4 }, parabolic);
export const MANY_PLANES = cabinOnHull({ across: 6, hullRows: 6, cabinRows: 6 }, domed);

export const planesOf = ({ positions, triangles }: Part): Set<string> => new Set(triangles.map((t) => {
  const [a, b, c] = t.map((i) => positions[i]!) as [V3, V3, V3];
  const normal = cross(sub(b, a), sub(c, a));
  const up = normal.map((x) => x / Math.hypot(...normal));
  return [...up, dot(up, a)].map((x) => Math.round(x * 1e5)).join();
}));

export const assetOf = (glb: Buffer): Asset => ({ sha: createHash('sha256').update(glb).digest('hex'), glb, parts: {} });
export const bodyAsset = (part: Part): Asset => assetOf(namedGlb({ [BODY]: part }));
export const MERGED_CAR: Twist = { wheelsInBody: true };
export const mergedCar = (): Asset => assetOf(carGlb(MERGED_CAR));
export const mergedCarTriangles = (): number => carParts(MERGED_CAR).find((p) => p.name === BODY)!.triangles.length;
export const metreBar = (thick: number): Part => boxPart([-0.5, 0, 0], [0.5, thick, thick]);

export function hullsScene(asset: Asset, { shape = BODY, part = BODY, maxHulls = MAX_HULLS }: { shape?: string; part?: string; maxHulls?: number } = {}): Scened {
  const decompose: JsonObject = { kind: 'decompose', from: fromAsset(asset, part), max_hulls: maxHulls };
  return assetScene([asset], { [WORLD]: staticWorld({ [shape]: decompose }) });
}
