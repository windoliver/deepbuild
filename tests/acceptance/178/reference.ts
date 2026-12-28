export type V3 = [number, number, number];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export interface Slab { id: string; min: V3; max: V3; albedo: V3 }
export interface BoxScene { slabs: Slab[]; position: V3; target: V3; fov: number; size: [number, number]; environment: number; bounces: number }
interface Hit { t: number; slab: Slab; normal: V3 }
function hitSlabs(o: V3, d: V3, slabs: Slab[]): Hit | null {
  let best: Hit | null = null;
  for (const s of slabs) {
    let t0 = 1e-9; let t1 = Infinity; let axis = -1; let sign = 0;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]!) < 1e-300) { if (o[k]! < s.min[k]! || o[k]! > s.max[k]!) { t0 = Infinity; break; } continue; }
      let a = (s.min[k]! - o[k]!) / d[k]!; let b = (s.max[k]! - o[k]!) / d[k]!;
      let sg = -1;
      if (a > b) { const c = a; a = b; b = c; sg = 1; }
      if (a > t0) { t0 = a; axis = k; sign = sg; }
      if (b < t1) t1 = b;
      if (t0 > t1) break;
    }
    if (t0 <= t1 && axis >= 0 && t0 < (best?.t ?? Infinity)) {
      const normal: V3 = [0, 0, 0]; normal[axis] = sign;
      best = { t: t0, slab: s, normal };
    }
  }
  return best;
}
function cosineAround(n: V3, u1: number, u2: number): V3 {
  const r = Math.sqrt(u1); const phi = 2 * Math.PI * u2;
  const x = r * Math.cos(phi); const y = r * Math.sin(phi); const z = Math.sqrt(Math.max(0, 1 - u1));
  const t: V3 = Math.abs(n[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0];
  const b: V3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  const bl = Math.hypot(...b); const bx: V3 = [b[0] / bl, b[1] / bl, b[2] / bl];
  const tx: V3 = [bx[1] * n[2] - bx[2] * n[1], bx[2] * n[0] - bx[0] * n[2], bx[0] * n[1] - bx[1] * n[0]];
  return [x * tx[0] + y * bx[0] + z * n[0], x * tx[1] + y * bx[1] + z * n[1], x * tx[2] + y * bx[2] + z * n[2]];
}
export function pathTraceBlocks(scene: BoxScene, block: number, pathsPerBlock: number, seed: number): V3[][] {
  const [w, h] = scene.size;
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  const f = unit(sub(scene.target, scene.position));
  const r = unit([f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0]);
  const u: V3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const focal = Math.max(w, h) / 2 / Math.tan((scene.fov * Math.PI) / 360);
  const rows: V3[][] = [];
  for (let by = 0; by < h / block; by++) {
    const row: V3[] = [];
    for (let bx = 0; bx < w / block; bx++) {
      const rand = mulberry32(seed ^ Math.imul(by * 4099 + bx + 1, 0x9e3779b1));
      const sum: V3 = [0, 0, 0];
      const side = Math.ceil(Math.sqrt(pathsPerBlock));
      for (let k = 0; k < side * side; k++) {
        const sx = bx * block + ((k % side) + rand()) / side * block; const sy = by * block + (Math.floor(k / side) + rand()) / side * block;
        const a = (sx - w / 2) / focal; const b = -(sy - h / 2) / focal;
        let d = unit([f[0] + a * r[0] + b * u[0], f[1] + a * r[1] + b * u[1], f[2] + a * r[2] + b * u[2]]);
        let o: V3 = [...scene.position];
        const through: V3 = [1, 1, 1];
        for (let bounce = 0; bounce <= scene.bounces; bounce++) {
          const hit = hitSlabs(o, d, scene.slabs);
          if (!hit) { for (let c = 0; c < 3; c++) sum[c] = sum[c]! + through[c]! * scene.environment; break; }
          if (bounce === scene.bounces) break;
          for (let c = 0; c < 3; c++) through[c] = through[c]! * hit.slab.albedo[c]!;
          o = [o[0] + d[0] * hit.t + hit.normal[0] * 1e-9, o[1] + d[1] * hit.t + hit.normal[1] * 1e-9, o[2] + d[2] * hit.t + hit.normal[2] * 1e-9];
          d = cosineAround(hit.normal, rand(), rand());
        }
      }
      row.push([sum[0] / (side * side), sum[1] / (side * side), sum[2] / (side * side)]);
    }
    rows.push(row);
  }
  return rows;
}

export interface Prism { vertices: [number, number][]; lineX: number; lineZ: number }
function refract2(d: [number, number], n: [number, number], eta: number): [number, number] | null {
  const c = -(d[0] * n[0] + d[1] * n[1]);
  const k = 1 - eta * eta * (1 - c * c);
  if (k < 0) return null;
  return [eta * d[0] + (eta * c - Math.sqrt(k)) * n[0], eta * d[1] + (eta * c - Math.sqrt(k)) * n[1]];
}
function prismFaces(p: Prism): { a: [number, number]; b: [number, number]; n: [number, number] }[] {
  const cx = (p.vertices[0]![0] + p.vertices[1]![0] + p.vertices[2]![0]) / 3; const cz = (p.vertices[0]![1] + p.vertices[1]![1] + p.vertices[2]![1]) / 3;
  return [[0, 1], [1, 2], [2, 0]].map(([i, j]) => {
    const a = p.vertices[i!]!; const b = p.vertices[j!]!; const e = [b[0] - a[0], b[1] - a[1]]; const l = Math.hypot(e[0]!, e[1]!);
    let n: [number, number] = [e[1]! / l, -e[0]! / l];
    if (n[0] * ((a[0] + b[0]) / 2 - cx) + n[1] * ((a[1] + b[1]) / 2 - cz) < 0) n = [-n[0], -n[1]];
    return { a, b, n };
  });
}
function firstFace(p: Prism, o: [number, number], d: [number, number], skip: number): { t: number; k: number; at: [number, number] } | null {
  let best: { t: number; k: number; at: [number, number] } | null = null;
  prismFaces(p).forEach((f, k) => {
    if (k === skip) return;
    const e = [f.b[0] - f.a[0], f.b[1] - f.a[1]]; const den = d[0] * e[1]! - d[1] * e[0]!;
    if (Math.abs(den) < 1e-15) return;
    const w = [f.a[0] - o[0], f.a[1] - o[1]];
    const t = (w[0]! * e[1]! - w[1]! * e[0]!) / den; const s = (w[0]! * d[1] - w[1]! * d[0]) / den;
    if (t > 1e-12 && s >= 0 && s <= 1 && (!best || t < best.t)) best = { t, k, at: [o[0] + d[0] * t, o[1] + d[1] * t] };
  });
  return best;
}
export function prismLanding(p: Prism, x: number, ior: number): { entry: number; xAtLine: number } | null {
  const o: [number, number] = [x, 10]; const d: [number, number] = [0, -1];
  const faces = prismFaces(p);
  const a = firstFace(p, o, d, -1);
  if (!a) return null;
  const inside = refract2(d, faces[a.k]!.n, 1 / ior);
  if (!inside) return null;
  const b = firstFace(p, a.at, inside, a.k);
  if (!b) return null;
  const n = faces[b.k]!.n;
  const outside = refract2(inside, [-n[0], -n[1]], ior);
  if (!outside || outside[1] >= 0) return null;
  const t = (p.lineZ - b.at[1]) / outside[1];
  return { entry: a.k, xAtLine: b.at[0] + outside[0] * t };
}
export function prismImageX(p: Prism, ior: number, entry: number, x0: number, x1: number): number {
  const a = prismLanding(p, x0, ior); const b = prismLanding(p, x1, ior);
  if (!a || !b || a.entry !== entry || b.entry !== entry) throw Error(`the prism's reference trace leaves face ${entry} between x = ${x0} and ${x1}`);
  return x0 + (p.lineX - a.xAtLine) * (x1 - x0) / (b.xAtLine - a.xAtLine);
}

const lowbias32 = (v: number): number => {
  let x = v >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
};
export const mix32 = (h: number, v: number): number => lowbias32((h ^ v) >>> 0);
export function reverse32(v: number): number {
  let x = v >>> 0;
  x = ((x >>> 1) & 0x55555555) | ((x & 0x55555555) << 1);
  x = ((x >>> 2) & 0x33333333) | ((x & 0x33333333) << 2);
  x = ((x >>> 4) & 0x0f0f0f0f) | ((x & 0x0f0f0f0f) << 4);
  x = ((x >>> 8) & 0x00ff00ff) | ((x & 0x00ff00ff) << 8);
  return ((x >>> 16) | (x << 16)) >>> 0;
}
function laineKarras(v: number, seed: number): number {
  let x = (v + seed) >>> 0;
  x ^= Math.imul(x, 0x6c50b47c) >>> 0; x >>>= 0;
  x ^= Math.imul(x, 0xb82f1e52) >>> 0; x >>>= 0;
  x ^= Math.imul(x, 0xc7afe638) >>> 0; x >>>= 0;
  x ^= Math.imul(x, 0x8d22f6e6) >>> 0;
  return x >>> 0;
}
export const owen32 = (v: number, seed: number): number => reverse32(laineKarras(reverse32(v), seed));
const SOBOL1: number[] = (() => {
  const v: number[] = [0x80000000];
  for (let k = 1; k < 32; k++) v.push((v[k - 1]! ^ (v[k - 1]! >>> 1)) >>> 0);
  return v;
})();
export function sobol32(index: number, dim: 0 | 1): number {
  if (dim === 0) return reverse32(index);
  let x = 0; let i = index >>> 0; let k = 0;
  while (i) { if (i & 1) x = (x ^ SOBOL1[k]!) >>> 0; i >>>= 1; k++; }
  return x >>> 0;
}
export function pixelSeed(seed: number, frame: number, x: number, y: number): number {
  const lo = seed % 4_294_967_296; const hi = Math.floor(seed / 4_294_967_296);
  return mix32(mix32(mix32(mix32(mix32(0, lo), hi), frame), x), y);
}
export function samplerValue(seed: number, frame: number, x: number, y: number, index: number, group: number, dim: 0 | 1): number {
  const g = mix32(pixelSeed(seed, frame, x, y), group);
  return owen32(sobol32(owen32(index, mix32(g, 0)), dim), mix32(g, dim + 1));
}

export function netFailures(points: [number, number][], m: number): string[] {
  const out: string[] = [];
  for (let a = 0; a <= m; a++) {
    const b = m - a; const counts = new Uint32Array(1 << m);
    for (const [u, v] of points) {
      const i = a === 0 ? 0 : u >>> (32 - a); const j = b === 0 ? 0 : v >>> (32 - b);
      counts[i * (1 << b) + j]! += 1;
    }
    const bad = counts.findIndex((c) => c !== 1);
    if (bad >= 0) out.push(`intervals of 2^-${a} × 2^-${b}: interval ${bad} holds ${counts[bad]} points`);
  }
  return out;
}

function lnGamma(z: number): number {
  const g = 7; const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  const x = z - 1; let a = c[0]!; const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i]! / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const gln = lnGamma(a);
  if (x < a + 1) {
    let sum = 1 / a; let del = sum; let ap = a;
    for (let n = 0; n < 100_000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  let b = x + 1 - a; let c = 1 / 1e-300; let d = 1 / b; let h = d;
  for (let i = 1; i < 100_000; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

export const GL4 = { x: [-0.8611363115940526, -0.3399810435848563, 0.3399810435848563, 0.8611363115940526], w: [0.3478548451374538, 0.6521451548625461, 0.6521451548625461, 0.3478548451374538] };
export interface Rect { c0: number; c1: number; p0: number; p1: number; depth: number }
export function rectNodes(r: Rect): { dirs: V3[]; weights: number[] } {
  const dirs: V3[] = []; const weights: number[] = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const c = (r.c0 + r.c1) / 2 + ((r.c1 - r.c0) / 2) * GL4.x[i]!; const p = (r.p0 + r.p1) / 2 + ((r.p1 - r.p0) / 2) * GL4.x[j]!;
    const s = Math.sqrt(Math.max(0, 1 - c * c));
    dirs.push([s * Math.cos(p), s * Math.sin(p), c]);
    weights.push(((r.c1 - r.c0) / 2) * ((r.p1 - r.p0) / 2) * GL4.w[i]! * GL4.w[j]!);
  }
  return { dirs, weights };
}
export function splitRect(r: Rect, values: number[]): [Rect, Rect] {
  let alongC = 0; let alongP = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { alongP += Math.abs(values[i * 4 + j + 1]! - values[i * 4 + j]!); alongC += Math.abs(values[(j + 1) * 4 + i]! - values[j * 4 + i]!); }
  if (alongC > alongP || (alongC === alongP && r.depth % 2 === 0)) { const m = (r.c0 + r.c1) / 2; return [{ ...r, c1: m, depth: r.depth + 1 }, { ...r, c0: m, depth: r.depth + 1 }]; }
  const m = (r.p0 + r.p1) / 2; return [{ ...r, p1: m, depth: r.depth + 1 }, { ...r, p0: m, depth: r.depth + 1 }];
}
