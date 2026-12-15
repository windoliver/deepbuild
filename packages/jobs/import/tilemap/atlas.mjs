import { decodePng, encodePng } from './png.mjs';
import { refusal } from './maps.mjs';

export const GID = 0x0fffffff;
const PLANT = process.env.DEEP_2388_PLANT;
const COLUMNS = 32;
const MOST_FRAMES = 255;

export function tileOf(map, gid) {
  const id = gid & GID;
  let set;
  for (const t of map.tilesets) if (t.firstgid <= id && (!set || t.firstgid > set.firstgid)) set = t;
  return set && { set, local: id - set.firstgid };
}

const tilesIn = (t) => Math.max(t.tilecount, ...t.tiles.map((x) => x.id + 1), 0);
const textOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byContent = (a, b) => textOrder(a.name, b.name) || textOrder(a.image?.source ?? '', b.image?.source ?? '')
  || a.tilewidth - b.tilewidth || a.tileheight - b.tileheight || tilesIn(a) - tilesIn(b);

export function numbering(map) {
  const sets = PLANT === 'keeps_file_numbers' ? [] : [...map.tilesets].sort(byContent);
  const first = new Map();
  let next = 1;
  for (const t of sets) {
    first.set(t, next);
    next += tilesIn(t);
  }
  const back = new Map();
  const number = (gid) => {
    const found = tileOf(map, gid);
    if (!found || (gid & GID) === 0) return gid & GID;
    const id = (first.get(found.set) ?? found.set.firstgid) + found.local;
    back.set(id, { ...found, gid: gid & GID });
    return id;
  };
  return { number, lookup: (id) => back.get(id) };
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const rational = (p, q) => {
  const d = gcd(p, q);
  return q / d === 1 ? `${p / d}` : `${p / d}/${q / d}`;
};

function keyed(decoded, key) {
  const rgb = /^[0-9a-fA-F]{6}$/.test(key ?? '') ? [0, 2, 4].map((i) => Number.parseInt(key.slice(i, i + 2), 16)) : undefined;
  if (!rgb) return { decoded, keyed: 0 };
  const data = Uint8Array.from(decoded.data);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === rgb[0] && data[i + 1] === rgb[1] && data[i + 2] === rgb[2]) {
      data[i + 3] = 0;
      n += 1;
    }
  }
  return { decoded: { ...decoded, data }, keyed: n };
}

function pictures(image) {
  const decodedBy = new Map();
  const converted = new Map();
  return {
    converted,
    of(set, local, id, label) {
      const tile = set.tiles.find((t) => t.id === local);
      const own = tile?.image;
      const from = own ?? set.image;
      const source = from?.source;
      if (source === undefined) throw refusal('tileset_image_missing', `the tile ${label} has no image: its tileset names none`, { tile: id, tileset: set.name, local });
      const bytes = image(source);
      if (!bytes) throw refusal('tileset_image_missing', `the tile ${label} draws from ${JSON.stringify(source)}, which isn't among the job's inputs, so nothing was written`, { tile: id, tileset: set.name, local, image: source });
      const at = `${source}\n${from.key ?? ''}`;
      let held = decodedBy.get(at);
      if (!held) {
        let decoded;
        try { decoded = decodePng(bytes); } catch (e) { throw refusal('tileset_image_unreadable', `the tile ${label} draws from ${JSON.stringify(source)}: ${e.message}`, { tile: id, image: source }); }
        held = keyed(decoded, from.key);
        decodedBy.set(at, held);
        if (from.key !== undefined) converted.set(`${set.name}\n${from.key}`, { tileset: set.name, image: source, color_key: from.key, texels: held.keyed, what: `the color key ${from.key} of the tile set ${set.name}'s image ${source} is alpha 0` });
      }
      const { decoded } = held;
      if (own) return { decoded, x: 0, y: 0, w: decoded.width, h: decoded.height };
      const columns = set.columns || Math.floor((decoded.width - 2 * set.margin + set.spacing) / (set.tilewidth + set.spacing));
      const x = set.margin + (local % columns) * (set.tilewidth + set.spacing);
      const y = set.margin + Math.floor(local / columns) * (set.tileheight + set.spacing);
      if (columns < 1 || x + set.tilewidth > decoded.width || y + set.tileheight > decoded.height) throw refusal('tileset_image_short', `the tile ${label} lies outside ${JSON.stringify(source)}, ${decoded.width} × ${decoded.height} px`, { tile: id, image: source });
      return { decoded, x, y, w: set.tilewidth, h: set.tileheight };
    },
  };
}

