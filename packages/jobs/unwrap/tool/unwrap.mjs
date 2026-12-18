import { writePlaced } from './glb.mjs';
import { lockedBoxes, lockedFaces, pinCharts } from './constraints.mjs';
import { chartsOf, cross, dot, excludedFaces, faceNormals, length, placed, readMesh, Refused, sub } from './mesh.mjs';

const PLANT = process.env.DEEP_1911_PLANT;
const PLANTED = process.env.DEEP_1780_PLANT;
const FLOAT_SLACK = 1 / 64;
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a) => scale(a, 1 / length(a));

function basis(normal) {
  const n = unit(normal);
  const axis = AXES.reduce((best, a) => (Math.abs(dot(a, n)) < Math.abs(dot(best, n)) ? a : best));
  const u = unit(sub(axis, scale(n, dot(axis, n))));
  return [u, cross(n, u)];
}

function bounds(points) {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const [x, y] of points) {
    lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y);
    hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y);
  }
  return { lo, w: hi[0] - lo[0], h: hi[1] - lo[1] };
}

const turn = (points, angle) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return points.map(([x, y]) => [c * x - s * y, s * x + c * y]);
};

function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turns = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => list.reduce((rim, p) => {
    while (rim.length > 1 && turns(rim.at(-2), rim.at(-1), p) <= 0) rim.pop();
    rim.push(p);
    return rim;
  }, []);
  const [lower, upper] = [half(sorted), half(sorted.reverse())];
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function flatten(chart, mesh, world, normals, params) {
  const [u, v] = basis(normals[chart.faces[0]]);
  const origin = world[mesh.faces[chart.faces[0]][0]];
  let points = chart.vertices.map((i) => { const d = sub(world[i], origin); return [dot(d, u) * params.texel_density, dot(d, v) * params.texel_density]; });
  if (params.rotate_charts) {
    let best = { area: bounds(points).w * bounds(points).h, angle: 0 };
    const rim = hull(points);
    for (let k = 0; k < rim.length; k += 1) {
      const [a, b] = [rim[k], rim[(k + 1) % rim.length]];
      const angle = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      const box = bounds(turn(rim, angle));
      if (box.w * box.h < best.area - 1e-9) best = { area: box.w * box.h, angle };
    }
    points = turn(points, best.angle);
  }
  const box = bounds(points);
  return points.map(([x, y]) => [x - box.lo[0], y - box.lo[1]]);
}

function pack(charts, padding, margin, obstacles = []) {
  const order = charts.map((_, i) => i).sort((a, b) => charts[b].h - charts[a].h || a - b);
  const area = charts.reduce((s, c) => s + (c.w + padding) * (c.h + padding), 0);
  const width = Math.max(Math.sqrt(area), ...charts.map((c) => c.w));
  let x = margin, y = margin, row = 0;
  for (const i of order) {
    const c = charts[i];
    if (x > margin && x + c.w > width) { x = margin; y += row + padding; row = 0; }
    for (let hit = obstacles.find((o) => x < o[2] + padding && x + c.w + padding > o[0] && y < o[3] + padding && y + c.h + padding > o[1]); hit;
      hit = obstacles.find((o) => x < o[2] + padding && x + c.w + padding > o[0] && y < o[3] + padding && y + c.h + padding > o[1])) {
      x = hit[2] + padding;
      if (x > margin && x + c.w > width) { x = margin; y += row + padding; row = 0; }
    }
    c.at = [x, y];
    x += c.w + padding;
    row = Math.max(row, c.h);
  }
}

function lonelyCorner(chart, mesh) {
  const uses = new Map();
  for (const f of chart.faces) for (const i of mesh.faces[f]) uses.set(i, (uses.get(i) ?? 0) + 1);
  const corners = mesh.faces[chart.faces[0]];
  return corners.reduce((best, i) => (uses.get(i) < uses.get(best) ? i : best));
}

function moveCorner(chart, mesh, factor) {
  const corner = lonelyCorner(chart, mesh);
  const [a, b] = mesh.faces[chart.faces[0]].filter((i) => i !== corner);
  const at = new Map(chart.vertices.map((i, k) => [i, k]));
  const [p, q, r] = [chart.points[at.get(a)], chart.points[at.get(b)], chart.points[at.get(corner)]];
  const e = [q[0] - p[0], q[1] - p[1]];
  const t = ((r[0] - p[0]) * e[0] + (r[1] - p[1]) * e[1]) / (e[0] * e[0] + e[1] * e[1]);
  const foot = [p[0] + t * e[0], p[1] + t * e[1]];
  chart.points[at.get(corner)] = [foot[0] + factor * (r[0] - foot[0]), foot[1] + factor * (r[1] - foot[1])];
}

function plant(charts, mesh) {
  if (charts.length < 2) return;
  const [zero, one] = charts;
  if (PLANT === 'own-scale') {
    const side = Math.max(zero.w, zero.h);
    for (const c of charts) {
      const s = side / Math.max(c.w, c.h);
      c.points = c.points.map(([x, y]) => [x * s, y * s]);
      Object.assign(c, { w: c.w * s, h: c.h * s });
    }
  }
  if (PLANT === 'stretched') moveCorner(one, mesh, 2);
  if (PLANT === 'overlap-and-flip') moveCorner(one, mesh, -1);
  if (PLANT === 'stretched' || PLANT === 'overlap-and-flip') {
    const box = bounds(one.points);
    const s = PLANT === 'overlap-and-flip' ? Math.min(1, zero.w / box.w, zero.h / box.h) : 1;
    one.points = one.points.map(([x, y]) => [(x - box.lo[0]) * s, (y - box.lo[1]) * s]);
    Object.assign(one, { w: box.w * s, h: box.h * s });
  }
}

