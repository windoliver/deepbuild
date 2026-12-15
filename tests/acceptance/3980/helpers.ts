import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect } from 'vitest';
import { PLUGIN, TRIPLE, navTool } from '../183/helpers.ts';
import { nodeAt, readNav, sha256, type Nav } from '../271/graph.ts';
import type { JsonObject } from '../2009/helpers.ts';
import { TILES_ACROSS, TILE_SIZE, referenceParams, tiledParams, type Pair, type Tile, type V3 } from './level.ts';

export { TIMEOUT } from '../2009/helpers.ts';
export type { JsonObject };

export const AC = { 1: '#3980.a13b1881', 2: '#3980.81f6918d', 3: '#3980.457f8027', 4: '#3980.06534938' } as const;

export const PLANT_ENV = 'DEEP_3980_PLANT';
export type Plant = 'no_opposite_edge_portals' | 'tile_keyed_by_level' | 'cross_tile_links_dropped';
export const MANIFEST = 'tiles';
export const tileOutput = ([tx, ty]: Tile): string => `tile.${tx}.${ty}`;
export const tileName = ([tx, ty]: Tile): string => `(${tx}, ${ty})`;
const EPS = 1e-6;
const SHOWN = 12;

const baked = new Map<string, Promise<Record<string, Buffer>>>();
export function navigateOutputs(params: JsonObject, from: JsonObject, plant?: Plant): Promise<Record<string, Buffer>> {
  const key = JSON.stringify([params, from, plant ?? null]);
  let run = baked.get(key);
  if (!run) { run = runNavigate(params, from, plant); baked.set(key, run); }
  return run;
}

