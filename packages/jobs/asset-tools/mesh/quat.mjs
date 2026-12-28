export const mul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
export const inv = ([x, y, z, w]) => [-x, -y, -z, w];
export const IDENTITY = [0, 0, 0, 1];

export function normalize(q) {
  const n = Math.hypot(...q) || 1;
  return q.map((c) => c / n);
}

export function rotate(q, [x, y, z]) {
  const [rx, ry, rz] = mul(mul(q, [x, y, z, 0]), inv(q));
  return [rx, ry, rz];
}

export function fromTo(a, b) {
  const na = Math.hypot(...a);
  const nb = Math.hypot(...b);
  if (!na || !nb) return IDENTITY;
  const [ux, uy, uz] = a.map((c) => c / na);
  const [vx, vy, vz] = b.map((c) => c / nb);
  const d = ux * vx + uy * vy + uz * vz;
  if (d < -0.999999) {
    const axis = Math.abs(ux) < 0.9 ? [0, -uz, uy] : [uz, 0, -ux];
    return normalize([...axis, 0]);
  }
  return normalize([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx, 1 + d]);
}

export function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  if (d > 0.9995) return normalize(a.map((c, i) => c + (s * b[i] - c) * t));
  const th = Math.acos(d);
  const [wa, wb] = [Math.sin((1 - t) * th), Math.sin(t * th) * s].map((w) => w / Math.sin(th));
  return a.map((c, i) => c * wa + b[i] * wb);
}

export function fromMatrix(m) {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1;
  const sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const sz = Math.hypot(m[8], m[9], m[10]) || 1;
  const [a, b, c, d, e, f, g, h, i] = [m[0] / sx, m[4] / sy, m[8] / sz, m[1] / sx, m[5] / sy, m[9] / sz, m[2] / sx, m[6] / sy, m[10] / sz];
  const tr = a + e + i;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return normalize([(h - f) / s, (c - g) / s, (d - b) / s, s / 4]); }
  if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; return normalize([s / 4, (b + d) / s, (c + g) / s, (h - f) / s]); }
  if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; return normalize([(b + d) / s, s / 4, (f + h) / s, (c - g) / s]); }
  const s = Math.sqrt(1 + i - a - e) * 2;
  return normalize([(c + g) / s, (f + h) / s, s / 4, (d - b) / s]);
}