const json = (v) => JSON.stringify(v, (_k, x) => (Object.is(x, -0) ? JSON.rawJSON('-0') : x));

export function unwrap(params, bytes) {
  if (params.uv !== 'uv1') throw new Refused(`unwrap writes uv1, not ${params.uv}`);
  const mesh = readMesh(bytes);
  const faces = mesh.faces.length;
  const pins = PLANTED === 'ignores-pins' ? [] : params.pins ?? [];
  const lock = params.lock ?? [];
  if ((pins.length || lock.length) && mesh.items.length > 1) throw new Refused(`pins and lock hold one placed mesh in one tile, and the input places it ${mesh.items.length} times`);
  const locked = lockedFaces(mesh, lock);
  const charts = [];
  const perItem = mesh.items.map((item) => {
    const world = placed(mesh, item);
    const normals = faceNormals(mesh.faces, world);
    const excluded = excludedFaces(normals);
    const chart = chartsOf(mesh, normals, excluded.map((x, f) => x || locked[f]));
    const own = [];
    chart.forEach((c, f) => {
      if (c < 0) return;
      own[c] ??= { item: item.id, faces: [], vertices: [] };
      own[c].faces.push(f);
    });
    for (const c of own) {
      c.vertices = [...new Set(c.faces.flatMap((f) => mesh.faces[f]))];
      c.points = flatten(c, mesh, world, normals, params);
      Object.assign(c, bounds(c.points));
      c.density = params.texel_density;
    }
    const offset = charts.length;
    charts.push(...own);
    return { item, chart: chart.map((c) => (c < 0 ? -1 : c + offset)), excluded };
  });
  if (PLANT === 'shares-charts' && perItem.length > 1) {
    const first = perItem[0].chart;
    for (const p of perItem.slice(1)) for (let c = 0; c < charts.length; c += 1) if (charts[c].item === p.item.id) {
      const twin = charts[first[charts[c].faces[0]]];
      Object.assign(charts[c], { shared: twin });
    }
  }
  plant(charts, mesh);
  const res = params.resolution;
  const obstacles = [...lockedBoxes(mesh, locked, res), ...pinCharts(charts, pins, res, params.texel_density)];
  pack(charts.filter((c) => !c.shared && !c.uv), (PLANT === 'charts-touch' ? 0 : params.padding) + FLOAT_SLACK, params.padding / 2, obstacles);
  for (const c of charts) if (c.uv) {
    const points = c.uv.map(([u, v]) => [u * res, v * res]);
    Object.assign(c, { at: [0, 0], points, w: Math.max(...points.map((p) => p[0])), h: Math.max(...points.map((p) => p[1])) });
  }
  if (PLANT === 'overlap-and-flip' && charts.length > 1) charts[1].at = charts[0].at;
  for (const c of charts) if (c.shared) c.at = c.shared.at;
  const groups = mesh.items.map(() => mesh.primitives.map(() => ({ source: [], uv1: [], faces: [] })));
  const excluded = [];
  perItem.forEach(({ item, chart, excluded: none }, k) => {
    const made = new Map();
    mesh.faces.forEach((f, face) => {
      const q = mesh.primitiveOfFace[face];
      const group = groups[k][q];
      const vertex = (key, i, uv) => {
        if (!made.has(key)) {
          made.set(key, group.source.length);
          group.source.push(i - mesh.offsets[q]);
          group.uv1.push(uv);
        }
        return made.get(key);
      };
      if (locked[face]) {
        if (none[face]) excluded.push(face);
        const slide = PLANTED === 'slides-lock' ? 4 / res : 0;
        group.faces.push(f.map((i) => vertex(`L ${i}`, i, [mesh.uv1[i][0] + slide, mesh.uv1[i][1]])));
        return;
      }
      if (none[face]) {
        if (k === 0) excluded.push(face);
        if (PLANT === 'drops-degenerate') return;
        group.faces.push(f.map((i) => vertex(`${item.id} x ${i}`, i, [0, 0])));
        return;
      }
      const c = charts[chart[face]];
      const from = c.shared ?? c;
      from.at_vertex ??= new Map(from.vertices.map((i, n) => [i, n]));
      group.faces.push(f.map((i) => {
        const [x, y] = from.points[from.at_vertex.get(i)];
        return vertex(`${chart[face]} ${i}`, i, [(from.at[0] + x) / res, (from.at[1] + y) / res]);
      }));
    });
  });
  const extent = Math.max(0, ...charts.map((c) => Math.max(c.at[0] + c.w, c.at[1] + c.h)), ...obstacles.map((o) => Math.max(o[2], o[3])));
  const receipt = {
    faces_in: faces, faces_out: groups.flat().reduce((n, g) => n + g.faces.length, 0), items: mesh.items.length,
    charts: charts.map((c, chart) => ({ chart, item: c.item, faces: c.faces, density: c.density })),
    excluded: PLANT === 'drops-degenerate' ? [] : excluded,
    resolution: res, padding: params.padding, texel_density: params.texel_density, extent_px: extent,
  };
  return { mesh: writePlaced(mesh.glb.json, mesh.items, mesh.primitives, groups, mesh.glb.bin), receipt: Buffer.from(`${json(receipt)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const wrote = unwrap(params, Buffer.from(String(inputs.mesh ?? ''), 'base64'));
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `unwrap: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
