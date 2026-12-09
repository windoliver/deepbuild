import { createHash } from 'node:crypto';
import { readWorld, Refused } from './world.mjs';
import { levelSource, voxelize, within } from './voxel.mjs';
import { cells, gridBytes, meshBytes, rectangles, standing, walkable } from './graph.mjs';
import { plateCells, plateGraph, plateSource, readPlate } from './terrain.mjs';
import { KIND, settledLinks, typedLinks } from './links.mjs';
import { settledTags, tagger } from './tags.mjs';
import { shapesBytes } from './shapes.mjs';
import { tiledOutputs } from './tiles.mjs';

const EPS = 1e-6;
const PLANTS = ['skip_erosion', 'skip_climb', 'skip_slope', 'raster_list_order_strict', 'land_mask_all_classes', 'drop_both_ways', 'skip_landing_clearance', 'wall_face_of_top', 'links_under_nav1', 'no_air_jump', 'near_drop_any_distance', 'near_drop_ignores_floor_below', 'inside_plan_only', 'copy_box_moved', 'no_opposite_edge_portals', 'tile_keyed_by_level', 'cross_tile_links_dropped'];

export function settled(params, spacing) {
  const radius = params.capsule.radius;
  return {
    form: params.form ?? 'mesh',
    capsule: { radius, height: params.capsule.height },
    climb: params.climb,
    slope: params.slope ?? 45,
    cell: Math.fround(params.cell ?? spacing ?? radius / 3),
    ...(params.bounds ? { bounds: params.bounds } : {}),
    links: settledLinks(params.links, radius, Math.fround(params.cell ?? spacing ?? radius / 3)),
  };
}

function meshTyped(m, links) {
  const pairs = new Map(m.links.map((l) => [`${l.a},${l.b}`, { ...l, kind: KIND.walk }]));
  for (const l of links.filter((x) => x.kind !== KIND.walk)) {
    const [a, b] = [m.owner[l.a], m.owner[l.b]];
    if (a !== b && !pairs.has(`${a},${b}`)) pairs.set(`${a},${b}`, { ...l, a, b });
  }
  return { ...m, links: [...pairs.values()].sort((x, y) => x.a - y.a || x.b - y.b) };
}

function tagged(g, grid, pre, p, tags, plant) {
  const tag = tagger(tags, grid, pre, { cell: p.cell, height: p.capsule.height, fall: p.links?.drop ? Math.floor(p.links.drop.fall / grid.h + EPS) : undefined, plant });
  const nodes = g.nodes.map((n) => ({ ...n, tags: tag([(n.i + 0.5) * p.cell, n.floor * grid.h, (n.k + 0.5) * p.cell], n.floor) }));
  const polys = (m) => ({ ...m, polys: m.polys.map((r) => ({ ...r, tags: tag([((r.i0 + r.i1 + 1) * p.cell) / 2, r.floor * grid.h, ((r.k0 + r.k1 + 1) * p.cell) / 2], r.floor) })) });
  return { g: { ...g, nodes }, polys };
}

function bakeWorld(params, doc, plant) {
  const p = settled(params);
  const tags = settledTags(params.tags);
  const solids = readWorld(doc);
  const full = voxelize(solids, p.cell, plant);
  const source = levelSource(full);
  const grid = within(full, p.cell, p.bounds);
  grid.climb = Math.floor(p.climb / grid.h + EPS);
  const pre = walkable(grid, { height: p.capsule.height, slope: p.slope, plant });
  const floors = standing(grid, pre, { radius: p.capsule.radius, cell: p.cell, plant });
  const bare = cells(floors, grid, plant === 'skip_climb' ? Infinity : grid.climb);
  if (!bare.nodes.length) throw new Refused('the world has no cell this capsule can stand on');
  const shapes = params.shapes ? { shapes: shapesBytes(solids, source, plant) } : {};
  if (params.tiled && p.form !== 'grid') throw new Refused('tiled bakes the grid form only; give form: "grid"');
  const tiles = (g, version, names) => (params.tiled ? tiledOutputs(g, p, grid.h, version, names, params.tiled.tile_size ?? 16, source, plant) : {});
  if (!p.links && !tags) return { graph: p.form === 'grid' ? gridBytes(bare, p, source, grid.h) : meshBytes(rectangles(bare), p, source, grid.h), ...shapes, ...tiles(bare, 1, []) };
  const version = p.links?.ride?.length ? 4 : p.links?.jump?.arc ? 3 : 2;
  const { g, polys } = tags ? tagged(bare, grid, pre, p, tags, plant) : { g: bare, polys: (m) => m };
  const names = tags ? tags.map((t) => t.name) : [];
  const gravity = Math.abs(Array.isArray(doc.gravity) ? Number(doc.gravity[1]) : -9.81);
  const all = { ...g, links: p.links ? typedLinks(g, grid, floors, solids, p, p.links, gravity, plant, doc.bodies) : g.links.map((l) => ({ ...l, kind: KIND.walk })) };
  const graph = p.form === 'grid' ? gridBytes(all, p, source, grid.h, version, names) : meshBytes(polys(meshTyped(rectangles(g), all.links)), p, source, grid.h, version, names);
  if (plant === 'links_under_nav1') graph.writeUInt32LE(1, 4);
  return { graph, ...shapes, ...tiles(all, version, names) };
}

function bakePlate(params, doc, plant) {
  const plate = readPlate(doc);
  const p = settled(params, plate.spacing);
  if (p.links || params.tags || params.shapes || params.tiled) throw new Refused('links, tags, shapes and tiles bake from a world\'s static shapes, and a terrain plate has none');
  if (p.form !== 'grid') throw new Refused('a terrain plate bakes the grid form only; give form: "grid"');
  const source = plateSource(plate);
  const floors = plateCells(plate, p.cell);
  const one = (c) => gridBytes(plateGraph(floors, { cell: p.cell, slope: c.slope, climb: c.climb, depth: c.depth, water: params.water, slopeCost: c.slope_cost ?? 0 }), { ...p, slope: c.slope, climb: c.climb }, source, 0.001);
  const out = { graph: one({ slope: p.slope, climb: p.climb }) };
  const classes = params.classes ?? [];
  const land = classes.find((c) => c.name === 'land');
  for (const c of classes) out[`graph.${c.name}`] = one(plant === 'land_mask_all_classes' && land ? { ...c, slope: land.slope, climb: land.climb, depth: land.depth } : c);
  return out;
}

export function navigate(params, inputs, plant) {
  if (plant !== undefined && !PLANTS.includes(plant)) throw new Refused(`the planted baker ${plant} is none of ${PLANTS.join(', ')}`);
  if (!inputs.from) throw new Refused('the job takes a world or a terrain plate as its input from');
  let doc;
  try { doc = JSON.parse(Buffer.from(inputs.from).toString('utf8')); } catch { throw new Refused('the input from is no JSON document'); }
  const graphs = doc?.kind === 'plate@1' ? bakePlate(params, doc, plant) : bakeWorld(params, doc, plant);
  const g = graphs.graph;
  const receipt = { graph: createHash('sha256').update(g).digest('hex'), form: g.readUInt32LE(8) ? 'mesh' : 'grid', source: g.subarray(32, 64).toString('hex'), nodes: g.readUInt32LE(64), links: g.readUInt32LE(68) };
  return { ...graphs, receipt: Buffer.from(`${JSON.stringify(receipt)}\n`, 'utf8') };
}
