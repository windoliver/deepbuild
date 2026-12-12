import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { oklab } from '../check/colour.mjs';
import { decodePng, pinnedRgba } from './png.mjs';

const PACK = JSON.parse(readFileSync(new URL('./pixel.json', import.meta.url), 'utf8'));
const SUPPORT = 0.8;
const TIE = 1e-12;
const CLEAR = -1;
const ID = /^[0-9a-f]{64}$/;

function heldColors(id, palettes) {
  const file = palettes.find((b) => createHash('sha256').update(b).digest('hex') === id);
  if (!file) return `palette.unreadable: no palette asset given has the ID ${id}`;
  let colors;
  try { ({ colors } = JSON.parse(file.toString('utf8'))); } catch { colors = undefined; }
  if (!Array.isArray(colors) || !colors.length || colors.length > 256 || !colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c))) return `palette.unreadable: the palette asset ${id} isn't {colors: [#rrggbb]} of 1 to 256 colors`;
  const twice = colors.findIndex((c, i) => colors.indexOf(c) !== i);
  if (twice >= 0) return `palette.unreadable: the palette asset ${id} lists ${colors[twice]} at index ${colors.indexOf(colors[twice])} and ${twice}, so one color has two indices`;
  return colors;
}

export function paletteOf(palette, palettes) {
  if (typeof palette === 'string' && ID.test(palette)) return heldColors(palette, palettes);
  return typeof palette === 'string' ? PACK.palettes[palette] : palette.map((c) => c.toLowerCase());
}

export function offGrid({ size, pixel }, palettes) {
  if (typeof pixel.palette === 'string' && ID.test(pixel.palette)) {
    const colors = heldColors(pixel.palette, palettes);
    if (typeof colors === 'string') return colors;
    if (colors.length > 32) return `palette.too_large_to_draw: the palette asset ${pixel.palette} holds ${colors.length} colors, and a job that draws takes at most 32`;
  } else if (typeof pixel.palette === 'string' && !PACK.palettes[pixel.palette]) return `pixel.palette ${JSON.stringify(pixel.palette)} is no pixel@1 palette; it has ${Object.keys(PACK.palettes).join(', ')}`;
  if (size[0] % pixel.cell || size[1] % pixel.cell) return `size [${size.join(', ')}] isn't a whole number of ${pixel.cell} px cells, so a drawing with pixel can't keep to its grid`;
  return undefined;
}

function nearestOf(rgbs) {
  const labs = rgbs.map(([r, g, b]) => oklab(r, g, b));
  return (r, g, b) => {
    const lab = oklab(r, g, b);
    let best = 0;
    let far = Infinity;
    for (let i = 0; i < labs.length; i++) {
      const d = (labs[i][0] - lab[0]) ** 2 + (labs[i][1] - lab[1]) ** 2 + (labs[i][2] - lab[2]) ** 2;
      if (d < far - TIE) { far = d; best = i; }
    }
    return best;
  };
}

function colorsOf(from, rgbs) {
  const nearest = nearestOf(rgbs);
  const seen = new Uint8Array(1 << 24);
  const index = new Int8Array(from.width * from.height);
  const d = from.data;
  for (let p = 0, at = 0; p < index.length; p++, at += 4) {
    if (d[at + 3] < 128) { index[p] = CLEAR; continue; }
    const key = (d[at] << 16) | (d[at + 1] << 8) | d[at + 2];
    if (!seen[key]) seen[key] = nearest(d[at], d[at + 1], d[at + 2]) + 1;
    index[p] = seen[key] - 1;
  }
  return index;
}

function nearLines(source, asked) {
  const near = new Uint8Array(source);
  for (let x = 1; x < source; x++) {
    const r = (x * asked) % source;
    near[x] = 4 * Math.min(r, source - r) < source ? 1 : 0;
  }
  return near;
}

function supportOf(index, width, height, asked) {
  const [nearX, nearY] = [nearLines(width, asked[0]), nearLines(height, asked[1])];
  let places = 0;
  let near = 0;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 1; x < width; x++) if (index[row + x] !== index[row + x - 1]) { places++; near += nearX[x]; }
    if (y) for (let x = 0; x < width; x++) if (index[row + x] !== index[row - width + x]) { places++; near += nearY[y]; }
  }
  return { places, near, support: places ? near / places : 1 };
}

function pickOf(votes, clear, n) {
  if (2 * clear > n) return CLEAR;
  let pick = 0;
  for (let i = 1; i < votes.length; i++) if (votes[i] > votes[pick]) pick = i;
  return pick;
}

function blocksOf(index, from, [width, height], count, plant) {
  const out = new Int8Array(width * height);
  const votes = new Int32Array(count);
  let disagree = 0;
  for (let by = 0; by < height; by++) {
    const [y0, y1] = [Math.floor((by * from.height) / height), Math.floor(((by + 1) * from.height) / height)];
    for (let bx = 0; bx < width; bx++) {
      const [x0, x1] = [Math.floor((bx * from.width) / width), Math.floor(((bx + 1) * from.width) / width)];
      votes.fill(0);
      let clear = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = index[y * from.width + x]; if (i === CLEAR) clear++; else votes[i]++; }
      let pick = plant === 'snap_block_top_left' ? index[y0 * from.width + x0] : pickOf(votes, clear, (x1 - x0) * (y1 - y0));
      if (plant === 'snap_ties_by_visit_order' && pick !== CLEAR) {
        const most = votes[pick];
        for (let y = y0, found = false; y < y1 && !found; y++) for (let x = x0; x < x1 && !found; x++) { const i = index[y * from.width + x]; if (i !== CLEAR && votes[i] === most) { pick = i; found = true; } }
      }
      out[by * width + bx] = pick;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (index[y * from.width + x] !== pick) disagree++;
    }
  }
  return { out, disagree };
}

export function snapped(bytes, [width, height], palette, { frame = 'frame.0', plant, palettes = [] } = {}) {
  const from = decodePng(bytes);
  const rgbs = paletteOf(palette, palettes).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  if (from.width < width || from.height < height) return { refused: `pixel.no_grid: ${frame} is ${from.width} × ${from.height} px, smaller than the asked ${width} × ${height}, so it can't hold the asked grid` };
  const index = colorsOf(from, rgbs);
  const same = from.width === width && from.height === height;
  const block = [from.width / width, from.height / height];
  const { places, near, support } = same || plant === 'snap_without_support' ? { places: 0, near: 0, support: 1 } : supportOf(index, from.width, from.height, [width, height]);
  if (support < SUPPORT) {
    return { refused: `pixel.no_grid: ${frame} doesn't hold the asked ${width} × ${height} grid of ${block.join(' × ')} px blocks: its support is ${support.toFixed(3)}, under ${SUPPORT}, since only ${near} of the ${places} places where neighbouring pixels map to different colors lie within a quarter of a block of a grid line` };
  }
  const { out, disagree } = same ? { out: index, disagree: 0 } : blocksOf(index, from, [width, height], rgbs.length, plant);
  const rgba = new Uint8Array(width * height * 4);
  for (let p = 0; p < out.length; p++) if (out[p] !== CLEAR) rgba.set([...rgbs[out[p]], 255], p * 4);
  const pixels = from.width * from.height;
  return { bytes: pinnedRgba(width, height, rgba), pixels, snap: { block, support, disagree: disagree / pixels } };
}
