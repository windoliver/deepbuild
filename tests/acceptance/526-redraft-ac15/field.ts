import type { Vec3 } from '../1988/glb.ts';

export type Field = (x: number, y: number, z: number) => number;
export type Curve = (at: number) => number;

export const clamp = (v: number, low = 0, high = 1): number => Math.min(high, Math.max(low, v));
export const ease = (v: number): number => { const u = clamp(v); return u * u * (3 - 2 * u); };
export const mirrored = (f: Field): Field => (x, y, z) => f(-x, y, z);

const melt = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h * h * k) / 4; };
export const joined = (k: number, ...fields: Field[]): Field => (x, y, z) => { let d = fields[0]!(x, y, z); for (let i = 1; i < fields.length; i++) d = melt(d, fields[i]!(x, y, z), k); return d; };
export const paired = (k: number, f: Field): Field => joined(k, f, mirrored(f));
export const within = (k: number, a: Field, b: Field): Field => (x, y, z) => -melt(-a(x, y, z), -b(x, y, z), k);
export const without = (k: number, a: Field, b: Field): Field => (x, y, z) => -melt(-a(x, y, z), b(x, y, z), k);

export const ball = ([cx, cy, cz]: Vec3, [rx, ry, rz]: Vec3): Field => (x, y, z) => {
  const [u, v, w] = [(x - cx) / rx, (y - cy) / ry, (z - cz) / rz];
  const near = Math.hypot(u, v, w);
  return near < 1e-6 ? -Math.min(rx, ry, rz) : (near * (near - 1)) / Math.hypot(u / rx, v / ry, w / rz);
};
export const cone = ([ax, ay, az]: Vec3, [bx, by, bz]: Vec3, from: number, to: number): Field => {
  const [dx, dy, dz] = [bx - ax, by - ay, bz - az];
  const long = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const h = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / long);
    return Math.hypot(x - ax - h * dx, y - ay - h * dy, z - az - h * dz) - from - h * (to - from);
  };
};

