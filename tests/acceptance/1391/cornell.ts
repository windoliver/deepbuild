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