export async function runNavigate(params: JsonObject, from: JsonObject, plant?: Plant): Promise<Record<string, Buffer>> {
  const t = await navTool();
  const entry = join(PLUGIN, t.dir, t.entry);
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  for (const k of ['DEEP_183_PLANT', 'DEEP_271_PLANT', 'DEEP_272_PLANT', PLANT_ENV]) delete env[k];
  if (plant) env[PLANT_ENV] = plant;
  const input = JSON.stringify({ params, inputs: { from: Buffer.from(JSON.stringify(from)).toString('base64') } });
  const run = spawnSync(process.execPath, [entry], { cwd: join(PLUGIN, t.dir), input, encoding: 'utf8', maxBuffer: 1 << 30, env, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const what = `the navigate tool ${t.tool}${plant ? ` planted ${plant}` : ''}`;
  expect(run.status, `${what} exits 0: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse((run.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject;
  expect(answer['refused'], `${what} doesn't refuse ${JSON.stringify(params).slice(0, 300)}`).toBeUndefined();
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  return Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
}

export async function referenceGraph(from: JsonObject): Promise<Nav> {
  const out = await navigateOutputs(referenceParams(), from);
  expect(Object.keys(out), 'without tiled the navigate tool writes its one graph as the output graph').toContain('graph');
  return readNav(out['graph']!);
}

export interface Portal { from: [number, number, number]; to: [number, number, number]; kind: string; cost: number; rise: number }
export interface TileRead { tile: Tile; sha: string; graph: Nav; layers: Buffer }
export interface Tiled { tiles: Map<string, TileRead>; portals: Portal[]; outputs: Record<string, Buffer> }

export async function tiledBake(from: JsonObject, plant?: Plant): Promise<Tiled> {
  const outputs = await navigateOutputs(tiledParams(), from, plant);
  const what = `with tiled: {tile_size: ${TILE_SIZE}} the navigate tool${plant ? ` planted ${plant}` : ''}`;
  expect(Object.keys(outputs), `${what} writes the tile manifest as the output ${MANIFEST}`).toContain(MANIFEST);
  const manifest = JSON.parse(outputs[MANIFEST]!.toString('utf8')) as { tile_size?: number; tiles?: { tx: number; ty: number; sha256: string }[]; portals?: Portal[] };
  expect(manifest.tile_size, `${what} names its tile size in the manifest`).toBe(TILE_SIZE);
  const listed = (manifest.tiles ?? []).map((t) => tileName([t.tx, t.ty])).sort();
  expect(listed, `${what} lists each of the ${TILES_ACROSS} x ${TILES_ACROSS} tiles of the 64 m level once`).toEqual(allTiles().map(tileName).sort());
  const tiles = new Map<string, TileRead>();
  for (const t of manifest.tiles!) {
    const tile: Tile = [t.tx, t.ty];
    const bytes = outputs[tileOutput(tile)];
    expect(bytes, `${what} writes tile ${tileName(tile)} as the output ${tileOutput(tile)}`).toBeDefined();
    expect(sha256(bytes!), `tile ${tileName(tile)}'s hash in the manifest is the sha256 of its bytes`).toBe(t.sha256);
    tiles.set(tileName(tile), readTile(bytes!, tile));
  }
  return { tiles, portals: manifest.portals ?? [], outputs };
}

export function readTile(bytes: Buffer, tile: Tile): TileRead {
  const name = `tile ${tileName(tile)}`;
  expect(bytes.length >= 20 && bytes.toString('latin1', 0, 4), `${name} opens with the magic NAVT`).toBe('NAVT');
  expect(bytes.readUInt32LE(4), `${name} is nav.tiled@1's tile version 1`).toBe(1);
  expect([bytes.readInt32LE(8), bytes.readInt32LE(12)], `${name} names its own (tx, ty)`).toEqual(tile);
  const length = bytes.readUInt32LE(16);
  expect(20 + length, `${name}'s graph of ${length} bytes ends before its layers`).toBeLessThan(bytes.length);
  const graph = readNav(bytes.subarray(20, 20 + length));
  const layers = bytes.subarray(20 + length);
  expect(graph.source, `${name}'s graph is keyed by the sha256 of its compressed layers`).toBe(sha256(layers));
  return { tile, sha: sha256(bytes), graph, layers };
}

export const allTiles = (): Tile[] => Array.from({ length: TILES_ACROSS * TILES_ACROSS }, (_, n) => [n % TILES_ACROSS, Math.floor(n / TILES_ACROSS)] as Tile);
const tileOfCell = (cell: number, [i, k]: [number, number]): Tile => [Math.floor(((i + 0.5) * cell) / TILE_SIZE), Math.floor(((k + 0.5) * cell) / TILE_SIZE)];
const nodeKey = (g: Nav, n: number): string => { const x = g.nodes[n]!; return `cell [${x.cell.join(', ')}] floor ${x.floor.toFixed(3)}`; };

interface Stitched { count: number; offset: Map<string, number>; at: { tile: string; node: number }[]; edges: [number, number, number][]; byKey: Map<string, number> }
function stitch(t: Tiled): Stitched {
  const offset = new Map<string, number>();
  const at: { tile: string; node: number }[] = [];
  const byKey = new Map<string, number>();
  for (const [name, tr] of t.tiles) {
    offset.set(name, at.length);
    tr.graph.nodes.forEach((_, n) => { byKey.set(nodeKey(tr.graph, n), at.length); at.push({ tile: name, node: n }); });
  }
  const edges: [number, number, number][] = [];
  for (const [name, tr] of t.tiles) for (const l of tr.graph.links) edges.push([offset.get(name)! + l.a, offset.get(name)! + l.b, l.cost]);
  for (const p of t.portals) {
    const [a, b] = [endOf(t, offset, p.from), endOf(t, offset, p.to)];
    if (a !== null && b !== null) edges.push([a, b, p.cost]);
  }
  return { count: at.length, offset, at, edges, byKey };
}
function endOf(t: Tiled, offset: Map<string, number>, [tx, ty, n]: [number, number, number]): number | null {
  const tr = t.tiles.get(tileName([tx, ty]));
  return tr && Number.isInteger(n) && n >= 0 && n < tr.graph.nodes.length ? offset.get(tileName([tx, ty]))! + n : null;
}
const portalEnd = (t: Tiled, [tx, ty, n]: [number, number, number]): string | null => {
  const tr = t.tiles.get(tileName([tx, ty]));
  return tr && Number.isInteger(n) && n >= 0 && n < tr.graph.nodes.length ? nodeKey(tr.graph, n) : null;
};

export function partitionMisses(t: Tiled, ref: Nav): string[] {
  const out: string[] = [];
  let held = 0;
  for (const [name, tr] of t.tiles) {
    held += tr.graph.nodes.length;
    tr.graph.nodes.forEach((n) => { const own = tileName(tileOfCell(ref.cell, n.cell)); if (own !== name) out.push(`tile ${name} holds a node at cell [${n.cell.join(', ')}], which lies in tile ${own}`); });
  }
  const tileKeys = new Map([...t.tiles].map(([name, tr]) => [name, new Set(tr.graph.nodes.map((_, n) => nodeKey(tr.graph, n)))]));
  ref.nodes.forEach((n, i) => { const own = tileName(tileOfCell(ref.cell, n.cell)); if (!tileKeys.get(own)?.has(nodeKey(ref, i))) out.push(`the reference graph's node at ${nodeKey(ref, i)} is in no node of its tile ${own}`); });
  if (held !== ref.nodes.length) out.push(`the tiles hold ${held} nodes; the reference graph holds ${ref.nodes.length}`);
  const linkKey = (a: string, b: string, kind: string): string => `${kind} ${a} → ${b}`;
  const stitched = new Map<string, { cost: number; where: string }>();
  for (const [name, tr] of t.tiles) for (const l of tr.graph.links) stitched.set(linkKey(nodeKey(tr.graph, l.a), nodeKey(tr.graph, l.b), l.kind), { cost: l.cost, where: `inside tile ${name}` });
  t.portals.forEach((p, i) => {
    const [a, b] = [portalEnd(t, p.from), portalEnd(t, p.to)];
    if (a === null || b === null) { out.push(`portal ${i} ${JSON.stringify(p)} names a node no tile holds`); return; }
    stitched.set(linkKey(a, b, p.kind), { cost: p.cost, where: `portal ${i}` });
  });
  const wanted = new Set<string>();
  for (const l of ref.links) {
    const [a, b] = [nodeKey(ref, l.a), nodeKey(ref, l.b)];
    const [ta, tb] = [tileName(tileOfCell(ref.cell, ref.nodes[l.a]!.cell)), tileName(tileOfCell(ref.cell, ref.nodes[l.b]!.cell))];
    const k = linkKey(a, b, l.kind);
    wanted.add(k);
    const got = stitched.get(k);
    const across = ta === tb ? `inside tile ${ta}` : `from tile ${ta} to tile ${tb}`;
    if (!got) out.push(`the reference graph's ${k}, ${across}, is ${ta === tb ? 'in no link of its tile' : 'in no portal'}`);
    else if (Math.abs(got.cost - l.cost) > EPS) out.push(`${k} costs ${got.cost} as ${got.where}, not the reference graph's ${l.cost}`);
  }
  for (const [k, v] of stitched) if (!wanted.has(k)) out.push(`${v.where} adds the ${k}, which the reference graph doesn't hold`);
  return out.slice(0, SHOWN);
}

function cheapest(count: number, edges: [number, number, number][], from: number, to: number): { cost: number; nodes: number[] } | null {
  const out: [number, number][][] = Array.from({ length: count }, () => []);
  for (const [a, b, c] of edges) out[a]!.push([b, c]);
  const best = new Float64Array(count).fill(Infinity);
  const prev = new Int32Array(count).fill(-1);
  const heap: [number, number][] = [];
  const push = (e: [number, number]): void => {
    heap.push(e);
    for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    return top;
  };
  best[from] = 0;
  push([0, from]);
  while (heap.length) {
    const [d, at] = pop();
    if (d > best[at]!) continue;
    if (at === to) break;
    for (const [b, c] of out[at]!) if (d + c < best[b]!) { best[b] = d + c; prev[b] = at; push([d + c, b]); }
  }
  if (!Number.isFinite(best[to]!)) return null;
  const nodes = [to];
  while (nodes[0] !== from) nodes.unshift(prev[nodes[0]!]!);
  return { cost: best[to]!, nodes };
}

export interface Routes { misses: string[]; tilesCrossed: Record<string, string[]> }
export function routeMisses(t: Tiled, ref: Nav, pairs: Pair[]): Routes {
  const s = stitch(t);
  const misses: string[] = [];
  const tilesCrossed: Record<string, string[]> = {};
  const refEdges = ref.links.map((l) => [l.a, l.b, l.cost] as [number, number, number]);
  for (const p of pairs) {
    const [ra, rb] = [nodeAt(ref, p.from), nodeAt(ref, p.to)];
    if (ra === undefined || rb === undefined) { misses.push(`${p.name}: ${JSON.stringify(ra === undefined ? p.from : p.to)} lies on no node of the reference graph`); continue; }
    const want = cheapest(ref.nodes.length, refEdges, ra, rb);
    if (!want) { misses.push(`${p.name}: the reference graph holds no route`); continue; }
    const [sa, sb] = [stitchedAt(t, s, p.from), stitchedAt(t, s, p.to)];
    if (sa === undefined || sb === undefined) { misses.push(`${p.name}: ${JSON.stringify(sa === undefined ? p.from : p.to)} lies on no node of its tile`); continue; }
    const got = cheapest(s.count, s.edges, sa, sb);
    if (!got) { misses.push(`${p.name}: no route over the tiles and portals; the reference graph's costs ${want.cost}`); continue; }
    if (Math.abs(got.cost - want.cost) > EPS) misses.push(`${p.name}: the route over the tiles and portals costs ${got.cost}, the reference graph's ${want.cost}`);
    tilesCrossed[p.name] = [...new Set(got.nodes.map((n) => s.at[n]!.tile))];
  }
  return { misses, tilesCrossed };
}
function stitchedAt(t: Tiled, s: Stitched, p: V3): number | undefined {
  const tr = t.tiles.get(tileName([Math.floor(p[0] / TILE_SIZE), Math.floor(p[2] / TILE_SIZE)]));
  if (!tr) return undefined;
  const n = nodeAt(tr.graph, p);
  return n === undefined ? undefined : s.offset.get(tileName(tr.tile))! + n;
}

export function onlyTileChangedMisses(before: Tiled, after: Tiled, changed: Tile): string[] {
  const out: string[] = [];
  for (const tile of allTiles()) {
    const [a, b] = [before.tiles.get(tileName(tile))!, after.tiles.get(tileName(tile))!];
    const same = a.sha === b.sha && before.outputs[tileOutput(tile)]!.equals(after.outputs[tileOutput(tile)]!);
    if (tileName(tile) === tileName(changed) && same) out.push(`tile ${tileName(tile)}'s hash ${a.sha} didn't change with the geometry inside it`);
    if (tileName(tile) !== tileName(changed) && !same) out.push(`tile ${tileName(tile)}'s hash changed from ${a.sha} to ${b.sha}, though no geometry inside it changed`);
  }
  const away = (t: Tiled): string[] => t.portals.filter((p) => ![p.from, p.to].some(([tx, ty]) => tileName([tx, ty]) === tileName(changed))).map((p) => JSON.stringify([p.from, p.to, p.kind, p.cost, p.rise])).sort();
  const [pa, pb] = [away(before), away(after)];
  const lost = pa.filter((p) => !pb.includes(p));
  const added = pb.filter((p) => !pa.includes(p));
  if (lost.length || added.length) out.push(`portals that touch no end in tile ${tileName(changed)} changed: lost ${lost.slice(0, 3).join(', ') || 'none'}, added ${added.slice(0, 3).join(', ') || 'none'}`);
  return out;
}

export function crossTileLinkMisses(t: Tiled, ref: Nav, kind: string, from: Tile, to: Tile): string[] {
  const spans = ref.links.filter((l) => l.kind === kind && tileName(tileOfCell(ref.cell, ref.nodes[l.a]!.cell)) === tileName(from) && tileName(tileOfCell(ref.cell, ref.nodes[l.b]!.cell)) === tileName(to));
  if (!spans.length) return [`the reference graph holds no ${kind} link from tile ${tileName(from)} to tile ${tileName(to)}; the fixture gives none`];
  const resolved = new Set(t.portals.filter((p) => p.kind === kind).map((p) => `${portalEnd(t, p.from)} → ${portalEnd(t, p.to)}`));
  return spans.filter((l) => !resolved.has(`${nodeKey(ref, l.a)} → ${nodeKey(ref, l.b)}`))
    .map((l) => `the ${kind} link from ${nodeKey(ref, l.a)} in tile ${tileName(from)} to ${nodeKey(ref, l.b)} in tile ${tileName(to)} has no portal that resolves to its ends`).slice(0, SHOWN);
}
