import type { V3 } from '../936-redraft-b/gltf.ts';
import type { Shape } from '../6273/shapes.ts';

export type Triangle = [V3, V3, V3];

export const SPHERE = { radius: 0.5, rows: 36, columns: 72 } as const;
export const SOFT_BOX = { half: [0.5, 0.3, 0.2] as V3, soft: 0.19, across: 3, round: 5 } as const;
export const WHEEL = { radius: 0.35, half: 0.06, columns: 32 } as const;
export const SHEET = { side: 1, cells: 48, height: 0.1, waves: 2 } as const;

const turn = (k: number, of: number): number => (2 * Math.PI * (k % of)) / of;
const same = (a: V3, b: V3): boolean => a.every((x, k) => Math.fround(x) === Math.fround(b[k]!));

function sheetOf(rows: number, columns: number, at: (row: number, column: number) => V3): Triangle[] {
  const out: Triangle[] = [];
  for (let i = 0; i < rows; i += 1) for (let j = 0; j < columns; j += 1) {
    const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
    out.push([a, b, c], [a, c, d]);
  }
  return out.filter(([a, b, c]) => !same(a, b) && !same(b, c) && !same(c, a));
}

export function welded(triangles: Triangle[]): Shape {
  const seen = new Map<string, number>();
  const positions: V3[] = [];
  const faces = triangles.map((t) => t.map((p) => {
    const at = p.map((x) => Math.fround(x) + 0) as V3;
    const key = at.join();
    if (!seen.has(key)) { seen.set(key, positions.length); positions.push(at); }
    return seen.get(key)!;
  }) as V3);
  return { positions, faces };
}

export function fineSphere(): Shape {
  const { radius, rows, columns } = SPHERE;
  return welded(sheetOf(rows, columns, (i, k) => {
    const down = (Math.PI * i) / rows;
    const ring = i === 0 || i === rows ? 0 : radius * Math.sin(down);
    return [ring * Math.sin(turn(k, columns)), radius * Math.cos(down), ring * Math.cos(turn(k, columns))];
  }).map(([a, b, c]): Triangle => [a, c, b]));
}

export function softBox(): Shape {
  const { half, soft, across, round } = SOFT_BOX;
  const stops = (h: number): number[] => {
    const corner = Array.from({ length: round }, (_, i) => h - soft + soft * Math.tan((Math.PI / 4) * (1 - i / round)));
    const flat = Array.from({ length: across + 1 }, (_, i) => (h - soft) * (1 - (2 * i) / across));
    return [...corner, ...flat, ...corner.toReversed().map((x) => -x)];
  };
  const triangles = [0, 1, 2].flatMap((a) => [1, -1].flatMap((s) => {
    const [b, c] = [(a + 1) % 3, (a + 2) % 3];
    const [us, vs] = [stops(half[b]!).toReversed(), stops(half[c]!).toReversed()];
    const faces = sheetOf(vs.length - 1, us.length - 1, (i, j) => {
      const p: V3 = [0, 0, 0];
      [p[a], p[b], p[c]] = [s * half[a]!, us[j]!, vs[i]!];
      const inner = p.map((x, k) => Math.max(soft - half[k]!, Math.min(half[k]! - soft, x)));
      const out = p.map((x, k) => x - inner[k]!);
      const long = Math.hypot(...out);
      return inner.map((x, k) => x + (soft * out[k]!) / long) as V3;
    });
    return s > 0 ? faces : faces.map(([p, q, r]): Triangle => [p, r, q]);
  }));
  return welded(triangles);
}

export function wheel(): Shape {
  const { radius, half, columns } = WHEEL;
  const shoulder = 0.04;
  const arc = Array.from({ length: 7 }, (_, i): [number, number] => [half - shoulder + shoulder * Math.cos((Math.PI / 2) * (i / 6)), radius - shoulder + shoulder * Math.sin((Math.PI / 2) * (i / 6))]);
  const side: [number, number][] = [[half - 0.03, 0], [half - 0.03, 0.05], [half - 0.02, 0.12], [half - 0.01, 0.2], [half, 0.24], ...arc];
  const profile: [number, number][] = [...side, ...side.toReversed().map(([x, r]): [number, number] => [-x, r])];
  return welded(sheetOf(profile.length - 1, columns, (i, k) => {
    const [x, r] = profile[i]!;
    return [x, r * Math.cos(turn(k, columns)), -r * Math.sin(turn(k, columns))];
  }));
}

export function wavedSheet(): Shape {
  const { side, cells, height, waves } = SHEET;
  const wave = (x: number): number => Math.sin(2 * Math.PI * waves * x);
  return welded(sheetOf(cells, cells, (i, j) => [(j / cells - 0.5) * side, height * wave(i / cells) * wave(j / cells), (i / cells - 0.5) * side]).map(([a, b, c]): Triangle => [a, c, b]));
}
