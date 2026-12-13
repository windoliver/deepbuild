import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { oklab } from '../check/colour.mjs';
import { decodePng, pinnedRgba } from './png.mjs';

const PACK = JSON.parse(readFileSync(new URL('./pixel.json', import.meta.url), 'utf8'));
const SUPPORT = 0.8;
const TIE = 1e-12;
const CLEAR = -1;
const ID = /^[0-9a-f]{64}$/;
const COVERAGE = 0.45;
const STEP = 0.22;
const FLOOR = 4;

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
  const flatOnly = ['coverage', 'outline'].find((f) => pixel[f] !== undefined);
  if (pixel.from !== 'flat' && flatOnly) return `pixel.${flatOnly} is read by the flat reduce, and this drawing's pixel.from is grid, which snaps to the asked grid alone`;
  const colors = paletteOf(pixel.palette, palettes).length;
  if (pixel.outline >= colors) return `pixel.outline ${pixel.outline} is no index of the palette's ${colors} colors, so the outline would be a color the palette lacks`;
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

const rgbsOf = (palette, palettes) => paletteOf(palette, palettes).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

function rgbaOf(cells, rgbs) {
  const rgba = new Uint8Array(cells.length * 4);
  for (let p = 0; p < cells.length; p++) if (cells[p] !== CLEAR) rgba.set([...rgbs[cells[p]], 255], p * 4);
  return rgba;
}

export function snapped(bytes, [width, height], palette, { frame = 'frame.0', plant, palettes = [] } = {}) {
  const from = decodePng(bytes);
  const rgbs = rgbsOf(palette, palettes);
  if (from.width < width || from.height < height) return { refused: `pixel.no_grid: ${frame} is ${from.width} × ${from.height} px, smaller than the asked ${width} × ${height}, so it can't hold the asked grid` };
  const index = colorsOf(from, rgbs);
  const same = from.width === width && from.height === height;
  const block = [from.width / width, from.height / height];
  const { places, near, support } = same || plant === 'snap_without_support' ? { places: 0, near: 0, support: 1 } : supportOf(index, from.width, from.height, [width, height]);
  if (support < SUPPORT) {
    return { refused: `pixel.no_grid: ${frame} doesn't hold the asked ${width} × ${height} grid of ${block.join(' × ')} px blocks: its support is ${support.toFixed(3)}, under ${SUPPORT}, since only ${near} of the ${places} places where neighbouring pixels map to different colors lie within a quarter of a block of a grid line` };
  }
  const { out, disagree } = same ? { out: index, disagree: 0 } : blocksOf(index, from, [width, height], rgbs.length, plant);
  const pixels = from.width * from.height;
  return { bytes: pinnedRgba(width, height, rgbaOf(out, rgbs)), pixels, snap: { block, support, disagree: disagree / pixels } };
}

function ownersOf(source, cells, ring) {
  const owner = new Int32Array(source);
  for (let x = 0; x < source; x++) owner[x] = ring + Math.floor(((2 * x + 1) * cells) / (2 * source));
  return owner;
}

function plantedPicks(plant, index, from, rgbs, owners, width, out) {
  const [ownerX, ownerY] = owners;
  if (plant === 'reduce_cell_center') {
    const middles = (owner) => {
      const ats = new Map();
      owner.forEach((cell, at) => ats.set(cell, [...(ats.get(cell) ?? []), at]));
      return [...ats].map(([cell, all]) => [cell, all[all.length >> 1]]);
    };
    for (const [cy, y] of middles(ownerY)) for (const [cx, x] of middles(ownerX)) out[cy * width + cx] = index[y * from.width + x];
    return out;
  }
  const sums = new Float64Array(out.length * 4);
  for (let y = 0; y < from.height; y++) for (let x = 0; x < from.width; x++) {
    const at = (y * from.width + x) * 4;
    if (from.data[at + 3] < 128) continue;
    const cell = (ownerY[y] * width + ownerX[x]) * 4;
    for (let c = 0; c < 3; c++) sums[cell + c] += from.data[at + c];
    sums[cell + 3]++;
  }
  const nearest = nearestOf(rgbs);
  for (let cell = 0; cell < out.length; cell++) if (out[cell] !== CLEAR) out[cell] = nearest(...[0, 1, 2].map((c) => Math.round(sums[cell * 4 + c] / sums[cell * 4 + 3])));
  return out;
}