function framesOf(found, id, label, picture) {
  const { set, local } = found;
  const frames = set.tiles.find((t) => t.id === local)?.frames;
  if (!frames?.length) return { cells: [picture(set, local, id, label)], frames: 1 };
  const bad = frames.find((f) => !Number.isInteger(f.ms) || f.ms < 1 || !Number.isInteger(f.tile) || f.tile < 0);
  if (bad) throw refusal('animation_unreadable', `the tile ${label} is animated with a frame of tile ${bad.tile} for ${bad.ms} ms, where each frame is a tile of its set shown a whole number of ms above 0`, { tile: id });
  const total = frames.reduce((n, f) => n + f.ms, 0);
  const step = PLANT === 'mean_frame_time' ? total / frames.length : frames.reduce((g, f) => gcd(g, f.ms), 0);
  const counts = frames.map((f) => (PLANT === 'mean_frame_time' ? 1 : f.ms / step));
  const n = counts.reduce((a, b) => a + b, 0);
  if (n > MOST_FRAMES) throw refusal('animation_long', `the tile ${label} is animated by frames of ${frames.map((f) => f.ms).join(', ')} ms, which at one rate of ${rational(1000, step)} a second need ${n.toLocaleString('en-US')} atlas cells (${n}), past the ${MOST_FRAMES} a row's frames hold`, { tile: id, cells: n });
  const cells = frames.flatMap((f, i) => Array(counts[i]).fill(picture(set, f.tile, id, `${label}'s frame tile ${f.tile}`)));
  const [w, h] = [cells[0].w, cells[0].h];
  const other = cells.find((c) => c.w !== w || c.h !== h);
  if (other) throw refusal('animation_sizes', `the tile ${label} is animated by frames of ${w} × ${h} and ${other.w} × ${other.h} px, where one row draws one size`, { tile: id });
  return { cells, frames: n, rate: PLANT === 'mean_frame_time' ? rational(1000 * frames.length, total) : rational(1000, step) };
}

export function atlasOf(map, ids, lookup, image) {
  const used = [...new Set(ids.map((g) => g & GID).filter((g) => g !== 0))];
  const picture = pictures(image);
  const entries = used.map((id) => {
    const found = lookup(id);
    if (!found) throw refusal('tile_unknown', `the tile ${id} belongs to no tileset of the map`, { tile: id });
    const label = `${found.set.name || `tileset ${found.set.firstgid}`} tile ${found.local} (gid ${found.gid})`;
    return { id, set: found.set, label, ...framesOf(found, id, label, picture.of.bind(picture)) };
  }).sort((a, b) => a.id - b.id);
  const sizes = [...new Set(entries.map((e) => `${e.cells[0].h} ${e.cells[0].w}`))]
    .map((s) => s.split(' ').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([h, w]) => [w, h]);
  const bands = sizes.map(([w, h]) => ({ cell: [w, h], entries: entries.filter((e) => e.cells[0].w === w && e.cells[0].h === h) }));
  for (const b of bands) b.count = b.entries.reduce((n, e) => n + e.cells.length, 0);
  const width = Math.max(1, ...bands.map((b) => Math.min(COLUMNS, b.count) * (b.cell[0] + 2)));
  let top = 0;
  for (const b of bands) {
    b.columns = Math.floor((width + 1) / (b.cell[0] + 2));
    b.margin = [1, top + 1];
    top += Math.ceil(b.count / b.columns) * (b.cell[1] + 2);
  }
  const height = Math.max(1, top);
  const data = new Uint8Array(width * height * 4);
  const index = new Map();
  bands.forEach((b, band) => {
    let k = 0;
    for (const e of b.entries) {
      index.set(e.id, { band, tile: k, frames: e.frames, rate: e.rate, set: e.set, label: e.label });
      for (const s of e.cells) {
        const ox = b.margin[0] + (k % b.columns) * (b.cell[0] + 2);
        const oy = b.margin[1] + Math.floor(k / b.columns) * (b.cell[1] + 2);
        for (let py = -1; py <= b.cell[1]; py += 1) {
          for (let px = -1; px <= b.cell[0]; px += 1) {
            const sx = Math.min(Math.max(px, 0), s.w - 1);
            const sy = Math.min(Math.max(py, 0), s.h - 1);
            const from = ((s.y + sy) * s.decoded.width + (s.x + sx)) * 4;
            const to = ((oy + py) * width + (ox + px)) * 4;
            data.set(s.decoded.data.subarray(from, from + 4), to);
          }
        }
        k += 1;
      }
    }
  });
  return {
    png: encodePng({ width, height, data }),
    bands: bands.map((b) => ({ cell: b.cell, margin: b.margin, separation: [2, 2], count: b.count })),
    index,
    converted: [...picture.converted.values()],
  };
}
