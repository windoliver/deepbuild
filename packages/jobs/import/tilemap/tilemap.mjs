import { createHash } from 'node:crypto';
import { atlasOf, GID, numbering } from './atlas.mjs';
import { readMap, refusal } from './maps.mjs';

const PLANT = process.env.DEEP_515_PLANT;
const PLANT_2388 = process.env.DEEP_2388_PLANT;
const FLIPS = 0xe0000000;
const BITS = 0xf0000000;
const HEX_TURN = 0x10000000;
const LAYOUTS = { orthogonal: 'square', isometric: 'isometric', staggered: 'isometric', hexagonal: 'hex' };

const cellOf = (layer, i) => `(${layer.xs[i]}, ${layer.ys[i]})`;
const named = (layer) => JSON.stringify(layer.name);
const itemId = (name, n) => `${name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, '') || 'layer'}${n ? `-${n}` : ''}`;

function column(dtype, values) {
  const size = { i32: 4, u16: 2, u8: 1 }[dtype];
  const b = Buffer.alloc(size * values.length);
  values.forEach((v, i) => (dtype === 'i32' ? b.writeInt32LE(v, i * 4) : dtype === 'u16' ? b.writeUInt16LE(v, i * 2) : b.writeUInt8(v, i)));
  return { dtype, len: values.length, data: b.toString('base64') };
}

function layersOf(map, params) {
  const tiled = map.layers.filter((l) => l.kind === 'tiles');
  const names = params.layers ?? tiled.map((l) => l.name);
  if (!names.length) throw refusal('layer_missing', 'the map has no tile layer');
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice !== undefined) throw refusal('layer_names_repeat', `two of the tile layers to import are named ${JSON.stringify(twice)}; rename one, as each layer's table goes by its name`);
  return names.map((name) => {
    const layer = tiled.find((l) => l.name === name);
    if (!layer) throw refusal('layer_missing', `the map has no tile layer ${JSON.stringify(name)}; its tile layers are ${tiled.map((l) => l.name).join(', ') || 'none'}`);
    return layer;
  });
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function imagesOf(params, given) {
  const images = params.images ?? [];
  if (Array.isArray(images)) {
    if (!images.every((s) => typeof s === 'string' && s)) throw refusal('images_unreadable', 'images lists each image source the map names, as text');
    if (images.length !== given.length) throw refusal('images_unmatched', `images names ${images.length} image sources and ${given.length} images were given; name the source each input stands for, in order`);
    return (source) => given[images.indexOf(source)];
  }
  const hashes = typeof images === 'object' && images !== null ? Object.entries(images) : null;
  if (!hashes || hashes.some(([, h]) => typeof h !== 'string' || !/^[0-9a-f]{64}$/.test(h))) throw refusal('images_unreadable', 'images is a list of image sources in input order, or an object of each source to its image\'s SHA-256');
  const bySha = new Map(given.map((b) => [sha256(b), b]));
  const named = new Set(hashes.map(([, h]) => h));
  const stray = [...bySha.keys()].find((h) => !named.has(h));
  if (stray) throw refusal('images_unmatched', `the image ${stray} was given, and images names no source for it`);
  return (source) => (Object.hasOwn(images, source) ? bySha.get(images[source]) : undefined);
}

const mod2 = (v) => ((v % 2) + 2) % 2;

function layoutOf(map) {
  const shape = LAYOUTS[map.orientation];
  if (!shape) throw refusal('layout_unsupported', `the map's layout is ${map.orientation}, and the import reads orthogonal, isometric, staggered and hexagonal maps`, { layout: map.orientation });
  const tile = [map.tilewidth, map.tileheight];
  const { index, side } = map.stagger;
  const rows = (map.stagger.axis === 'y') !== (PLANT_2388 === 'swaps_stagger_axis');
  const shifted = (i) => (index === 'even' ? 1 - mod2(i) : mod2(i));
  const same = (x, y) => [x, y];
  if (shape === 'hex') {
    const cell = rows ? [tile[0], ((tile[1] + side) * 2) / 3] : [((tile[0] + side) * 2) / 3, tile[1]];
    return { shape, cell, tile, hex: { orient: rows ? 'pointy' : 'flat', offset: index === 'even' ? 'even' : 'odd' }, at: same };
  }
  if (map.orientation !== 'staggered') return { shape, cell: tile, tile, at: same };
  if (PLANT_2388 === 'reads_stagger_as_square') return { shape: 'square', cell: tile, tile, at: same };
  const iso = (a, b) => [(a + b) / 2, (b - a) / 2];
  const at = rows ? (x, y) => iso(2 * x + shifted(y) - shifted(0), y) : (x, y) => iso(x, 2 * y + shifted(x) - shifted(0));
  return { shape, cell: tile, tile, at, tilesOnly: true };
}

