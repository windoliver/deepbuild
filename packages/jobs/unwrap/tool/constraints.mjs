import { Refused } from './mesh.mjs';

export function joined(faces) {
  const parent = faces.map((_, i) => i);
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const owner = new Map();
  faces.forEach((f, i) => {
    for (const v of f) {
      if (!owner.has(v)) { owner.set(v, i); continue; }
      const [a, b] = [root(i), root(owner.get(v))];
      parent[Math.max(a, b)] = Math.min(a, b);
    }
  });
  return faces.map((_, i) => root(i));
}

export function lockedFaces(mesh, lock) {
  if (!lock.length) return mesh.faces.map(() => false);
  if (!mesh.uv1) throw new Refused('lock keeps the uv1 the input carries, and the input has no uv1');
  const root = joined(mesh.faces);
  const roots = new Set(lock.map((f) => root[f]));
  return root.map((r) => roots.has(r));
}

export function lockedBoxes(mesh, locked, res) {
  const root = joined(mesh.faces);
  const boxes = new Map();
  mesh.faces.forEach((f, face) => {
    if (!locked[face]) return;
    const box = boxes.get(root[face]) ?? [Infinity, Infinity, -Infinity, -Infinity];
    for (const v of f) {
      const [u, w] = mesh.uv1[v];
      box[0] = Math.min(box[0], u * res); box[1] = Math.min(box[1], w * res);
      box[2] = Math.max(box[2], u * res); box[3] = Math.max(box[3], w * res);
    }
    boxes.set(root[face], box);
  });
  return [...boxes.values()];
}

export function pinCharts(charts, pins, res, texelDensity) {
  const placed = [];
  for (const c of charts) {
    const at = new Map(c.vertices.map((v, k) => [v, k]));
    const own = pins.filter((p) => at.has(p.vertex));
    if (!own.length) continue;
    const z = own.map((p) => c.points[at.get(p.vertex)].map((x) => x / res));
    const w = own.map((p) => p.uv);
    const mean = (list) => [list.reduce((s, p) => s + p[0], 0) / list.length, list.reduce((s, p) => s + p[1], 0) / list.length];
    const [zm, wm] = [mean(z), mean(w)];
    let [re, im, norm] = [0, 0, 0];
    z.forEach((p, k) => {
      const [x, y] = [p[0] - zm[0], p[1] - zm[1]];
      const [u, v] = [w[k][0] - wm[0], w[k][1] - wm[1]];
      re += u * x + v * y; im += v * x - u * y; norm += x * x + y * y;
    });
    const [a, b] = norm > 0 ? [re / norm, im / norm] : [1, 0];
    const map = ([x, y]) => [a * (x / res - zm[0]) - b * (y / res - zm[1]) + wm[0], b * (x / res - zm[0]) + a * (y / res - zm[1]) + wm[1]];
    c.uv = c.points.map(map);
    for (const p of own) c.uv[at.get(p.vertex)] = [...p.uv];
    c.density = texelDensity * Math.hypot(a, b);
    const px = c.uv.map(([u, v]) => [u * res, v * res]);
    placed.push([Math.min(...px.map((p) => p[0])), Math.min(...px.map((p) => p[1])), Math.max(...px.map((p) => p[0])), Math.max(...px.map((p) => p[1]))]);
  }
  for (const p of pins) {
    const holding = charts.filter((c) => c.vertices.includes(p.vertex));
    if (holding.length > 1) throw new Refused(`vertex ${p.vertex} is pinned and lies on the seam between ${holding.length} charts, and a pin holds a vertex no seam runs through`);
  }
  return placed;
}
