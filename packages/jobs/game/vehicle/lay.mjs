import { primitivesOf, readGlb, serve, writeGlb } from './glb.mjs';
import { cross, dot, span } from './parts.mjs';

const BEND = Math.cos((38 * Math.PI) / 180);
const STEEP = 0.1;
const SMALL = 0.001;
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
  const patches = Array.from(free, (seed) => {
    const own = [seed];
    free.delete(seed);
    for (const f of own) for (const edge of edges[f]) for (const g of beside.get(edge)) if (dot(facing[g], facing[seed]) >= BEND && free.delete(g)) own.push(g);
    return { seed, own };
  });
  joinSmall(patches, { faces, edges, beside, facing, size });
  return patches.filter(({ own }) => own.length).map(({ seed, own }) => {
    own.sort((a, b) => a - b);
    const laid = flat(own.map((f) => faces[f]), facing[seed], sum(own.map((f) => size[f])));
    const points = laid.flat();
    return { own, laid, across: doubled(laid) / Math.max(...boxOf(points)) || 0, ends: [0, 1].map((k) => span(points, k)) };
  }).sort((a, b) => a.own[0] - b.own[0]);
}

function joinSmall(patches, { faces, edges, beside, facing, size }) {
  const holder = new Map(patches.flatMap((patch) => patch.own.map((f) => [f, patch])));
  const sizeOf = new Map(patches.map((patch) => [patch, sum(patch.own.map((f) => size[f]))]));
  for (const patch of patches.toSorted((a, b) => sizeOf.get(a) - sizeOf.get(b))) {
    const border = new Map();
    for (const f of patch.own) edges[f].forEach((edge, k) => {
      const both = beside.get(edge);
      const other = both.length === 2 ? holder.get(both.find((g) => g !== f)) : patch;
      if (other !== patch) border.set(other, (border.get(other) ?? 0) + Math.hypot(...faces[f][k].map((x, i) => x - faces[f][(k + 1) % 3][i])));
    });
    const takes = (other) => sizeOf.get(patch) <= SMALL * sizeOf.get(other) && patch.own.every((f) => dot(facing[f], facing[other.seed]) >= STEEP);
    const [into] = [...border.keys()].filter(takes).sort((a, b) => border.get(b) - border.get(a));
    if (!into) continue;
    for (const f of patch.own) holder.set(f, into);
    into.own.push(...patch.own.splice(0));
  }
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

function extent(boxes, padding) {
  const gap = padding + HAIR;
  const rows = boxes.sort((a, b) => b[1] - a[1]);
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
  const thin = ({ across }, by) => across * density * by < HAIR;
  const boxIn = (by) => ({ laid: [first], ends }) => {
    const written = (x) => Math.fround(x * by);
    const area = Math.abs(doubled([first.map((p) => p.map(written))]));
    const upright = [1, area * (1 / area)];
    return ends.map((end, k) => {
      const [lo, hi] = end.map((x) => (written(x) - written(first[0][k])) * upright[k] * density);
      return hi - lo;
    });
  };
  const boxes = (by) => parts.flat().filter((patch) => !thin(patch, by)).map(boxIn(by));
  let by = 1;
  while (by > 1 / 16 && extent(boxes(by), padding) > resolution) by *= 0.98;
  let laid = 0;
  return { mesh: writeGlb([{ name: 'flat', primitives: parts.map((patches) => {
    const at = new Map();
    const order = [];
    for (const patch of patches) {
      const scale = thin(patch, by) ? 0 : by;
      laid += 1;
      patch.laid.forEach((face, i) => face.forEach((p, k) => {
        const key = `${laid} ${p}`;
        if (!at.has(key)) at.set(key, { index: at.size, p: [...p.map((x) => x * scale), laid] });
        order[3 * patch.own[i] + k] = at.get(key).index;
      }));
    }
    return { attributes: { POSITION: [...at.values()].map(({ p }) => p) }, order };
  }) }]) };
});
