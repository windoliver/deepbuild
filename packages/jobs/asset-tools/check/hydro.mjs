import { readInput } from '../erode/plate.mjs';
import { readAccessor, readGlb } from '../mesh/gltf.mjs';

const MM = 0.001;
const MOST = 8;

function curvesOf(rivers) {
  const { curves } = JSON.parse(rivers.toString('utf8'));
  if (!Array.isArray(curves) || !curves.every((c) => Array.isArray(c?.points))) throw Error('rivers holds no curves of points');
  return curves;
}

function plateOf(grid, bed) {
  const { cols, rows, spacing } = grid;
  const [x0, z0] = [-(cols - 1) * spacing / 2, -(rows - 1) * spacing / 2];
  return (x, z) => {
    const [u, v] = [(x - x0) / spacing, (z - z0) / spacing];
    const c = Math.max(0, Math.min(cols - 2, Math.floor(u)));
    const r = Math.max(0, Math.min(rows - 2, Math.floor(v)));
    const [fu, fv] = [u - c, v - r];
    const at = (cc, rr) => bed[rr * cols + cc];
    if (fu + fv <= 1) return at(c, r) + fu * (at(c + 1, r) - at(c, r)) + fv * (at(c, r + 1) - at(c, r));
    return at(c + 1, r + 1) + (1 - fu) * (at(c, r + 1) - at(c + 1, r + 1)) + (1 - fv) * (at(c + 1, r) - at(c + 1, r + 1));
  };
}

export function descends(rivers) {
  const found = [];
  for (const c of curvesOf(rivers)) {
    for (let k = 1; k < c.points.length && found.length < MOST; k++) {
      const [a, b] = [c.points[k - 1], c.points[k]];
      if (b.surface > a.surface + MM) found.push(`hydro.descent: the river ${c.id} rises ${b.surface - a.surface} m from (${a.x}, ${a.z}) to (${b.x}, ${b.z})`);
    }
  }
  return found;
}

export function grounded(params, from, bedBytes, rivers, surface) {
  const grid = readInput(from, params);
  const { cols, rows, h } = grid;
  const n = cols * rows;
  if (bedBytes.length !== 8 * n) return [`hydro.ground: bed.f64 holds ${bedBytes.length} bytes, not ${n} f64 heights`];
  const bed = Float64Array.from({ length: n }, (_, i) => bedBytes.readDoubleLE(8 * i));
  const found = [];
  const say = (text) => { if (found.length < MOST) found.push(`hydro.ground: ${text}`); };
  for (let i = 0; i < n; i++) if (bed[i] > h[i] + MM) say(`the bed at [${i % cols}, ${Math.floor(i / cols)}] stands ${bed[i] - h[i]} m above the input's ground`);
  const ground = plateOf(grid, bed);
  const glb = readGlb(surface);
  const { values } = readAccessor(glb, glb.json.meshes?.[0]?.primitives?.[0]?.attributes?.POSITION);
  for (let v = 0; v < values.length; v += 3) {
    const [x, y, z] = [values[v], values[v + 1], values[v + 2]];
    const g = ground(x, z);
    if (y < g - MM) say(`the water surface at (${x}, ${z}) is ${g - y} m below the ground`);
  }
  for (const c of curvesOf(rivers)) {
    for (const p of c.points) {
      const g = ground(p.x, p.z);
      if (p.surface < g - MM) say(`the river ${c.id} at (${p.x}, ${p.z}) is ${g - p.surface} m below the ground`);
      if (p.surface > g + params.freeboard + MM) say(`the river ${c.id} at (${p.x}, ${p.z}) stands ${p.surface - g} m above the ground, more than freeboard ${params.freeboard} m`);
    }
  }
  return found;
}