function tiled(layer) {
  const keep = [...layer.gids.keys()].filter((i) => layer.gids[i] !== 0);
  return { xs: Int32Array.from(keep, (i) => layer.xs[i]), ys: Int32Array.from(keep, (i) => layer.ys[i]), gids: Uint32Array.from(keep, (i) => layer.gids[i]) };
}

function centerOf(grid, cx, cy) {
  const [w, h] = grid.cell;
  if (grid.shape === 'isometric') return [((cx - cy) * w) / 2, ((cx + cy) * h) / 2];
  if (grid.shape !== 'hex') return [cx * w, cy * h];
  const s = (v) => (grid.hex.offset === 'odd' ? mod2(v) : 1 - mod2(v));
  return grid.hex.orient === 'pointy' ? [w * (cx + s(cy) / 2), 0.75 * h * cy] : [0.75 * w * cx, h * (cy + s(cx) / 2)];
}

function drawOf(layout, set, [w, h]) {
  if (PLANT_2388 === 'leaves_draw_out') return null;
  const [tw, th] = layout.tile;
  const [dw, dh] = set.size === 'grid' ? [tw, th] : [w, h];
  const anchor = [(tw / 2 - set.offset[0]) / dw, (dh - th / 2 - set.offset[1]) / dh];
  const plain = dw === layout.cell[0] && dh === layout.cell[1] && anchor[0] === 0.5 && anchor[1] === 0.5;
  return plain ? null : { draw: [dw, dh], anchor };
}

function tableOf(layer, cells) {
  const lines = ['cx,cy,cell'];
  for (let i = 0; i < cells.length; i += 1) lines.push(`${layer.at[i][0]},${layer.at[i][1]},${cells[i] | 0}`);
  return Buffer.from(`${lines.join('\n')}\n`, 'utf8');
}

