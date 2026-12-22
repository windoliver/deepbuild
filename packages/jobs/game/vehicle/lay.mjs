import { primitivesOf, readGlb, serve, writeGlb } from './glb.mjs';
import { cross, dot, span } from './parts.mjs';

const BEND = Math.cos((38 * Math.PI) / 180);
const HAIR = 1 / 64;
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const TURNS = Array.from({ length: 45 }, (_, k) => (k * Math.PI) / 90);
const sum = (list) => list.reduce((s, x) => s + x, 0);
const unit = (v) => { const long = Math.hypot(...v) || 1; return v.map((x) => x / long); };
const sides = ([a, b, c]) => [b, c].map((p) => p.map((x, k) => x - a[k]));
const doubled = (faces) => sum(faces.map((face) => { const [[ax, ay], [bx, by]] = sides(face); return ax * by - ay * bx; }));
const boxOf = (points) => [0, 1].map((k) => { const [lo, hi] = span(points, k); return hi - lo; });

function patchesOf(faces) {
  const edges = faces.map((face) => face.map((p, k) => [p.join(), face[(k + 1) % 3].join()].sort().join(' ')));
  const beside = new Map();
  edges.forEach((own, f) => own.forEach((edge) => beside.set(edge, [...(beside.get(edge) ?? []), f])));
  const turned = faces.map((face) => cross(...sides(face)));
  const size = turned.map((n) => Math.hypot(...n));
  const facing = turned.map(unit);
  const free = new Set(faces.map((_, f) => f).sort((a, b) => size[b] - size[a]));
  return Array.from(free, (seed) => {
    const own = [seed];
    free.delete(seed);
    for (const f of own) for (const edge of edges[f]) for (const g of beside.get(edge)) if (dot(facing[g], facing[seed]) >= BEND && free.delete(g)) own.push(g);
    return flat(own.map((f) => faces[f]), facing[seed], sum(own.map((f) => size[f]))).map((face, k) => ({ f: own[k], face }));
  });
}

function flat(faces, out, size) {
  const u = unit(cross(AXES.reduce((a, b) => (Math.abs(dot(b, out)) < Math.abs(dot(a, out)) ? b : a)), out));
  const v = cross(out, u);
  const points = faces.flat().map((p) => [dot(p, u), dot(p, v)]);
  const seen = doubled(faces.map((_, k) => points.slice(3 * k, 3 * k + 3)));
  const by = seen > 0 ? Math.sqrt(size / seen) : 1;
  const [best] = TURNS.map((a) => points.map(([x, y]) => [by * (x * Math.cos(a) - y * Math.sin(a)), by * (x * Math.sin(a) + y * Math.cos(a))])).map((at) => ({ at, box: boxOf(at) })).sort((a, b) => a.box[0] * a.box[1] - b.box[0] * b.box[1]);
  return faces.map((_, k) => best.at.slice(3 * k, 3 * k + 3));
}

function extent(boxes, density, padding) {
  const gap = padding + HAIR;
  const rows = boxes.map((box) => box.map((x) => x * density)).sort((a, b) => b[1] - a[1]);
  const width = rows.reduce((m, [w]) => Math.max(m, w), Math.sqrt(sum(rows.map(([w, h]) => (w + gap) * (h + gap)))));
  let [x, y, tall, far] = [padding / 2, padding / 2, 0, 0];
  for (const [w, h] of rows) {
    if (x > padding / 2 && x + w > width) [x, y, tall] = [padding / 2, y + tall + gap, 0];
    far = Math.max(far, x + w, y + h);
    [x, tall] = [x + w + gap, Math.max(tall, h)];
  }
  return far;
}

await serve(({ texel_density: density, resolution, padding }, { mesh }) => {
  const parts = primitivesOf(readGlb(mesh, 'the mesh'), 0).map(({ attributes: { POSITION: at }, order }) => patchesOf(Array.from({ length: order.length / 3 }, (_, f) => [0, 1, 2].map((k) => at[order[3 * f + k]]))));
  const boxes = parts.flat().map((patch) => boxOf(patch.flatMap(({ face }) => face)));
  let by = 1;
  while (by > 1 / 16 && extent(boxes, density * by, padding) > 0.99 * resolution) by *= 0.98;
  let laid = 0;
  return { mesh: writeGlb([{ name: 'flat', primitives: parts.map((patches) => {
    const at = new Map();
    const order = [];
    for (const patch of patches) {
      const thin = (doubled(patch.map(({ face }) => face)) / Math.max(...boxes[laid])) * density * by < HAIR;
      laid += 1;
      for (const { f, face } of patch) face.forEach((p, k) => {
        const key = `${laid} ${p}`;
        if (!at.has(key)) at.set(key, { index: at.size, p: [...p.map((x) => (thin ? 0 : x * by)), laid] });
        order[3 * f + k] = at.get(key).index;
      });
    }
    return { attributes: { POSITION: [...at.values()].map(({ p }) => p) }, order };
  }) }]) };
});