function majorityOf(index, from, width, height, inner, ring, rgbs, coverage, plant) {
  const count = rgbs.length;
  const [ownerX, ownerY] = [ownersOf(from.width, inner[0], ring), ownersOf(from.height, inner[1], ring)];
  const votes = new Int32Array(width * height * count);
  const [opaque, total] = [new Int32Array(width * height), new Int32Array(width * height)];
  for (let y = 0; y < from.height; y++) for (let x = 0; x < from.width; x++) {
    const cell = ownerY[y] * width + ownerX[x];
    const i = index[y * from.width + x];
    total[cell]++;
    if (i !== CLEAR) { opaque[cell]++; votes[cell * count + i]++; }
  }
  const out = new Int8Array(width * height).fill(CLEAR);
  for (let cell = 0; cell < out.length; cell++) {
    if (!opaque[cell] || opaque[cell] / total[cell] < coverage) continue;
    let pick = 0;
    for (let i = 1; i < count; i++) if (votes[cell * count + i] > votes[cell * count + pick]) pick = i;
    out[cell] = pick;
  }
  if (plant === 'reduce_cell_mean' || plant === 'reduce_cell_center') plantedPicks(plant, index, from, rgbs, [ownerX, ownerY], width, out);
  let disagree = 0;
  for (let y = 0; y < from.height; y++) for (let x = 0; x < from.width; x++) if (index[y * from.width + x] !== out[ownerY[y] * width + ownerX[x]]) disagree++;
  return { out, disagree };
}

function besideOf(cells, width, height, x, y) {
  return [[x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]].filter(([a, b]) => a >= 0 && b >= 0 && a < width && b < height).map(([a, b]) => cells[b * width + a]);
}

function lonePass(cells, width, height, lightness, plant) {
  const out = Int8Array.from(cells);
  const votes = new Int32Array(lightness.length);
  let changed = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const own = cells[y * width + x];
    const beside = own === CLEAR ? [] : besideOf(cells, width, height, x, y).filter((c) => c !== CLEAR);
    if (!beside.length || beside.includes(own) || (plant !== 'lone_changes_every_one' && beside.every((c) => Math.abs(lightness[c] - lightness[own]) >= STEP))) continue;
    votes.fill(0);
    for (const c of beside) votes[c]++;
    let pick = beside[0];
    for (let i = 0; i < votes.length; i++) if (votes[i] > votes[pick] || (votes[i] === votes[pick] && i < pick)) pick = i;
    out[y * width + x] = pick;
    changed++;
  }
  return { out, changed };
}

function outlined(cells, width, height, index, plant) {
  const out = Int8Array.from(cells);
  const corners = (x, y) => [[x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < width && b < height).map(([a, b]) => cells[b * width + a]);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const touching = [...besideOf(cells, width, height, x, y), ...(plant === 'outline_across_corners' ? corners(x, y) : [])];
    if (cells[y * width + x] === CLEAR && touching.some((c) => c !== CLEAR)) out[y * width + x] = index;
  }
  return out;
}

export function reduced(bytes, [width, height], { palette, coverage = COVERAGE, outline }, { frame = 'frame.0', plant, palettes = [] } = {}) {
  if (plant === 'reduce_slow') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
  const from = decodePng(bytes);
  const rgbs = rgbsOf(palette, palettes);
  const ring = outline === undefined ? 0 : 1;
  const inner = [width - 2 * ring, height - 2 * ring];
  if (plant !== 'reduce_without_floor' && (from.width < FLOOR * inner[0] || from.height < FLOOR * inner[1])) {
    const within = ring ? `, ${inner.join(' × ')} inside the outline,` : '';
    return { refused: `pixel.source_small: ${frame} is ${from.width} × ${from.height} px for the asked ${width} × ${height} cells${within} so a cell gets ${(from.width / inner[0]).toFixed(2)} × ${(from.height / inner[1]).toFixed(2)} source pixels, fewer than ${FLOOR} on an axis, too few voters for its majority` };
  }
  const index = colorsOf(from, rgbs);
  const { out, disagree } = majorityOf(index, from, width, height, inner, ring, rgbs, coverage, plant);
  const lightness = rgbs.map(([r, g, b]) => oklab(r, g, b)[0]);
  const first = lonePass(out, width, height, lightness, plant);
  const second = lonePass(first.out, width, height, lightness, plant);
  const cells = ring ? outlined(second.out, width, height, outline, plant) : second.out;
  const pixels = from.width * from.height;
  return { bytes: pinnedRgba(width, height, rgbaOf(cells, rgbs)), pixels, reduce: { per_cell: [from.width / inner[0], from.height / inner[1]], disagree: disagree / pixels, lone: [first.changed, second.changed] } };
}
