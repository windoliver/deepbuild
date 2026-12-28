const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.sqrt(dot(a, a));
const unit = (a) => {
  const n = length(a);
  if (!(n > 0 && Number.isFinite(n))) return null;
  const s = 1 / n;
  return [a[0] * s, a[1] * s, a[2] * s];
};
const byXyz = (a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);

function unique(points) {
  const p = points.filter((q) => q.every(Number.isFinite)).map((q) => q.map((c) => c + 0)).sort(byXyz);
  return p.filter((q, i) => i === 0 || byXyz(q, p[i - 1]) !== 0);
}

function farthest(p, score) {
  let best = [0, -Infinity];
  p.forEach((q, i) => {
    const s = score(q);
    if (s > best[1]) best = [i, s];
  });
  return best;
}

function plane(p, v) {
  const n = unit(cross(sub(p[v[1]], p[v[0]]), sub(p[v[2]], p[v[0]]))) ?? [0, 0, 0];
  return [n, dot(n, p[v[0]])];
}

export function hullTriangles(input) {
  const p = unique(input);
  if (p.length < 4) return null;
  const eps = 1e-9 * p.reduce((m, q) => Math.max(m, Math.abs(q[0]), Math.abs(q[1]), Math.abs(q[2])), 1);
  const i0 = 0;
  const [i1, d1] = farthest(p, (q) => length(sub(q, p[i0])));
  if (d1 <= eps) return null;
  const axis = sub(p[i1], p[i0]);
  const [i2, d2] = farthest(p, (q) => length(cross(axis, sub(q, p[i0]))) / length(axis));
  if (d2 <= eps) return null;
  const n0 = unit(cross(axis, sub(p[i2], p[i0])));
  if (!n0) return null;
  const [i3, d3] = farthest(p, (q) => Math.abs(dot(n0, sub(q, p[i0]))));
  if (d3 <= eps) return null;
  const simplex = [i0, i1, i2, i3];
  const centre = simplex.reduce((c, i) => [0, 1, 2].map((k) => c[k] + p[i][k] / 4), [0, 0, 0]);
  const faces = [];
  for (const v0 of [[i0, i1, i2], [i0, i3, i1], [i0, i2, i3], [i1, i3, i2]]) {
    const [n1, d] = plane(p, v0);
    const v = dot(n1, centre) - d > 0 ? [v0[0], v0[2], v0[1]] : v0;
    const [n, dd] = plane(p, v);
    faces.push({ v, n, d: dd, alive: true, outside: [] });
  }
  p.forEach((q, i) => {
    if (simplex.includes(i)) return;
    const f = faces.find((g) => dot(g.n, q) - g.d > eps);
    if (f) f.outside.push(i);
  });
  for (;;) {
    const f = faces.findIndex((g) => g.alive && g.outside.length);
    if (f < 0) break;
    const face = faces[f];
    let apex = null;
    let best = -Infinity;
    for (const i of face.outside) {
      const s = dot(face.n, p[i]) - face.d;
      if (apex === null || !(best >= s)) [apex, best] = [i, s];
    }
    const visible = [];
    faces.forEach((g, k) => { if (g.alive && dot(g.n, p[apex]) - g.d > eps) visible.push(k); });
    const edges = new Set();
    for (const k of visible) {
      const v = faces[k].v;
      for (const [a, b] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) edges.add(`${a},${b}`);
    }
    const horizon = [];
    const orphans = [];
    for (const k of visible) {
      const v = faces[k].v;
      for (const [a, b] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) if (!edges.has(`${b},${a}`)) horizon.push([a, b]);
      faces[k].alive = false;
      orphans.push(...faces[k].outside.filter((i) => i !== apex));
      faces[k].outside = [];
    }
    const first = faces.length;
    for (const [a, b] of horizon) {
      const [n, d] = plane(p, [a, b, apex]);
      faces.push({ v: [a, b, apex], n, d, alive: true, outside: [] });
    }
    for (const i of orphans) {
      const g = faces.slice(first).find((h) => dot(h.n, p[i]) - h.d > eps);
      if (g) g.outside.push(i);
    }
  }
  return faces.filter((g) => g.alive).map((g) => g.v.map((i) => p[i]));
}
