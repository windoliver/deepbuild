import { decodePng, encodePng } from './png.mjs';
import { refusal } from './maps.mjs';

export const GID = 0x0fffffff;
const COLUMNS = 32;

export function tileOf(map, gid) {
  const id = gid & GID;
  let set;
  for (const t of map.tilesets) if (t.firstgid <= id && (!set || t.firstgid > set.firstgid)) set = t;
  return set && { set, local: id - set.firstgid };
}

export function atlasOf(map, gids, image) {
  const used = [...new Set(gids.map((g) => g & GID).filter((g) => g !== 0))].sort((a, b) => a - b);
  const cell = [0, 0];
  const sources = [];
  const decodedBy = new Map();
  for (const id of used) {
    const found = tileOf(map, id);
    if (!found) throw refusal('tile_unknown', `the tile ${id} belongs to no tileset of the map`, { tile: id });
    const { set, local } = found;
    const own = set.tiles.find((t) => t.id === local)?.image;
    const source = own?.source ?? set.image?.source;
    const label = `${set.name || `tileset ${set.firstgid}`} tile ${local} (gid ${id})`;
    if (source === undefined) throw refusal('tileset_image_missing', `the tile ${label} has no image: its tileset names none`, { tile: id, tileset: set.name, local });
    const bytes = image(source);
    if (!bytes) throw refusal('tileset_image_missing', `the tile ${label} draws from ${JSON.stringify(source)}, which isn't among the job's inputs, so nothing was written`, { tile: id, tileset: set.name, local, image: source });
    let decoded = decodedBy.get(source);
    try { decoded ??= decodePng(bytes); } catch (e) { throw refusal('tileset_image_unreadable', `the tile ${label} draws from ${JSON.stringify(source)}: ${e.message}`, { tile: id, image: source }); }
    decodedBy.set(source, decoded);
    const w = own ? decoded.width : set.tilewidth;
    const h = own ? decoded.height : set.tileheight;
    let x = 0;
    let y = 0;
    if (!own) {
      const columns = set.columns || Math.floor((decoded.width - 2 * set.margin + set.spacing) / (set.tilewidth + set.spacing));
      x = set.margin + (local % columns) * (set.tilewidth + set.spacing);
      y = set.margin + Math.floor(local / columns) * (set.tileheight + set.spacing);
      if (columns < 1 || x + w > decoded.width || y + h > decoded.height) throw refusal('tileset_image_short', `the tile ${label} lies outside ${JSON.stringify(source)}, ${decoded.width} × ${decoded.height} px`, { tile: id, image: source });
    }
    cell[0] = Math.max(cell[0], w);
    cell[1] = Math.max(cell[1], h);
    sources.push({ id, decoded, x, y, w, h });
  }
  const columns = Math.max(1, Math.min(COLUMNS, used.length));
  const rows = Math.max(1, Math.ceil(used.length / columns));
  const step = [cell[0] + 2, cell[1] + 2];
  const width = Math.max(1, columns * step[0]);
  const height = Math.max(1, rows * step[1]);
  const data = new Uint8Array(width * height * 4);
  const index = new Map();
  sources.forEach((s, n) => {
    index.set(s.id, n);
    const ox = 1 + (n % columns) * step[0];
    const oy = 1 + Math.floor(n / columns) * step[1];
    for (let py = -1; py <= cell[1]; py += 1) {
      for (let px = -1; px <= cell[0]; px += 1) {
        const sx = Math.min(Math.max(px, 0), s.w - 1);
        const sy = Math.min(Math.max(py, 0), s.h - 1);
        if (px >= s.w + 1 || py >= s.h + 1) continue;
        const from = ((s.y + sy) * s.decoded.width + (s.x + sx)) * 4;
        const to = ((oy + py) * width + (ox + px)) * 4;
        data.set(s.decoded.data.subarray(from, from + 4), to);
      }
    }
  });
  return { png: encodePng({ width, height, data }), cell, index, margin: [1, 1], separation: [2, 2] };
}