export function eased(rows: readonly (readonly number[])[], value: number): Curve {
  const n = rows.length;
  const slope = (i: number): number => (rows[i + 1]![value]! - rows[i]![value]!) / (rows[i + 1]![0]! - rows[i]![0]!);
  const tangent = rows.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const [a, b] = [slope(i - 1), slope(i)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (at) => {
    if (at <= rows[0]![0]!) return rows[0]![value]!;
    if (at >= rows[n - 1]![0]!) return rows[n - 1]![value]!;
    const k = rows.findIndex((_, i) => rows[i + 1]![0]! >= at);
    const h = rows[k + 1]![0]! - rows[k]![0]!;
    const s = (at - rows[k]![0]!) / h;
    const [p, q] = [rows[k]![value]!, rows[k + 1]![value]!];
    return p * (1 + 2 * s) * (1 - s) ** 2 + tangent[k]! * h * s * (1 - s) ** 2 + q * s * s * (3 - 2 * s) + tangent[k + 1]! * h * s * s * (s - 1);
  };
}

const STEP = 0.002;
function smoothed(values: Float64Array, reach: number): Float64Array {
  let out = values;
  for (let pass = 0; pass < 3; pass++) out = out.map((_, i, all) => { const r = Math.min(reach, i, all.length - 1 - i); let sum = 0; for (let k = i - r; k <= i + r; k++) sum += all[k]!; return sum / (2 * r + 1); });
  return out;
}
export function loft(rows: [number, number, number, number, number, number][], round = 0.01, power = 2): Field {
  const [from, to] = [rows[0]![0], rows.at(-1)![0]];
  const count = Math.ceil((to - from) / STEP) + 1;
  const tables = [1, 2, 3, 4, 5].map((value) => { const c = eased(rows, value); return smoothed(Float64Array.from({ length: count + 1 }, (_, i) => c(from + i * STEP)), 6); });
  const read = (value: number, at: number): number => { const f = clamp((at - from) / STEP, 0, count - 1); const i = Math.floor(f); const t = tables[value]!; return t[i]! + (t[i + 1]! - t[i]!) * (f - i); };
  return (x, along, z) => {
    const u = x - read(0, along); const v = z - read(1, along);
    const wide = read(2, along); const deep = v > 0 ? read(3, along) : read(4, along);
    const [a, b] = [Math.abs(u / wide), Math.abs(v / deep)];
    const near = (a ** power + b ** power) ** (1 / power);
    const side = near < 1e-4 ? -Math.min(wide, deep) : (near - 1) / (near ** (1 - power) * Math.hypot(a ** (power - 1) / wide, b ** (power - 1) / deep));
    return -melt(-Math.max(side, -Math.min(wide, deep)), -Math.max(from - along, along - to), round);
  };
}
export const creases = (y0: number, reach: number, apart: number, deep: number, slant: number, facing: 1 | -1): Field => (x, y, z) =>
  deep * Math.exp(-(((y - y0) / reach) ** 2)) * ease(0.5 + (facing * z) / 0.07) * (0.75 + 0.25 * Math.sin(70 * x - 40 * z + 30 * y)) * Math.sin((2 * Math.PI * (y + slant * x + 0.008 * Math.sin(40 * x + 22 * z) + (0.2 * (y - y0) ** 2) / reach)) / apart);
export const worn = (f: Field, ...marks: Field[]): Field => (x, y, z) => marks.reduce((d, mark) => d - mark(x, y, z), f(x, y, z));
export const lying = (f: Field): Field => (x, y, z) => f(x, z, y);
export const placed = (f: Field, at: Vec3, outward: number): Field => {
  const [c, s] = [Math.cos(outward), Math.sin(outward)];
  return (x, y, z) => { const [dx, dy] = [x - at[0], y - at[1]]; return f(c * dx + s * dy, c * dy - s * dx, z - at[2]); };
};

export interface Surface { positions: Vec3[]; normals: Vec3[]; triangles: Vec3[] }
const CORNERS = Array.from({ length: 8 }, (_, i): Vec3 => [i & 1, (i >> 1) & 1, (i >> 2) & 1]);
const EDGES = CORNERS.flatMap((_, i) => [1, 2, 4].flatMap((bit) => (i & bit ? [] : [[i, i | bit] as [number, number]])));

export function meshed(f: Field, low: Vec3, high: Vec3, cell: number): Surface {
  const [nx, ny, nz] = low.map((v, c) => Math.ceil((high[c]! - v) / cell) + 1) as Vec3;
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  const values = new Float64Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) values[at(i, j, k)] = f(low[0] + i * cell, low[1] + j * cell, low[2] + k * cell);
  const slope = ([x, y, z]: Vec3): Vec3 => { const e = cell / 8; return [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)].map((d) => d / (2 * e)) as Vec3; };
  const out: Surface = { positions: [], normals: [], triangles: [] };
  const vertex = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const held = CORNERS.map(([a, b, c]) => values[at(i + a, j + b, k + c)]!);
    const crossed = EDGES.filter(([a, b]) => held[a]! < 0 !== held[b]! < 0);
    if (crossed.length === 0) continue;
    const middle = [0, 0, 0];
    for (const [a, b] of crossed) { const s = held[a]! / (held[a]! - held[b]!); middle.forEach((_, c) => { middle[c]! += (CORNERS[a]![c]! + s * (CORNERS[b]![c]! - CORNERS[a]![c]!)) / crossed.length; }); }
    let p = middle.map((v, c) => low[c]! + ([i, j, k][c]! + v) * cell) as Vec3;
    for (let round = 0; round < 2; round++) {
      const g = slope(p); const d = clamp(f(...p) / Math.max(0.25, g[0] ** 2 + g[1] ** 2 + g[2] ** 2), -cell / 3, cell / 3);
      p = p.map((v, c) => v - d * g[c]!) as Vec3;
    }
    const g = slope(p); const size = Math.hypot(...g);
    out.normals.push(g.map((v) => v / size) as Vec3);
    vertex[at(i, j, k)] = out.positions.push(p) - 1;
  }
  const strides = [1, nx, nx * ny] as const;
  for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) for (const axis of [0, 1, 2] as const) {
    const here = at(i, j, k);
    const inside = values[here]! < 0;
    if (inside === values[here + strides[axis]]! < 0) continue;
    const [u, v] = [strides[(axis + 1) % 3]!, strides[(axis + 2) % 3]!];
    const [a, b, c, d] = [vertex[here - u - v]!, vertex[here - v]!, vertex[here]!, vertex[here - u]!];
    out.triangles.push(...(inside ? [[a, b, c], [a, c, d]] : [[a, c, b], [a, d, c]]) as Vec3[]);
  }
  return out;
}
