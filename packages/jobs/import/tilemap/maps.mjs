import { gunzipSync, inflateSync, zstdDecompressSync } from 'node:zlib';
import { child, children, parseXml } from './xml.mjs';

export const refusal = (code, why, detail = {}) => Object.assign(Error(why), { refusal: { code, ...detail } });

const PLANT = process.env.DEEP_2388_PLANT;
const int = (v, fallback = 0) => (v === undefined || v === '' ? fallback : Number.parseInt(v, 10));
const num = (v, fallback = 0) => (v === undefined || v === '' ? fallback : Number(v));

function unpack(bytes, compression, layer) {
  try {
    if (!compression) return bytes;
    if (compression === 'zlib') return inflateSync(bytes);
    if (compression === 'gzip') return gunzipSync(bytes);
    if (compression === 'zstd') return zstdDecompressSync(bytes);
  } catch (e) {
    throw refusal('layer_unreadable', `the layer ${JSON.stringify(layer)}'s ${compression} data doesn't unpack: ${e.message}`, { layer });
  }
  throw refusal('compression_unsupported', `the layer ${JSON.stringify(layer)} is compressed as ${JSON.stringify(compression)}, which isn't zlib, gzip or zstd`, { layer, compression });
}

function gidsOf(bytes, n, layer) {
  if (bytes.length !== n * 4) throw refusal('layer_unreadable', `the layer ${JSON.stringify(layer)} holds ${bytes.length} bytes of tiles, not ${n * 4} for its ${n} cells`, { layer });
  const out = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) out[i] = PLANT === 'base64_high_byte_first' ? bytes.readUInt32BE(i * 4) : bytes.readUInt32LE(i * 4);
  return out;
}

function listed(values, n, layer) {
  if (values.length !== n) throw refusal('layer_unreadable', `the layer ${JSON.stringify(layer)} lists ${values.length} tiles, not one for each of its ${n} cells`, { layer });
  const out = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) {
    const v = Number(values[i]);
    if (!Number.isInteger(v) || v < 0 || v > 0xffffffff) throw refusal('layer_unreadable', `the layer ${JSON.stringify(layer)}'s cell ${i} holds ${JSON.stringify(values[i])}, not a tile`, { layer });
    out[i] = v;
  }
  return out;
}

function tmxProperties(node, at, out) {
  const held = child(node, 'properties');
  if (!held) return;
  for (const p of children(held, 'property')) {
    out.push({ at, name: p.attrs.name ?? '', type: p.attrs.type ?? 'string', value: p.attrs.value ?? p.text });
  }
}

function tmxTileset(node, file, properties) {
  const firstgid = int(node.attrs.firstgid, 1);
  if (node.attrs.source !== undefined) {
    throw refusal('tileset_external', `the tileset at firstgid ${firstgid} is kept in ${JSON.stringify(node.attrs.source)}, outside the map; embed it in the map to import it`, { firstgid, source: node.attrs.source });
  }
  const name = node.attrs.name ?? '';
  const image = child(node, 'image');
  const tiles = children(node, 'tile').map((t) => {
    const own = child(t, 'image');
    const frames = child(t, 'animation');
    tmxProperties(t, `${file}/tileset/${name}/tile/${t.attrs.id}`, properties);
    return {
      id: int(t.attrs.id),
      image: own ? { source: own.attrs.source, width: int(own.attrs.width), height: int(own.attrs.height), key: own.attrs.trans } : undefined,
      frames: frames ? children(frames, 'frame').map((f) => ({ tile: int(f.attrs.tileid), ms: int(f.attrs.duration) })) : undefined,
    };
  });
  tmxProperties(node, `${file}/tileset/${name}`, properties);
  const offset = child(node, 'tileoffset');
  return {
    firstgid, name,
    tilewidth: int(node.attrs.tilewidth), tileheight: int(node.attrs.tileheight),
    spacing: int(node.attrs.spacing), margin: int(node.attrs.margin),
    tilecount: int(node.attrs.tilecount), columns: int(node.attrs.columns),
    offset: [num(offset?.attrs.x), num(offset?.attrs.y)], size: node.attrs.tilerendersize ?? 'tile',
    image: image ? { source: image.attrs.source, width: int(image.attrs.width), height: int(image.attrs.height), key: image.attrs.trans } : undefined,
    tiles,
  };
}

function tmxCells(node, { encoding, compression }, n, name) {
  if (encoding === 'csv') return listed(node.text.split(',').map((s) => s.trim()).filter((s) => s !== ''), n, name);
  if (encoding === 'base64') return gidsOf(unpack(Buffer.from(node.text.replace(/\s+/g, ''), 'base64'), compression, name), n, name);
  if (encoding === undefined) return listed(children(node, 'tile').map((t) => t.attrs.gid ?? '0'), n, name);
  throw refusal('layer_unreadable', `the layer ${JSON.stringify(name)} is encoded as ${JSON.stringify(encoding)}, which isn't csv or base64`, { layer: name });
}

