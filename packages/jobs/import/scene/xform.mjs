export const IDENTITY4 = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = s;
  }
  return out;
}

export function invert(m) {
  const inv = new Array(16);
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return [...IDENTITY4];
  const d = 1 / det;
  inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d;
  inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
  inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d;
  inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d;
  inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
  inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d;
  inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d;
  inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
  inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d;
  inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d;
  inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
  inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d;
  inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return inv;
}

export function translation([x, y, z]) {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

export function scaling(s) {
  const [x, y, z] = typeof s === 'number' ? [s, s, s] : s;
  return [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
}

export function fromQuat([x, y, z, w]) {
  const n = Math.hypot(x, y, z, w) || 1;
  x /= n; y /= n; z /= n; w /= n;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
}

export function axisRotation(axis, degrees) {
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  if (axis === 'X') return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  if (axis === 'Y') return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

export function fromTRS(t, q, s) {
  return multiply(translation(t), multiply(fromQuat(q), scaling(s)));
}

export function quatFromRotation(m) {
  const [m00, m10, m20, , m01, m11, m21, , m02, m12, m22] = m;
  const trace = m00 + m11 + m22;
  let q;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  const n = Math.hypot(...q);
  return q.map((v) => v / n);
}

export function decompose(m) {
  const t = [m[12], m[13], m[14]];
  const cols = [0, 4, 8].map((o) => [m[o], m[o + 1], m[o + 2]]);
  const s = cols.map((c) => Math.hypot(...c));
  const det = cols[0][0] * (cols[1][1] * cols[2][2] - cols[2][1] * cols[1][2])
    - cols[1][0] * (cols[0][1] * cols[2][2] - cols[2][1] * cols[0][2])
    + cols[2][0] * (cols[0][1] * cols[1][2] - cols[1][1] * cols[0][2]);
  if (det < 0) s[0] = -s[0];
  const r = new Array(16).fill(0);
  for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) r[c * 4 + k] = s[c] ? cols[c][k] / s[c] : c === k ? 1 : 0;
  r[15] = 1;
  return { t, q: quatFromRotation(r), s };
}

export function transformPoint(m, [x, y, z]) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}

export function transformDirection(m, [x, y, z]) {
  return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
}

export function normalTransform(m) {
  const i = invert(m);
  return [i[0], i[4], i[8], 0, i[1], i[5], i[9], 0, i[2], i[6], i[10], 0, 0, 0, 0, 1];
}

export function slerp(a, b, u) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = d < 0 ? b.map((v) => -v) : b;
  d = Math.abs(d);
  if (d > 0.9995) {
    const q = a.map((v, i) => v + (bb[i] - v) * u);
    const n = Math.hypot(...q);
    return q.map((v) => v / n);
  }
  const th = Math.acos(d);
  const sa = Math.sin((1 - u) * th) / Math.sin(th);
  const sb = Math.sin(u * th) / Math.sin(th);
  return a.map((v, i) => v * sa + bb[i] * sb);
}

function lerp(a, b, u) {
  if (typeof a === 'number') return a + (b - a) * u;
  if (Array.isArray(a)) return a.map((v, i) => lerp(v, b[i], u));
  return u < 1 ? a : b;
}

export function valueAt(attr, time, isQuat = false) {
  if (!attr) return undefined;
  if (!attr.samples) return attr.value;
  const s = attr.samples;
  if (time <= s[0][0]) return s[0][1];
  if (time >= s[s.length - 1][0]) return s[s.length - 1][1];
  let i = 1;
  while (s[i][0] < time) i++;
  const [t0, v0] = s[i - 1];
  const [t1, v1] = s[i];
  const u = (time - t0) / (t1 - t0);
  if (isQuat) {
    if (Array.isArray(v0[0])) return v0.map((q, k) => slerp(q, v1[k], u));
    return slerp(v0, v1, u);
  }
  return lerp(v0, v1, u);
}

export function sampleTimes(attrs) {
  const set = new Set();
  for (const a of attrs) for (const [t] of a?.samples ?? []) set.add(t);
  return [...set].sort((a, b) => a - b);
}

const ROTATE3 = /^rotate([XYZ]{3})$/;

export function opMatrix(type, value) {
  if (value === undefined || value === null) return [...IDENTITY4];
  if (type === 'translate') return translation(value);
  if (type === 'scale') return scaling(value);
  if (type === 'orient') return fromQuat(value);
  if (type === 'transform') return value.slice(0, 16);
  if (type === 'rotateX' || type === 'rotateY' || type === 'rotateZ') return axisRotation(type.slice(-1), value);
  const m = ROTATE3.exec(type);
  if (m) {
    let r = [...IDENTITY4];
    for (const axis of m[1]) r = multiply(axisRotation(axis, value['XYZ'.indexOf(axis)]), r);
    return r;
  }
  return [...IDENTITY4];
}

export function xformOps(stage, prim) {
  const order = stage.attribute(prim, 'xformOpOrder');
  const names = order?.value ?? order?.samples?.[0]?.[1] ?? [];
  const ops = [];
  let reset = false;
  for (const raw of names) {
    if (raw === '!resetXformStack!') { reset = true; ops.length = 0; continue; }
    const invert = raw.startsWith('!invert!');
    const name = invert ? raw.slice('!invert!'.length) : raw;
    const type = name.split(':')[1];
    ops.push({ type, invert, isQuat: type === 'orient', attr: stage.attribute(prim, name) });
  }
  return { ops, reset };
}

export function opsMatrix(ops, time) {
  let m = [...IDENTITY4];
  for (const op of ops) {
    const local = opMatrix(op.type, valueAt(op.attr, time, op.isQuat));
    m = multiply(m, op.invert ? invert(local) : local);
  }
  return m;
}
