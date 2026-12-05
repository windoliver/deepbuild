export class Refused extends Error {}

const BAKED = new Set(['sphere', 'box', 'capsule', 'cylinder']);

const vec3 = (v, fallback) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v.map(Number) : fallback);
const num = (v, fallback) => (Number.isFinite(v) ? Number(v) : fallback);

function rotOf(rot) {
  if (rot === undefined) return { quat: [0, 0, 0, 1] };
  if (Array.isArray(rot) && rot.length === 4) return { quat: rot.map(Number) };
  if (Array.isArray(rot) && rot.length === 3) return { deg: rot.map(Number) };
  throw new Refused(`the rotation ${JSON.stringify(rot)} is no quaternion [x, y, z, w] or degrees [x, y, z]`);
}

const poseOf = (p) => ({ pos: vec3(p?.pos, [0, 0, 0]), rot: rotOf(p?.rot) });

const quatOfDeg = ([x, y, z]) => {
  const about = (axis, deg) => { const h = (deg * Math.PI) / 180 / 2; const q = [0, 0, 0, Math.cos(h)]; q[axis] = Math.sin(h); return q; };
  return mul(mul(about(0, x), about(1, y)), about(2, z));
};

export const mul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

export function quatOf(rot) {
  const q = rot.quat ?? quatOfDeg(rot.deg);
  const n = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  return n === 0 ? [0, 0, 0, 1] : q.map((v) => v / n);
}

export function rotate([x, y, z, w], v) {
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])];
}

const compose = (outer, inner) => ({ pos: rotate(outer.q, inner.pos).map((v, i) => v + outer.pos[i]), q: mul(outer.q, inner.q) });

function placed(shapes, id, at, body, out, depth) {
  const s = shapes[id];
  if (!s || depth > 8) throw new Refused(`the static body ${body} names the shape ${id}, which the world doesn't hold`);
  if (s.kind === 'compound') {
    for (const c of s.children ?? []) {
      const p = poseOf(c.pose);
      placed(shapes, c.shape, compose(at, { pos: p.pos, q: quatOf(p.rot) }), body, out, depth + 1);
    }
    return;
  }
  if (!BAKED.has(s.kind)) throw new Refused(`the static body ${body}'s shape ${id} is a ${s.kind}, and the navigate job bakes boxes, spheres, capsules and cylinders`);
  const sizes = s.kind === 'box' ? vec3(s.half, [0.5, 0.5, 0.5]) : s.kind === 'sphere' ? [num(s.radius, 0.5), 0, 0] : [num(s.half_height, 0.5), num(s.radius, 0.5), 0];
  out.push({ body, shape: id, kind: s.kind, sizes, pos: at.pos, q: at.q });
}

export function readWorld(doc) {
  if (!doc || typeof doc !== 'object' || (doc.dimensions ?? 3) !== 3) throw new Refused('the navigate job bakes a 3D world, and this one is not');
  const shapes = doc.shapes ?? {};
  const solids = [];
  for (const [id, b] of Object.entries(doc.bodies ?? {})) {
    if (b?.kind !== 'static') continue;
    const pose = poseOf(b.pose);
    const at = { pos: pose.pos, q: quatOf(pose.rot) };
    for (const u of b.shapes ?? []) {
      const off = poseOf(u.offset);
      placed(shapes, u.shape, compose(at, { pos: off.pos, q: quatOf(off.rot) }), id, solids, 0);
    }
  }
  if (!solids.length) throw new Refused('the world has no static shape to bake');
  return solids;
}
