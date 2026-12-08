import { Refused } from './world.mjs';

const EPS = 1e-6;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TAG_BITS = 32;

export function settledTags(tags) {
  if (!tags) return null;
  const names = Object.keys(tags);
  if (names.length > TAG_BITS) throw new Refused(`tags declares ${names.length} tags, and a node has ${TAG_BITS} tag bits: the 33rd, ${names[TAG_BITS]}, has none`);
  const long = names.find((n) => Buffer.byteLength(n, 'utf8') > 32);
  if (long) throw new Refused(`the tag name ${long} is over 32 bytes`);
  const odd = names.find((n) => (tags[n].near_drop === undefined) === (tags[n].inside === undefined));
  if (odd) throw new Refused(`the tag ${odd} gives ${tags[odd].near_drop === undefined ? 'neither' : 'both'} of near_drop and inside: a tag is one of them`);
  return names.map((name) => ({ name, ...tags[name] }));
}

function dropEdges(grid, pre, { cell, head, fall, plant }) {
  const edges = new Map();
  const add = (i, k, f, seg) => {
    const key = `${i},${k}`;
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push({ f, seg });
  };
  for (let ck = 0; ck < grid.depth; ck++) {
    for (let ci = 0; ci < grid.width; ci++) {
      const [i, k] = [ci + grid.i0, ck + grid.k0];
      for (const f of pre[ck * grid.width + ci]) {
        for (const [dx, dz] of SIDES) {
          const [ni, nk] = [ci + dx, ck + dz];
          const inside = ni >= 0 && nk >= 0 && ni < grid.width && nk < grid.depth;
          if (inside && !dropsAt(grid, pre, nk * grid.width + ni, f, head, fall, plant)) continue;
          const x = dx > 0 ? i + 1 : dx < 0 ? i : null;
          const z = dz > 0 ? k + 1 : dz < 0 ? k : null;
          add(i, k, f, x !== null ? [x * cell, k * cell, x * cell, (k + 1) * cell] : [i * cell, z * cell, (i + 1) * cell, z * cell]);
        }
      }
    }
  }
  return edges;
}

function dropsAt(grid, pre, at, f, head, fall, plant) {
  const floors = pre[at];
  if (floors.some((g) => Math.abs(g - f) <= grid.climb)) return false;
  if (plant === 'near_drop_ignores_floor_below') return true;
  if (grid.columns[at].some(([lo, hi]) => hi > f && lo < f + head)) return false;
  const below = floors.filter((g) => g < f);
  return !below.length || f - Math.max(...below) > fall;
}

function across([x, z], [x0, z0, x1, z1]) {
  const [ex, ez] = [x1 - x0, z1 - z0];
  const t = Math.max(0, Math.min(1, ((x - x0) * ex + (z - z0) * ez) / (ex * ex + ez * ez)));
  return Math.hypot(x - x0 - t * ex, z - z0 - t * ez);
}

function nearDrop(edges, { cell, climb }, plant) {
  const all = plant === 'near_drop_any_distance' ? [...edges.values()].flat() : null;
  return ([x, , z], f, m) => {
    if (all) return all.some((e) => Math.abs(e.f - f) <= climb);
    const reach = Math.ceil(m / cell) + 1;
    const [i, k] = [Math.floor(x / cell), Math.floor(z / cell)];
    for (let b = k - reach; b <= k + reach; b++) {
      for (let a = i - reach; a <= i + reach; a++) {
        for (const e of edges.get(`${a},${b}`) ?? []) if (Math.abs(e.f - f) <= climb && across([x, z], e.seg) <= m + EPS) return true;
      }
    }
    return false;
  };
}

const inBox = (p, { min, max }, plan) => [0, 1, 2].every((c) => (plan && c === 1) || (p[c] >= min[c] - EPS && p[c] <= max[c] + EPS));

export function tagger(tags, grid, pre, { cell, height, fall, plant }) {
  const head = Math.ceil(height / grid.h - EPS);
  const edges = tags.some((t) => t.near_drop !== undefined) ? dropEdges(grid, pre, { cell, head, fall: fall ?? grid.climb, plant }) : new Map();
  const near = nearDrop(edges, { cell, climb: grid.climb }, plant);
  return (point, f) => tags.reduce((bits, t, bit) => {
    const hit = t.near_drop !== undefined ? near(point, f, t.near_drop) : t.inside.some((box) => inBox(point, box, plant === 'inside_plan_only'));
    return hit ? (bits | (1 << bit)) >>> 0 : bits;
  }, 0);
}