function objectsOf(map) {
  const lines = ['layer,id,name,type,x,y,width,height,rotation,gid'];
  const quoted = (s) => (/[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
  for (const l of map.layers.filter((x) => x.kind === 'objects')) {
    for (const o of l.objects) lines.push([quoted(l.name), o.id, quoted(o.name), quoted(o.type), o.x, o.y, o.width, o.height, o.rotation, o.gid | 0].join(','));
  }
  return Buffer.from(`${lines.join('\n')}\n`, 'utf8');
}

function setsOf(layout, layer, cells, atlas) {
  const classes = new Map();
  cells.forEach((g, i) => {
    if ((g & GID) === 0) return;
    const entry = atlas.index.get(g & GID);
    const band = atlas.bands[entry.band];
    const drawn = drawOf(layout, entry.set, band.cell);
    const key = `${entry.band} ${JSON.stringify(drawn)}`;
    if (!classes.has(key)) classes.set(key, { band, drawn, rows: [] });
    classes.get(key).rows.push({ i, entry, flip: (g & 0x80000000 ? 1 : 0) | (g & 0x40000000 ? 2 : 0) | (g & 0x20000000 ? 4 : 0) });
  });
  const sets = [...classes.values()].sort((a, b) => Number(!!a.drawn) - Number(!!b.drawn) || a.band.margin[1] - b.band.margin[1]);
  const tall = sets.filter((s) => s.drawn);
  if (tall.length > 1) {
    const sizes = tall.map((s) => s.drawn.draw.join(' × ')).join(' and ');
    throw refusal('layer_sizes', `the layer ${named(layer)} draws tiles of ${sizes} px, past its grid's ${layout.cell.join(' × ')} cell, and two sets can't keep the one order the file draws them in`, { layer: layer.name });
  }
  return sets;
}

function setParams(layout, layer, set, sha) {
  const { rows } = set;
  const animated = rows.some((r) => r.entry.frames > 1);
  const grid = { shape: layout.shape, cell: layout.cell, ...(layout.hex && { hex: layout.hex }) };
  return {
    mark: 'image', n: rows.length,
    atlas: { asset: sha, cell: set.band.cell, margin: set.band.margin, separation: set.band.separation, ...set.drawn },
    grid,
    columns: {
      cx: column('i32', rows.map((r) => layer.at[r.i][0])), cy: column('i32', rows.map((r) => layer.at[r.i][1])),
      tile: column('u16', rows.map((r) => r.entry.tile)), flip: column('u8', rows.map((r) => r.flip)),
      ...(animated && {
        frames: column('u8', rows.map((r) => r.entry.frames)),
        frame_rate: { dtype: 'str', len: rows.length, data: rows.map((r) => r.entry.rate ?? '1') },
      }),
    },
  };
}

function boundsOf(layout, layers, setsOf) {
  const grid = { shape: layout.shape, cell: layout.cell, hex: layout.hex };
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const add = ([x, y], [w, h], [ax, ay]) => {
    box[0] = Math.min(box[0], x - w * ax);
    box[1] = Math.min(box[1], y - h * ay);
    box[2] = Math.max(box[2], x + w * (1 - ax));
    box[3] = Math.max(box[3], y + h * (1 - ay));
  };
  for (const l of layers) {
    if (!l.infinite) for (const [cx, cy] of l.span) add(centerOf(grid, cx, cy), layout.cell, [0.5, 0.5]);
    for (const s of setsOf.get(l)) for (const r of s.rows) add(centerOf(grid, ...l.at[r.i]), s.drawn?.draw ?? layout.cell, s.drawn?.anchor ?? [0.5, 0.5]);
  }
  return Number.isFinite(box[0]) ? box : [0, 0, 0, 0];
}

function fragmentOf(map, layout, layers, setsOf, sha) {
  const [x0, y0, x1, y1] = boundsOf(layout, layers, setsOf);
  const items = {};
  layers.forEach((layer, k) => {
    setsOf.get(layer).forEach((set, j) => {
      const base = j ? `${layer.name} ${set.drawn?.draw.join('x') ?? set.band.cell.join('x')}` : layer.name;
      let n = 0;
      while (items[itemId(base, n)]) n += 1;
      const id = itemId(base, n);
      items[id] = { id, kind: 'marks@1', layer: 'main', name: layer.name, order: `a${k}${j ? String.fromCharCode(97 + j) : ''}`, at: { pos: [-x0, -y0, 0] }, params: setParams(layout, layer, set, sha) };
    });
  });
  const names = layers.map((l) => l.name).join(', ');
  const extent = layers.some((l) => l.infinite) ? 'a map of no fixed size' : `a ${map.width} x ${map.height} ${map.orientation} tile map`;
  return {
    format: 1, id: 'tilemap', profile: 'figure', title: `Tile map layers ${names}`,
    description: `The tile layers ${names} of ${extent}, each imported as atlas tile sets.`,
    items,
    size: [x1 - x0, y1 - y0], budget: { class: 'figure' }, layers: { main: { writer: 'import', title: 'Tile map import', order: 'a0' } },
    assets: { [sha]: { sha256: sha, license: 'NOASSERTION' } },
  };
}

function reportOf(map, layout, layers, cellsOf, atlas) {
  const issues = PLANT === 'drops_script_issue' ? [] : map.properties.map((p) => ({
    code: 'property_not_imported', at: p.at, name: p.name, type: p.type,
    what: `the property ${p.name} (${p.type}) at ${p.at} isn't imported: a map's property may hold a script, which the import never runs or keeps`,
  }));
  const layer = (l) => {
    const cells = cellsOf.get(l);
    const flipped = [...cells.keys()].filter((i) => cells[i] & FLIPS);
    const grid = { shape: layout.shape, cell: layout.cell, hex: layout.hex };
    const centers = Object.fromEntries([...cells.keys()].filter((i) => (cells[i] & GID) !== 0).map((i) => [cellOf(l, i), centerOf(grid, ...l.at[i])]));
    return [l.name, {
      size: [l.width, l.height],
      centers,
      flipped: { first: flipped.length ? `${l.name} ${cellOf(l, flipped[0])}` : null, cells: flipped.length },
      cells: cells.filter((g) => (g & GID) !== 0).length,
    }];
  };
  const animated = Object.fromEntries([...atlas.index.values()].filter((e) => e.frames > 1).map((e) => [e.label, { cells: e.frames, rate: e.rate }]));
  return Buffer.from(JSON.stringify({
    issues, orientation: map.orientation, layers: Object.fromEntries(layers.map(layer)), tiles: atlas.index.size,
    ...(Object.keys(animated).length && { animated }), ...(atlas.converted.length && { converted: atlas.converted }),
  }), 'utf8');
}

function hexTurned(layers) {
  for (const l of layers) {
    const i = l.gids.findIndex((g) => g & HEX_TURN);
    if (i >= 0) throw refusal('hex_turn', `the layer ${named(l)}'s cell ${cellOf(l, i)} is turned 120°, which an atlas row's flip bits can't hold`, { layer: l.name });
  }
}

export function importTilemap(params, file, images) {
  const map = readMap(file);
  const layout = layoutOf(map);
  const layers = layersOf(map, params);
  if (layout.shape === 'hex') hexTurned(layers);
  for (const l of layers) {
    l.span = [...l.xs.keys()].map((i) => layout.at(l.xs[i], l.ys[i]));
    if (layout.tilesOnly) Object.assign(l, tiled(l));
    l.at = layout.tilesOnly ? [...l.xs.keys()].map((i) => layout.at(l.xs[i], l.ys[i])) : l.span;
  }
  const { number, lookup } = numbering(map);
  const cellsOf = new Map(layers.map((l) => [l, Uint32Array.from(l.gids, (g) => ((g & (PLANT === 'drops_flip_bits' ? HEX_TURN : BITS)) | number(g)) >>> 0)]));
  const image = imagesOf(params, images);
  let atlas;
  try {
    atlas = atlasOf(map, layers.flatMap((l) => [...cellsOf.get(l)]), lookup, image);
  } catch (e) {
    for (const l of e.refusal?.tile === undefined ? [] : layers) {
      const i = cellsOf.get(l).findIndex((g) => (g & GID) === e.refusal.tile);
      if (i < 0) continue;
      e.message = `${e.message}; it is first at ${cellOf(l, i)} in the layer ${named(l)}`;
      break;
    }
    throw e;
  }
  const many = atlas.bands.find((b) => b.count > 0xffff);
  if (many) throw refusal('tiles_many', `the layers ${layers.map(named).join(', ')} draw ${many.count} atlas cells of ${many.cell.join(' × ')} px, past the 65,535 an atlas tile set's tile column holds`);
  const sets = new Map(layers.map((l) => [l, setsOf(layout, l, cellsOf.get(l), atlas)]));
  const sha = sha256(atlas.png);
  const tables = layers.map((l) => [l.name, tableOf(l, cellsOf.get(l))]);
  return {
    table: tables[0][1],
    tables: Buffer.from(JSON.stringify(Object.fromEntries(tables.map(([n, t]) => [n, t.toString('utf8')]))), 'utf8'),
    atlas: atlas.png,
    fragment: Buffer.from(JSON.stringify(fragmentOf(map, layout, layers, sets, sha)), 'utf8'),
    objects: objectsOf(map),
    report: reportOf(map, layout, layers, cellsOf, atlas),
  };
}

export const refusedText = (e) => (e.refusal ? `${e.refusal.code}: ${e.message}` : `map_unreadable: ${e.message}`);

function answer(line) {
  const { params, inputs } = JSON.parse(line);
  const bytes = (b64) => Buffer.from(String(b64 ?? ''), 'base64');
  try {
    const images = [inputs?.tileset, inputs?.image].flat().filter((b) => b !== undefined);
    const out = importTilemap(params ?? {}, bytes(inputs?.file), images.map(bytes));
    if (PLANT === 'waits_past_budget') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 6_000);
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: refusedText(e) })}\n`;
  }
}

if (import.meta.main) {
  let held = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    held += chunk;
    for (let i = held.indexOf('\n'); i >= 0; i = held.indexOf('\n')) {
      const line = held.slice(0, i);
      held = held.slice(i + 1);
      if (line.trim()) process.stdout.write(answer(line));
    }
  });
  process.stdin.on('end', () => {
    if (held.trim()) process.stdout.write(answer(held));
  });
}
