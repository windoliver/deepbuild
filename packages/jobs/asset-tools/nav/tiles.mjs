import { createHash } from 'node:crypto';
import { gridBytes } from './graph.mjs';
import { KIND } from './links.mjs';
import { Refused } from './world.mjs';

const NONE = -0x80000000;
const KIND_NAME = Object.fromEntries(Object.entries(KIND).map(([name, n]) => [n, name]));
const sha256 = (b) => createHash('sha256').update(b).digest();

function across(size, cell) {
  const n = Math.round(size / cell);
  if (n < 1 || Math.abs(n * cell - size) > 1e-6 * size) throw new Refused(`tiled.tile_size ${size} m is no whole number of ${cell} m cells`);
  return n;
}

function layers(nodes, tx, ty, n) {
  const columns = Array.from({ length: n * n }, () => []);
  for (const { i, k, floor } of nodes) columns[(k - ty * n) * n + (i - tx * n)].push(floor);
  const depth = columns.reduce((m, c) => Math.max(m, c.length), 0);
  const words = [n, depth];
  for (let l = 0; l < depth; l++) {
    const runs = [];
    for (const c of columns) {
      const v = l < c.length ? c[l] : NONE;
      const last = runs[runs.length - 1];
      if (last && last[1] === v) last[0]++;
      else runs.push([1, v]);
    }
    words.push(runs.length, ...runs.flat());
  }
  const out = Buffer.alloc(4 * words.length);
  words.forEach((w, at) => out.writeInt32LE(w | 0, 4 * at));
  return out;
}

const costOf = (l, cell, h) => Math.fround(Math.sqrt((l.dx * cell) ** 2 + (l.dz * cell) ** 2 + (l.rise * h) ** 2) + (l.extra ?? 0) * h);

function dropped(plant, l, from, to) {
  if (plant === 'cross_tile_links_dropped') return l.kind !== KIND.walk;
  if (plant === 'no_opposite_edge_portals') return l.kind === KIND.walk && Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) === 1;
  return false;
}

export function tiledOutputs(g, p, h, version, names, size, level, plant) {
  const n = across(size, p.cell);
  const tiles = new Map();
  const where = g.nodes.map((node) => {
    const [tx, ty] = [Math.floor(node.i / n), Math.floor(node.k / n)];
    const key = `${tx}.${ty}`;
    if (!tiles.has(key)) tiles.set(key, { tx, ty, nodes: [], links: [] });
    const t = tiles.get(key);
    t.nodes.push(node);
    return { t, at: t.nodes.length - 1 };
  });
  const portals = [];
  for (const l of g.links) {
    const [a, b] = [where[l.a], where[l.b]];
    if (a.t === b.t) { a.t.links.push({ ...l, a: a.at, b: b.at }); continue; }
    const [from, to] = [[a.t.tx, a.t.ty], [b.t.tx, b.t.ty]];
    if (dropped(plant, l, from, to)) continue;
    portals.push({ from: [...from, a.at], to: [...to, b.at], kind: KIND_NAME[l.kind ?? KIND.walk], cost: costOf(l, p.cell, h), rise: Math.fround(l.rise * h) });
  }
  const order = [...tiles.values()].sort((x, y) => x.ty - y.ty || x.tx - y.tx);
  const out = {};
  const listed = [];
  for (const t of order) {
    const own = layers(t.nodes, t.tx, t.ty, n);
    const held = plant === 'tile_keyed_by_level' ? Buffer.concat([Buffer.from(level), own]) : own;
    const graph = gridBytes(t, p, sha256(held), h, version, names);
    const head = Buffer.alloc(20);
    head.write('NAVT', 0, 'latin1');
    head.writeUInt32LE(1, 4);
    head.writeInt32LE(t.tx, 8);
    head.writeInt32LE(t.ty, 12);
    head.writeUInt32LE(graph.length, 16);
    const bytes = Buffer.concat([head, graph, held]);
    out[`tile.${t.tx}.${t.ty}`] = bytes;
    listed.push({ tx: t.tx, ty: t.ty, sha256: sha256(bytes).toString('hex') });
  }
  out.tiles = Buffer.from(`${JSON.stringify({ tile_size: size, tiles: listed, portals })}\n`, 'utf8');
  return out;
}
