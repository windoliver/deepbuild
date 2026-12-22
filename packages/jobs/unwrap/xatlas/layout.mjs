const STRETCH = 0.25;
const DENSITY = 0.1;
const ROUNDING = 2 ** -20;

const sub = (a, b) => a.map((x, k) => x - b[k]);
const dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const long = Math.hypot(...v) || 1; return v.map((x) => x / long); };
const sum = (list) => list.reduce((s, x) => s + x, 0);
const sides = ([a, b, c]) => [sub(b, a), sub(c, a)];
const cover = (corners) => { const [[au, av], [bu, bv]] = sides(corners); return (au * bv - bu * av) / 2; };
const edges = (corners) => corners.map((p, k) => [p, corners[(k + 1) % 3]]);

export function thinFaces(faces, world, areas) {
  const reach = world.reduce((most, p) => Math.max(most, ...p.map(Math.abs)), 0);
  return faces.map((face, f) => 2 * areas[f] <= ROUNDING * reach * Math.max(...edges(face.map((v) => world[v])).map(([a, b]) => Math.hypot(...sub(b, a)))));
}

export function shrink(own, density) {
  const world = sum(own.map((face) => face.area));
  if (Math.sqrt(sum(own.map((face) => cover(face.uv))) / world) <= (1 + DENSITY) * density) return null;
  return [0, 1].map((axis) => {
    const steep = sum(own.map(({ at, uv, area }) => {
      const [[a, b], [s, t]] = [sides(at), sides(uv).map((side) => side[axis])];
      return (s * s * dot(b, b) - 2 * s * t * dot(a, b) + t * t * dot(a, a)) / (4 * area);
    }));
    return Math.min(1, density / Math.sqrt(steep / world));
  });
}

export function offLimits(own, density) {
  const covers = own.map((face) => cover(face.uv));
  if (covers.some((s) => s < 0)) return true;
  const world = sum(own.map((face) => face.area));
  const ratio = sum(covers) / world;
  if (Math.abs(Math.sqrt(ratio) - density) > DENSITY * density) return true;
  const rows = own.map(({ area }, k) => {
    const s = covers[k] / area / ratio;
    return [s > 0 ? Math.max(s, 1 / s) - 1 : Infinity, area];
  }).sort((a, b) => a[0] - b[0]);
  let seen = 0;
  return rows.find(([, area]) => (seen += area) >= 0.99 * world)[0] > STRETCH;
}

export function patchesOf(own, bend) {
  const least = Math.cos((bend * Math.PI) / 180);
  const facing = own.map(({ at }) => unit(cross(...sides(at))));
  const named = own.map(({ at }) => edges(at).map((edge) => edge.map(String).sort().join(' ')));
  const beside = Map.groupBy(named.flatMap((names, f) => names.map((name) => ({ name, f }))), ({ name }) => name);
  const free = new Set(own.map((_, f) => f).sort((a, b) => own[b].area - own[a].area));
  return Array.from(free, (seed) => {
    if (!free.delete(seed)) return [];
    const patch = [seed];
    for (const f of patch) for (const name of named[f]) for (const { f: g } of beside.get(name)) if (dot(facing[g], facing[seed]) >= least && free.delete(g)) patch.push(g);
    return patch.map((f) => own[f]);
  });
}
