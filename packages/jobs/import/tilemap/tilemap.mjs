import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { atlasOf, GID } from './atlas.mjs';
import { readMap, refusal } from './maps.mjs';

const PLANT = process.env.DEEP_515_PLANT;
const FLIPS = 0xe0000000;
const SHAPES = { orthogonal: 'square', isometric: 'isometric' };

const cellOf = (layer, i) => `(${i % layer.width}, ${Math.floor(i / layer.width)})`;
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

function tableOf(layer, gids) {
  const lines = ['cx,cy,cell'];
  for (let i = 0; i < gids.length; i += 1) lines.push(`${i % layer.width},${Math.floor(i / layer.width)},${gids[i] | 0}`);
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

function setOf(map, layer, gids, atlas, sha) {
  const shape = SHAPES[map.orientation];
  const grid = [map.tilewidth, map.tileheight];
  const rows = { cx: [], cy: [], tile: [], flip: [] };
  gids.forEach((g, i) => {
    if ((g & GID) === 0) return;
    rows.cx.push(i % layer.width);
    rows.cy.push(Math.floor(i / layer.width));
    rows.tile.push(atlas.index.get(g & GID));
    rows.flip.push((g & 0x80000000 ? 1 : 0) | (g & 0x40000000 ? 2 : 0) | (g & 0x20000000 ? 4 : 0));
  });
  const [tw, th] = atlas.cell;
  const iso = shape === 'isometric';
  const fits = tw === grid[0] && th === grid[1];
  const size = iso ? [((layer.width + layer.height) * grid[0]) / 2, ((layer.width + layer.height) * grid[1]) / 2 + th - grid[1]] : [layer.width * grid[0], layer.height * grid[1] + th - grid[1]];
  const pos = iso ? [(layer.height * grid[0]) / 2, th - grid[1] / 2, 0] : [grid[0] / 2, th - grid[1] / 2, 0];
  const params = {
    mark: 'image', n: rows.cx.length,
    atlas: { asset: sha, cell: atlas.cell, margin: atlas.margin, separation: atlas.separation, ...(fits ? {} : { draw: atlas.cell, anchor: [iso ? 0.5 : grid[0] / 2 / tw, (th - grid[1] / 2) / th] }) },
    grid: { shape, cell: grid },
    columns: { cx: column('i32', rows.cx), cy: column('i32', rows.cy), tile: column('u16', rows.tile), flip: column('u8', rows.flip) },
  };
  return { size, pos, params };
}

function fragmentOf(map, layers, gidsOf, atlas, sha) {
  const items = {};
  const size = [0, 0];
  layers.forEach((layer, k) => {
    const set = setOf(map, layer, gidsOf.get(layer), atlas, sha);
    let n = 0;
    while (items[itemId(layer.name, n)]) n += 1;
    const id = itemId(layer.name, n);
    items[id] = { id, kind: 'marks@1', layer: 'main', name: layer.name, order: `a${k}`, at: { pos: set.pos }, params: set.params };
    size[0] = Math.max(size[0], set.size[0]);
    size[1] = Math.max(size[1], set.size[1]);
  });
  const names = layers.map((l) => l.name).join(', ');
  return {
    format: 1, id: 'tilemap', profile: 'figure', title: `Tile map layers ${names}`,
    description: `The tile layers ${names} of a ${map.width} x ${map.height} ${map.orientation} tile map, each imported as an atlas tile set.`,
    size, budget: { class: 'figure' }, layers: { main: { writer: 'import', title: 'Tile map import', order: 'a0' } },
    assets: { [sha]: { sha256: sha, license: 'NOASSERTION' } },
    items,
  };
}

function reportOf(map, layers, gidsOf, used) {
  const issues = PLANT === 'drops_script_issue' ? [] : map.properties.map((p) => ({
    code: 'property_not_imported', at: p.at, name: p.name, type: p.type,
    what: `the property ${p.name} (${p.type}) at ${p.at} isn't imported: a map's property may hold a script, which the import never runs or keeps`,
  }));
  const layer = (l) => {
    const gids = gidsOf.get(l);
    const flipped = [...gids.keys()].filter((i) => gids[i] & FLIPS);
    return [l.name, {
      size: [l.width, l.height],
      flipped: { first: flipped.length ? `${l.name} ${cellOf(l, flipped[0])}` : null, cells: flipped.length },
      cells: gids.filter((g) => (g & GID) !== 0).length,
    }];
  };
  return Buffer.from(JSON.stringify({ issues, orientation: map.orientation, layers: Object.fromEntries(layers.map(layer)), tiles: used }), 'utf8');
}

export function importTilemap(params, file, images) {
  const map = readMap(file);
  if (!SHAPES[map.orientation]) throw refusal('orientation_unsupported', `the map is ${map.orientation}, and the import reads orthogonal and isometric maps`);
  const layers = layersOf(map, params);
  const gidsOf = new Map(layers.map((l) => [l, PLANT === 'drops_flip_bits' ? l.gids.map((g) => (g & ~FLIPS) >>> 0) : l.gids]));
  const image = imagesOf(params, images);
  let atlas;
  try {
    atlas = atlasOf(map, layers.flatMap((l) => [...gidsOf.get(l)]), image);
  } catch (e) {
    for (const l of e.refusal?.tile === undefined ? [] : layers) {
      const i = gidsOf.get(l).findIndex((g) => (g & GID) === e.refusal.tile);
      if (i < 0) continue;
      e.message = `${e.message}; it is first at ${cellOf(l, i)} in the layer ${named(l)}`;
      break;
    }
    throw e;
  }
  if (atlas.index.size > 0xffff) throw refusal('tiles_many', `the layers ${layers.map(named).join(', ')} draw ${atlas.index.size} tiles, past the 65,535 an atlas tile set's tile column holds`);
  const sha = sha256(atlas.png);
  const tables = layers.map((l) => [l.name, tableOf(l, gidsOf.get(l))]);
  return {
    table: tables[0][1],
    tables: Buffer.from(JSON.stringify(Object.fromEntries(tables.map(([n, t]) => [n, t.toString('utf8')]))), 'utf8'),
    atlas: atlas.png,
    fragment: Buffer.from(JSON.stringify(fragmentOf(map, layers, gidsOf, atlas, sha)), 'utf8'),
    objects: objectsOf(map),
    report: reportOf(map, layers, gidsOf, atlas.index.size),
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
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