function tmxLayer(node, width, height, file, properties) {
  const name = node.attrs.name ?? '';
  const data = child(node, 'data');
  tmxProperties(node, `${file}/layer/${name}`, properties);
  if (!data) throw refusal('layer_unreadable', `the layer ${JSON.stringify(name)} holds no data`, { layer: name });
  const chunks = children(data, 'chunk');
  if (chunks.length) {
    return chunked(name, chunks.map((c) => {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => int(c.attrs[k]));
      return { x, y, width: w, height: h, gids: tmxCells(c, data.attrs, w * h, name) };
    }));
  }
  const w = int(node.attrs.width, width);
  const h = int(node.attrs.height, height);
  return fixed(name, w, h, tmxCells(data, data.attrs, w * h, name));
}

function fixed(name, width, height, gids) {
  const n = width * height;
  const xs = new Int32Array(n);
  const ys = new Int32Array(n);
  for (let i = 0; i < n; i += 1) {
    xs[i] = i % width;
    ys[i] = Math.floor(i / width);
  }
  return { kind: 'tiles', name, width, height, xs, ys, gids };
}

function chunked(name, chunks) {
  const at = new Map();
  for (const c of chunks) {
    for (let i = 0; i < c.width * c.height; i += 1) {
      if (c.gids[i] === 0) continue;
      at.set(`${c.x + (i % c.width)},${c.y + Math.floor(i / c.width)}`, [c.x + (i % c.width), c.y + Math.floor(i / c.width), c.gids[i]]);
    }
  }
  const cells = [...at.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const low = PLANT === 'moves_corner_to_origin' && cells.length ? [Math.min(...cells.map((c) => c[0])), Math.min(...cells.map((c) => c[1]))] : [0, 0];
  const xs = Int32Array.from(cells, (c) => c[0] - low[0]);
  const ys = Int32Array.from(cells, (c) => c[1] - low[1]);
  const span = (v) => (v.length ? Math.max(...v) - Math.min(...v) + 1 : 0);
  return { kind: 'tiles', name, width: span(xs), height: span(ys), infinite: true, xs, ys, gids: Uint32Array.from(cells, (c) => c[2]) };
}

function tmxObjects(node, file, properties) {
  const name = node.attrs.name ?? '';
  tmxProperties(node, `${file}/objectgroup/${name}`, properties);
  const objects = children(node, 'object').map((o) => {
    tmxProperties(o, `${file}/objectgroup/${name}/object/${o.attrs.id}`, properties);
    return {
      id: int(o.attrs.id), name: o.attrs.name ?? '', type: o.attrs.type ?? o.attrs.class ?? '',
      x: num(o.attrs.x), y: num(o.attrs.y), width: num(o.attrs.width), height: num(o.attrs.height),
      rotation: num(o.attrs.rotation), gid: int(o.attrs.gid),
    };
  });
  return { kind: 'objects', name, objects };
}

function tmxGroup(node, map, file, properties) {
  for (const c of node.children) {
    if (c.name === 'layer') map.layers.push(tmxLayer(c, map.width, map.height, file, properties));
    else if (c.name === 'objectgroup') map.layers.push(tmxObjects(c, file, properties));
    else if (c.name === 'group') tmxGroup(c, map, file, properties);
  }
}

export function readTmx(text, file = 'map') {
  let root;
  try { root = parseXml(text); } catch (e) { throw refusal('map_unreadable', `the map isn't well-formed XML: ${e.message}`); }
  const node = child(root, 'map');
  if (!node) throw refusal('map_unreadable', 'the file holds no <map>');
  const properties = [];
  tmxProperties(node, file, properties);
  const map = {
    orientation: node.attrs.orientation ?? 'orthogonal',
    width: int(node.attrs.width), height: int(node.attrs.height),
    tilewidth: int(node.attrs.tilewidth), tileheight: int(node.attrs.tileheight),
    stagger: { axis: node.attrs.staggeraxis ?? 'y', index: node.attrs.staggerindex ?? 'odd', side: int(node.attrs.hexsidelength) },
    tilesets: children(node, 'tileset').map((t) => tmxTileset(t, file, properties)),
    layers: [],
    properties,
  };
  tmxGroup(node, map, file, properties);
  return map;
}

function tmjProperties(owner, at, out) {
  for (const p of owner?.properties ?? []) out.push({ at, name: String(p.name ?? ''), type: String(p.type ?? 'string'), value: p.value });
}

function tmjLayer(l, map, file, properties) {
  const name = String(l.name ?? '');
  tmjProperties(l, `${file}/layer/${name}`, properties);
  if (l.type === 'group') {
    for (const c of l.layers ?? []) tmjLayer(c, map, file, properties);
    return;
  }
  if (l.type === 'objectgroup') {
    const objects = (l.objects ?? []).map((o) => {
      tmjProperties(o, `${file}/objectgroup/${name}/object/${o.id}`, properties);
      return {
        id: o.id ?? 0, name: o.name ?? '', type: o.type ?? o.class ?? '',
        x: o.x ?? 0, y: o.y ?? 0, width: o.width ?? 0, height: o.height ?? 0, rotation: o.rotation ?? 0, gid: o.gid ?? 0,
      };
    });
    map.layers.push({ kind: 'objects', name, objects });
    return;
  }
  if (l.type !== 'tilelayer') return;
  const cells = (data, n) => (l.encoding === 'base64'
    ? gidsOf(unpack(Buffer.from(String(data ?? ''), 'base64'), l.compression || undefined, name), n, name)
    : listed(Array.isArray(data) ? data : [], n, name));
  if (Array.isArray(l.chunks)) {
    map.layers.push(chunked(name, l.chunks.map((c) => ({ x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0, gids: cells(c.data, (c.width ?? 0) * (c.height ?? 0)) }))));
    return;
  }
  const width = l.width ?? map.width;
  const height = l.height ?? map.height;
  map.layers.push(fixed(name, width, height, cells(l.data, width * height)));
}

export function readTmj(text, file = 'map') {
  let j;
  try { j = JSON.parse(text); } catch (e) { throw refusal('map_unreadable', `the map isn't JSON: ${e.message}`); }
  if (typeof j !== 'object' || j === null || j.type !== 'map') throw refusal('map_unreadable', 'the file is no Tiled map: its type isn\'t "map"');
  const properties = [];
  tmjProperties(j, file, properties);
  const map = {
    orientation: j.orientation ?? 'orthogonal', width: j.width ?? 0, height: j.height ?? 0,
    tilewidth: j.tilewidth ?? 0, tileheight: j.tileheight ?? 0,
    stagger: { axis: j.staggeraxis ?? 'y', index: j.staggerindex ?? 'odd', side: j.hexsidelength ?? 0 },
    tilesets: (j.tilesets ?? []).map((t) => {
      if (t.source !== undefined) throw refusal('tileset_external', `the tileset at firstgid ${t.firstgid} is kept in ${JSON.stringify(t.source)}, outside the map; embed it in the map to import it`, { firstgid: t.firstgid, source: t.source });
      const name = String(t.name ?? '');
      tmjProperties(t, `${file}/tileset/${name}`, properties);
      for (const tile of t.tiles ?? []) tmjProperties(tile, `${file}/tileset/${name}/tile/${tile.id}`, properties);
      const key = (c) => (typeof c === 'string' ? c.replace(/^#/, '') : undefined);
      return {
        firstgid: t.firstgid ?? 1, name, tilewidth: t.tilewidth ?? 0, tileheight: t.tileheight ?? 0,
        spacing: t.spacing ?? 0, margin: t.margin ?? 0, tilecount: t.tilecount ?? 0, columns: t.columns ?? 0,
        offset: [t.tileoffset?.x ?? 0, t.tileoffset?.y ?? 0], size: t.tilerendersize ?? 'tile',
        image: t.image !== undefined ? { source: t.image, width: t.imagewidth ?? 0, height: t.imageheight ?? 0, key: key(t.transparentcolor) } : undefined,
        tiles: (t.tiles ?? []).map((tile) => ({
          id: tile.id,
          image: tile.image !== undefined ? { source: tile.image, width: tile.imagewidth ?? 0, height: tile.imageheight ?? 0, key: key(tile.transparentcolor) } : undefined,
          frames: Array.isArray(tile.animation) ? tile.animation.map((f) => ({ tile: f.tileid ?? 0, ms: f.duration ?? 0 })) : undefined,
        })),
      };
    }),
    layers: [],
    properties,
  };
  for (const l of j.layers ?? []) tmjLayer(l, map, file, properties);
  return map;
}

const LDTK_FLIP = [0, 0x80000000, 0x40000000, 0xc0000000];

function ldtkFields(fields, at, out) {
  for (const f of fields ?? []) out.push({ at, name: String(f.__identifier ?? ''), type: String(f.__type ?? ''), value: f.__value });
}

export function readLdtk(text, file = 'map') {
  let j;
  try { j = JSON.parse(text); } catch (e) { throw refusal('map_unreadable', `the map isn't JSON: ${e.message}`); }
  if (typeof j !== 'object' || j === null || !Array.isArray(j.levels) || !j.defs) throw refusal('map_unreadable', 'the file is no LDtk project: it has no levels and defs');
  if (j.externalLevels) throw refusal('level_external', 'the project keeps its levels in their own files; turn off "save levels to separate files" to import it');
  const level = j.levels[0];
  if (!level) throw refusal('map_unreadable', 'the project holds no level');
  const properties = [];
  ldtkFields(level.fieldInstances, `${file}/level/${level.identifier}`, properties);
  const defs = new Map((j.defs.tilesets ?? []).map((t) => [t.uid, t]));
  const order = [];
  const firstgid = new Map();
  let next = 1;
  const tilesetOf = (uid) => {
    if (!firstgid.has(uid)) {
      const t = defs.get(uid);
      if (!t) throw refusal('map_unreadable', `a layer names the tileset ${uid}, which the project doesn't define`);
      const grid = t.tileGridSize;
      const columns = t.__cWid ?? Math.floor((t.pxWid - 2 * (t.padding ?? 0) + (t.spacing ?? 0)) / (grid + (t.spacing ?? 0)));
      const rows = t.__cHei ?? Math.floor((t.pxHei - 2 * (t.padding ?? 0) + (t.spacing ?? 0)) / (grid + (t.spacing ?? 0)));
      firstgid.set(uid, next);
      order.push({
        firstgid: next, name: String(t.identifier ?? ''), tilewidth: grid, tileheight: grid,
        spacing: t.spacing ?? 0, margin: t.padding ?? 0, tilecount: columns * rows, columns,
        offset: [0, 0], size: 'tile',
        image: t.relPath ? { source: t.relPath, width: t.pxWid, height: t.pxHei } : undefined, tiles: [],
      });
      next += columns * rows;
    }
    return firstgid.get(uid);
  };
  const layers = [];
  let tilewidth = 0;
  const instances = [...(level.layerInstances ?? [])].reverse();
  for (const l of instances) {
    const name = String(l.__identifier ?? '');
    const grid = l.__gridSize;
    if (l.__type === 'Entities') {
      layers.push({
        kind: 'objects', name,
        objects: (l.entityInstances ?? []).map((e, i) => {
          ldtkFields(e.fieldInstances, `${file}/level/${level.identifier}/layer/${name}/entity/${e.iid ?? i}`, properties);
          return { id: i + 1, name: String(e.__identifier ?? ''), type: String(e.__identifier ?? ''), x: e.px?.[0] ?? 0, y: e.px?.[1] ?? 0, width: e.width ?? 0, height: e.height ?? 0, rotation: 0, gid: 0 };
        }),
      });
      continue;
    }
    const tiles = l.__type === 'Tiles' ? l.gridTiles : l.autoLayerTiles;
    if (!tiles?.length && l.__type !== 'Tiles') continue;
    const width = l.__cWid;
    const height = l.__cHei;
    const gids = new Uint32Array(width * height);
    tilewidth ||= grid;
    if (tiles.length) {
      if (l.__tilesetDefUid == null) throw refusal('map_unreadable', `the layer ${JSON.stringify(name)} draws tiles from no tileset`, { layer: name });
      const first = tilesetOf(l.__tilesetDefUid);
      for (const t of tiles) {
        const cx = Math.floor((t.px[0] - (l.__pxTotalOffsetX ?? 0)) / grid);
        const cy = Math.floor((t.px[1] - (l.__pxTotalOffsetY ?? 0)) / grid);
        if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
        gids[cy * width + cx] = (first + t.t + LDTK_FLIP[t.f & 3]) >>> 0;
      }
    }
    layers.push(fixed(name, width, height, gids));
  }
  const tiled = layers.find((l) => l.kind === 'tiles');
  return {
    orientation: 'orthogonal', width: tiled?.width ?? 0, height: tiled?.height ?? 0,
    tilewidth, tileheight: tilewidth, stagger: { axis: 'y', index: 'odd', side: 0 }, tilesets: order, layers, properties,
  };
}

export function readMap(bytes, name = 'map') {
  const text = Buffer.from(bytes).toString('utf8').replace(/^\uFEFF/, '');
  const head = text.trimStart();
  if (/\.ldtk$/i.test(name)) return readLdtk(text, name);
  if (/\.tmj$/i.test(name) || /\.json$/i.test(name)) return readTmj(text, name);
  if (/\.tmx$/i.test(name)) return readTmx(text, name);
  if (head.startsWith('<')) return readTmx(text, name);
  let j;
  try { j = JSON.parse(text); } catch { throw refusal('map_unreadable', 'the file is neither a Tiled map (.tmx, .tmj) nor an LDtk project (.ldtk)'); }
  return j && typeof j === 'object' && Array.isArray(j.levels) ? readLdtk(text, name) : readTmj(text, name);
}
