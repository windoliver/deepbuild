export type Vec3 = [number, number, number];

export interface Slab { min: Vec3; max: Vec3; albedo: Vec3 }
export interface SquarePinhole { position: Vec3; target: Vec3; fov: number; side: number }

function xorshiftStream(seed: number): () => number {
  let s = [seed >>> 0 || 1, 0x9e3779b9, 0x243f6a88, 0xb7e15162];
  for (let k = 0; k < 16; k++) next();
  function next(): number {
    const t = s[0]! ^ (s[0]! << 11);
    s = [s[1]!, s[2]!, s[3]!, (s[3]! ^ (s[3]! >>> 19) ^ t ^ (t >>> 8)) >>> 0];
    return s[3]!;
  }
  return () => (next() * 2_097_152 + (next() >>> 11)) / 9_007_199_254_740_992;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };

export function pathTracedBlockMeans(slabs: Slab[], cam: SquarePinhole, block: number, pathsPerBlock: number, maxBounces: number, seed: number): Vec3[][] {
  const lo = new Float64Array(slabs.length * 3); const hi = new Float64Array(slabs.length * 3); const albedo = new Float64Array(slabs.length * 3);
  slabs.forEach((s, i) => { for (let k = 0; k < 3; k++) { lo[i * 3 + k] = s.min[k]!; hi[i * 3 + k] = s.max[k]!; albedo[i * 3 + k] = s.albedo[k]!; } });
  const forward = unit([cam.target[0] - cam.position[0], cam.target[1] - cam.position[1], cam.target[2] - cam.position[2]]);
  const right = unit(cross(forward, [0, 1, 0])); const up = cross(right, forward);
  const focal = cam.side / 2 / Math.tan((cam.fov * Math.PI) / 360);
  const strata = Math.round(Math.sqrt(pathsPerBlock));
  const o = new Float64Array(3); const d = new Float64Array(3); const n = new Float64Array(3);
  const means: Vec3[][] = [];
  for (let by = 0; by < cam.side / block; by++) {
    const row: Vec3[] = [];
    for (let bx = 0; bx < cam.side / block; bx++) {
      const rand = xorshiftStream(seed + by * 1_000 + bx * 7 + 1);
      let r = 0; let g = 0; let b = 0;
      for (let k = 0; k < strata * strata; k++) {
        const sx = bx * block + (((k % strata) + rand()) / strata) * block;
        const sy = by * block + ((Math.floor(k / strata) + rand()) / strata) * block;
        const a = (sx - cam.side / 2) / focal; const c = -(sy - cam.side / 2) / focal;
        for (let i = 0; i < 3; i++) { o[i] = cam.position[i]!; d[i] = forward[i]! + a * right[i]! + c * up[i]!; }
        const dl = Math.hypot(d[0]!, d[1]!, d[2]!); d[0]! /= dl; d[1]! /= dl; d[2]! /= dl;
        let tr = 1; let tg = 1; let tb = 1;
        for (let bounce = 0; bounce <= maxBounces; bounce++) {
          let best = Infinity; let hit = -1; let axis = 0; let sign = 0;
          for (let s = 0; s < slabs.length; s++) {
            let t0 = 0; let t1 = best; let ax = -1; let sg = 0;
            for (let k = 0; k < 3; k++) {
              const inv = 1 / d[k]!;
              let ta = (lo[s * 3 + k]! - o[k]!) * inv; let tb2 = (hi[s * 3 + k]! - o[k]!) * inv; let face = -1;
              if (ta > tb2) { const sw = ta; ta = tb2; tb2 = sw; face = 1; }
              if (ta > t0) { t0 = ta; ax = k; sg = face; }
              if (tb2 < t1) t1 = tb2;
            }
            if (ax >= 0 && t0 <= t1 && t0 < best) { best = t0; hit = s; axis = ax; sign = sg; }
          }
          if (hit < 0) { r += tr; g += tg; b += tb; break; }
          if (bounce === maxBounces) break;
          tr *= albedo[hit * 3]!; tg *= albedo[hit * 3 + 1]!; tb *= albedo[hit * 3 + 2]!;
          n[0] = 0; n[1] = 0; n[2] = 0; n[axis] = sign;
          for (let i = 0; i < 3; i++) o[i] = o[i]! + d[i]! * best + n[i]! * 1e-9;
          const u1 = rand(); const u2 = rand();
          const rad = Math.sqrt(u1); const phi = 2 * Math.PI * u2;
          const p = rad * Math.cos(phi); const q = rad * Math.sin(phi); const z = Math.sqrt(Math.max(0, 1 - u1));
          const t1a = (axis + 1) % 3; const t2a = (axis + 2) % 3;
          d[axis] = z * sign; d[t1a] = p; d[t2a] = q;
        }
      }
      const count = strata * strata;
      row.push([r / count, g / count, b / count]);
    }
    means.push(row);
  }
  return means;
}

const GL4_X = [-0.8611363115940526, -0.3399810435848563, 0.3399810435848563, 0.8611363115940526];
const GL4_W = [0.3478548451374538, 0.6521451548625461, 0.6521451548625461, 0.3478548451374538];
export interface SphereRect { c0: number; c1: number; p0: number; p1: number }
export function gaussNodes(rect: SphereRect): { dirs: Vec3[]; weights: number[] } {
  const dirs: Vec3[] = []; const weights: number[] = [];
  const hc = (rect.c1 - rect.c0) / 2; const hp = (rect.p1 - rect.p0) / 2;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const c = Math.fround(rect.c0 + hc * (1 + GL4_X[i]!)); const p = rect.p0 + hp * (1 + GL4_X[j]!);
    const s = Math.sqrt(Math.max(0, 1 - c * c));
    dirs.push([s * Math.cos(p), s * Math.sin(p), c]);
    weights.push(GL4_W[i]! * GL4_W[j]! * hc * hp);
  }
  return { dirs, weights };
}

function logGamma(x: number): number {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x; const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let s = 1.000000000190015;
  for (const c of g) s += c / ++y;
  return -t + Math.log((2.5066282746310005 * s) / x);
}
export function upperGammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const lead = -x + a * Math.log(x) - logGamma(a);
  if (x < a + 1) {
    let term = 1 / a; let sum = term; let ap = a;
    for (let k = 0; k < 100_000 && Math.abs(term) > Math.abs(sum) * 1e-15; k++) { ap += 1; term *= x / ap; sum += term; }
    return Math.max(0, 1 - sum * Math.exp(lead));
  }
  let b = x + 1 - a; let c = 1e300; let d = 1 / b; let h = d;
  for (let i = 1; i < 100_000; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(lead) * h;
}
