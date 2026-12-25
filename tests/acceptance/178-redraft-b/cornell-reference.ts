import type { V3 } from '../178/helpers.ts';
import type { CornellBox } from './scenes.ts';

export const ESCAPED_RADIANCE = 1;
const MAX_SCATTERINGS = 256;
const OFFSET = 1e-9;

function seededUniform(seed: number): () => number {
  let s = seed >>> 0;
  const next32 = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return (z ^ (z >>> 14)) >>> 0;
  };
  return () => ((next32() >>> 5) * 67_108_864 + (next32() >>> 6)) / 9_007_199_254_740_992;
}

function tracer(scene: CornellBox): (px: number, py: number, random: () => number, out: Float64Array) => void {
  const count = scene.slabs.length;
  const lo = new Float64Array(count * 3); const hi = new Float64Array(count * 3); const albedo = new Float64Array(count * 3);
  scene.slabs.forEach((s, k) => { for (let a = 0; a < 3; a++) { lo[k * 3 + a] = s.min[a]!; hi[k * 3 + a] = s.max[a]!; albedo[k * 3 + a] = s.albedo[a]!; } });
  const [ex, ey, ez] = scene.eye;
  const fl = Math.hypot(scene.target[0] - ex, scene.target[1] - ey, scene.target[2] - ez);
  const f = [(scene.target[0] - ex) / fl, (scene.target[1] - ey) / fl, (scene.target[2] - ez) / fl];
  const rl = Math.hypot(f[2]!, f[0]!);
  const r = [-f[2]! / rl, 0, f[0]! / rl];
  const u = [r[1]! * f[2]! - r[2]! * f[1]!, r[2]! * f[0]! - r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!];
  const h = Math.tan((scene.fov * Math.PI) / 360);
  const o = new Float64Array(3); const d = new Float64Array(3); const w = new Float64Array(3);
  return (px, py, random, out) => {
    const x = ((2 * px) / scene.size - 1) * h; const y = (1 - (2 * py) / scene.size) * h;
    for (let a = 0; a < 3; a++) d[a] = f[a]! + x * r[a]! + y * u[a]!;
    const dl = Math.hypot(d[0]!, d[1]!, d[2]!);
    for (let a = 0; a < 3; a++) { d[a] = d[a]! / dl; w[a] = 1; }
    o[0] = ex; o[1] = ey; o[2] = ez;
    for (let bounce = 0; bounce <= MAX_SCATTERINGS; bounce++) {
      let bestT = Infinity; let bestK = -1; let bestAxis = -1;
      for (let k = 0; k < count; k++) {
        let near = -Infinity; let far = Infinity; let axis = -1;
        for (let a = 0; a < 3; a++) {
          const da = d[a]!; const oa = o[a]!;
          if (da === 0) { if (oa < lo[k * 3 + a]! || oa > hi[k * 3 + a]!) { near = Infinity; } continue; }
          const t0 = (lo[k * 3 + a]! - oa) / da; const t1 = (hi[k * 3 + a]! - oa) / da;
          const tn = t0 < t1 ? t0 : t1; const tf = t0 < t1 ? t1 : t0;
          if (tn > near) { near = tn; axis = a; }
          if (tf < far) far = tf;
        }
        if (axis >= 0 && near <= far && near > 0 && near < bestT) { bestT = near; bestK = k; bestAxis = axis; }
      }
      if (bestK < 0) { for (let a = 0; a < 3; a++) out[a] = w[a]! * ESCAPED_RADIANCE; return; }
      const sign = d[bestAxis]! > 0 ? -1 : 1;
      for (let a = 0; a < 3; a++) { o[a] = o[a]! + d[a]! * bestT; w[a] = w[a]! * albedo[bestK * 3 + a]!; }
      o[bestAxis] = o[bestAxis]! + sign * OFFSET;
      const u1 = random(); const phi = 2 * Math.PI * random();
      const s = Math.sqrt(u1); const n = sign * Math.sqrt(Math.max(0, 1 - u1));
      const a1 = (bestAxis + 1) % 3; const a2 = (bestAxis + 2) % 3;
      d[bestAxis] = n; d[a1] = s * Math.cos(phi); d[a2] = s * Math.sin(phi);
    }
    out[0] = 0; out[1] = 0; out[2] = 0;
  };
}

export function referenceBlockMeans(scene: CornellBox, block: number, pathsPerPixelSide: number, seed: number): V3[][] {
  const blocks = scene.size / block; const random = seededUniform(seed); const trace = tracer(scene); const L = new Float64Array(3);
  const rows: V3[][] = [];
  for (let by = 0; by < blocks; by++) {
    const row: V3[] = [];
    for (let bx = 0; bx < blocks; bx++) {
      const sum: V3 = [0, 0, 0]; let n = 0;
      for (let py = by * block; py < (by + 1) * block; py++) for (let px = bx * block; px < (bx + 1) * block; px++) {
        for (let sy = 0; sy < pathsPerPixelSide; sy++) for (let sx = 0; sx < pathsPerPixelSide; sx++) {
          trace(px + (sx + random()) / pathsPerPixelSide, py + (sy + random()) / pathsPerPixelSide, random, L);
          sum[0] += L[0]!; sum[1] += L[1]!; sum[2] += L[2]!; n++;
        }
      }
      row.push([sum[0] / n, sum[1] / n, sum[2] / n]);
    }
    rows.push(row);
  }
  return rows;
}
