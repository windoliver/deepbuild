const WELD = 1e-5;
const CELL = 64 * WELD;
const NO_AREA = 1e-12;
const ROUNDING = 2 ** -20;

const sub = (a, b) => a.map((x, k) => x - b[k]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const across = ([a, b, c]) => cross(sub(b, a), sub(c, a));
const facesOf = (indices) => Array.from({ length: indices.length / 3 }, (_, f) => indices.slice(3 * f, 3 * f + 3));

function joined(count) {
  const root = Array.from({ length: count }, (_, i) => i);
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  const join = (a, b) => { root[Math.max(find(a), find(b))] = Math.min(find(a), find(b)); };
  return { find, join };
}

export function welded(points) {
  const { find, join } = joined(points.length);
  const cells = new Map();
  points.forEach((p, i) => {
    for (const j of cells.get(String(p.map((x) => Math.floor(x / CELL)))) ?? []) if (Math.hypot(...sub(p, points[j])) <= WELD) join(i, j);
    const [xs, ys, zs] = p.map((x) => new Set([x - WELD, x + WELD].map((at) => Math.floor(at / CELL))));
    for (const x of xs) for (const y of ys) for (const z of zs) {
      const cell = String([x, y, z]);
      if (cells.has(cell)) cells.get(cell).push(i);
      else cells.set(cell, [i]);
    }
  });
  return points.map((_, i) => find(i));
}

export function faults({ points, normals, vertex }, indices) {
  const wide = [0, 1, 2].map((k) => points.reduce((m, p) => Math.max(m, p[k]), -Infinity) - points.reduce((m, p) => Math.min(m, p[k]), Infinity));
  const all = facesOf(indices).map((face) => {
    const v = face.map((i) => vertex[i]);
    const n = across(face.map((i) => points[i]));
    const whole = new Set(v).size === 3;
    return { v, whole, flat: !whole || Math.hypot(...n) / 2 < NO_AREA * dot(wide, wide), flipped: normals[face[0]] && face.reduce((s, i) => s + dot(normals[i], n), 0) < 0 };
  });
  const faces = all.filter((f) => f.whole).map((f) => f.v);
  const edges = new Map();
  faces.forEach((v, f) => v.forEach((a, k) => {
    const next = (k + 1) % 3;
    const up = a < v[next];
    const edge = Math.min(a, v[next]) * points.length + Math.max(a, v[next]);
    const side = { up, low: 3 * f + (up ? k : next), high: 3 * f + (up ? next : k) };
    if (edges.has(edge)) edges.get(edge).push(side);
    else edges.set(edge, [side]);
  }));
  const { find, join } = joined(3 * faces.length);
  const sides = [...edges.values()];
  for (const [a, b] of sides.filter((s) => s.length === 2)) {
    join(a.low, b.low);
    join(a.high, b.high);
  }
  const corners = faces.flat();
  const fans = new Map();
  corners.forEach((v, corner) => { if (find(corner) === corner) fans.set(v, (fans.get(v) ?? 0) + 1); });
  const ends = (which) => sides.filter(which).map(([{ low, high }]) => [corners[low], corners[high]]);
  return [
    all.filter((f) => f.flat).map((f) => f.v),
    all.filter((f) => f.flipped).map((f) => f.v),
    ends((s) => s.length > 2),
    ends((s) => s.length === 2 && s[0].up === s[1].up),
    ends((s) => s.length === 1),
    [...fans].filter(([, n]) => n > 1).map(([v]) => [v]),
  ];
}

export function around(vertex, indices, places) {
  const at = new Set(places.flat());
  return facesOf(indices).filter((face) => face.some((v) => at.has(vertex[v]))).flat();
}

function sizesIn(points) {
  const lengths = (face) => face.map((v, k) => Math.hypot(...sub(points[face[(k + 1) % 3]], points[v])));
  const height = (face) => Math.hypot(...across(face.map((v) => points[v]))) / Math.max(...lengths(face)) || 0;
  return { lengths, height, least: ROUNDING * points.reduce((most, p) => Math.max(most, ...p.map(Math.abs)), 0) };
}

export function withoutSpares({ points, vertex }, indices) {
  const { height, least } = sizesIn(points);
  const faces = facesOf(indices);
  const flat = new Set(faces.filter((face) => height(face) <= least));
  if (!flat.size) return indices;
  const met = new Map();
  const edgesOf = (face) => face.map((i, k) => [vertex[i], vertex[face[(k + 1) % 3]]]).filter(([a, b]) => a !== b).map(([a, b]) => Math.min(a, b) * points.length + Math.max(a, b));
  const whole = (face) => edgesOf(face).length === 3;
  const meet = (face, n) => { for (const e of edgesOf(face)) met.set(e, (met.get(e) ?? 0) + n); };
  for (const face of faces.filter(whole)) meet(face, 1);
  const closes = (face) => whole(face) && edgesOf(face).some((e) => met.get(e) === 2);
  return faces.filter((face) => {
    if (!flat.has(face) || closes(face)) return true;
    if (whole(face)) meet(face, -1);
    return false;
  }).flat();
}

export function withoutFlats(points, indices) {
  const faces = facesOf(indices);
  const { lengths, height, least } = sizesIn(points);
  const flat = [...faces.keys()].filter((f) => height(faces[f]) <= least);
  const beside = new Map();
  const edge = (a, b) => a * points.length + b;
  const edgesOf = (f) => faces[f].map((v, k) => edge(v, faces[f][(k + 1) % 3]));
  const put = (f) => { for (const e of edgesOf(f)) beside.set(e, f); };
  if (flat.length) faces.forEach((_, f) => put(f));
  for (const f of flat) {
    if (height(faces[f]) > least) continue;
    const long = lengths(faces[f]);
    const k = long.indexOf(Math.max(...long));
    const [p, q, r] = [0, 1, 2].map((i) => faces[f][(k + i) % 3]);
    const g = beside.get(edge(q, p));
    const s = faces[g]?.find((v) => v !== p && v !== q);
    if (s === undefined) continue;
    const swapped = [[p, s, r], [s, q, r]];
    if (beside.has(edge(r, s)) || beside.has(edge(s, r)) || Math.min(...swapped.map(height)) <= Math.min(height(faces[f]), height(faces[g]))) continue;
    for (const e of [...edgesOf(f), ...edgesOf(g)]) beside.delete(e);
    [faces[f], faces[g]] = swapped;
    for (const h of [f, g]) put(h);
    for (const h of [f, g]) flat.push(h, ...faces[h].flatMap((v, i) => beside.get(edge(faces[h][(i + 1) % 3], v)) ?? []));
  }
  return faces.flat();
}
