import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { oklab } from '../check/colour.mjs';
import { CLEAR, changes, holding } from './hold.mjs';
import { decodePng, pinnedRgba } from './png.mjs';

const PACK = JSON.parse(readFileSync(new URL('./pixel.json', import.meta.url), 'utf8'));
const SUPPORT = 0.8;
const ABOVE = 0.6;
const TIE = 1e-12;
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

const DEEP = 128;

function nearestOf(rgbs, hold = 0) {
  const labs = rgbs.map(([r, g, b]) => oklab(r, g, b));
  const between = (p, q) => Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2);
  const reach = labs.map((p, i) => (Math.min(...labs.map((q, j) => (i === j ? Infinity : between(p, q)))) - hold) / 2 - TIE);
  return (r, g, b) => {
    const lab = oklab(r, g, b);
    let best = 0;
    let far = Infinity;
    for (let i = 0; i < labs.length; i++) {
      const d = (labs[i][0] - lab[0]) ** 2 + (labs[i][1] - lab[1]) ** 2 + (labs[i][2] - lab[2]) ** 2;
      if (d < far - TIE) { far = d; best = i; }
    }
    return best + 1 + (Math.sqrt(far) < reach[best] ? DEEP : 0);
  };
}

function nearestIn(rgbs, hold) {
  const nearest = nearestOf(rgbs, hold);
  const seen = new Uint8Array(1 << 24);
  const codeOf = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    if (!seen[key]) seen[key] = nearest(r, g, b);
    return seen[key];
  };
  return { seen, nearest, codeOf, of: (r, g, b) => (codeOf(r, g, b) & ~DEEP) - 1 };
}

function colorsOf(from, { seen, nearest }) {
  const index = new Int8Array(from.width * from.height);
  const d = from.data;
  for (let p = 0, at = 0; p < index.length; p++, at += 4) {
    if (d[at + 3] < 128) { index[p] = CLEAR; continue; }
    const key = (d[at] << 16) | (d[at + 1] << 8) | d[at + 2];
    if (!seen[key]) seen[key] = nearest(d[at], d[at + 1], d[at + 2]);
    index[p] = (seen[key] & ~DEEP) - 1;
  }
  return index;
}

function nearLines(source, asked) {
  const near = new Uint8Array(source);
  for (let x = 1; x < source; x++) {
    const r = (x * asked) % source;
    near[x] = 4 * Math.min(r, source - r) <= source ? 1 : 0;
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

export function chanceOf(width, height, asked) {
  const count = (source, n) => nearLines(source, n).reduce((sum, v) => sum + v, 0);
  const places = (width - 1) * height + (height - 1) * width;
  return places ? (count(width, asked[0]) * height + count(height, asked[1]) * width) / places : 1;
}

function pickOf(votes, clear, n) {
  if (2 * clear > n) return CLEAR;
  let pick = 0;
  for (let i = 1; i < votes.length; i++) if (votes[i] > votes[pick]) pick = i;
  return pick;
}

const edgesOf = (source, asked) => Int32Array.from({ length: asked + 1 }, (_, i) => Math.floor((i * source) / asked));

function blockOf(index, width, [x0, x1, y0, y1], votes, plant) {
  votes.fill(0);
  let clear = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = index[y * width + x]; if (i === CLEAR) clear++; else votes[i]++; }
  let pick = plant === 'snap_block_top_left' ? index[y0 * width + x0] : pickOf(votes, clear, (x1 - x0) * (y1 - y0));
  if (plant === 'snap_ties_by_visit_order' && pick !== CLEAR) {
    const most = votes[pick];
    for (let y = y0, found = false; y < y1 && !found; y++) for (let x = x0; x < x1 && !found; x++) { const i = index[y * width + x]; if (i !== CLEAR && votes[i] === most) { pick = i; found = true; } }
  }
  let disagree = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (index[y * width + x] !== pick) disagree++;
  return [pick, disagree];
}

function blocksOf(index, from, [width, height], count, plant, only, base) {
  const [xs, ys] = [edgesOf(from.width, width), edgesOf(from.height, height)];
  const out = base ? Int8Array.from(base.out) : new Int8Array(width * height);
  const disagree = base ? Int32Array.from(base.disagree) : new Int32Array(width * height);
  const votes = new Int32Array(count);
  for (let by = 0; by < height; by++) {
    for (let bx = 0; bx < width; bx++) {
      const b = by * width + bx;
      if (only && !only[b]) continue;
      [out[b], disagree[b]] = blockOf(index, from.width, [xs[bx], xs[bx + 1], ys[by], ys[by + 1]], votes, plant);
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

function heldOf(index, from, was, { hold, deep }) {
  const held = Int8Array.from(index);
  const changed = [];
  const d = from.data;
  for (let p = 0, at = 0; p < index.length; p++, at += 4) {
    if (was[p] === index[p]) continue;
    if (was[p] !== CLEAR && index[p] !== CLEAR && deep(d[at], d[at + 1], d[at + 2])) continue;
    held[p] = hold(was[p], index[p], d[at], d[at + 1], d[at + 2], d[at + 3]);
    if (held[p] !== index[p]) changed.push(p);
  }
  return { held, changed };
}

function movedOf(changed, from, [width, height]) {
  const [xs, ys] = [edgesOf(from.width, width), edgesOf(from.height, height)];
  const moved = new Uint8Array(width * height);
  for (const p of changed) moved[blockAt(ys, Math.floor(p / from.width)) * width + blockAt(xs, p % from.width)] = 1;
  return moved;
}

function blockAt(edges, v) {
  let [lo, hi] = [0, edges.length - 2];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (edges[mid] <= v) lo = mid; else hi = mid - 1;
  }
  return lo;
}

function holdsOf(rgbs, near, hold, plant) {
  return hold > 0 && {
    hold: holding(rgbs, near.of, hold, plant),
    deep: plant === 'hold_while_second_nearest' ? () => false : (r, g, b) => (near.codeOf(r, g, b) & DEEP) !== 0,
  };
}

export function snapper([width, height], palette, { plant, palettes = [], hold = 0 } = {}) {
  const rgbs = rgbsOf(palette, palettes);
  const near = nearestIn(rgbs, hold);
  const holds = holdsOf(rgbs, near, hold, plant);
  const flips = { flips_alone: 0, flips_held: 0 };
  let was;
  let last;
  const snap = (bytes, frame = 'frame.0') => {
    const from = decodePng(bytes);
    if (from.width < width || from.height < height) return { refused: `pixel.no_grid: ${frame} is ${from.width} × ${from.height} px, smaller than the asked ${width} × ${height}, so it can't hold the asked grid` };
    const index = colorsOf(from, near);
    const same = from.width === width && from.height === height;
    const block = [from.width / width, from.height / height];
    const { places, near: lined, support } = same || plant === 'snap_without_support' ? { places: 0, near: 0, support: 1 } : supportOf(index, from.width, from.height, [width, height]);
    const chance = same ? 1 : chanceOf(from.width, from.height, [width, height]);
    const above = chance < 1 ? (support - chance) / (1 - chance) : 1;
    if (support < SUPPORT || above < ABOVE) {
      const under = support < SUPPORT ? `, under ${SUPPORT},` : '';
      const bound = support < SUPPORT ? '' : `, only ${above.toFixed(3)} of the way from chance to 1, under ${ABOVE},`;
      return { refused: `pixel.no_grid: ${frame} doesn't hold the asked ${width} × ${height} grid of ${block.join(' × ')} px blocks: its support is ${support.toFixed(3)}${under} against a chance of ${chance.toFixed(4)}${bound || ','} since ${lined} of the ${places} places where neighbouring pixels map to different colors lie within a quarter of a block of a grid line` };
    }
    const kept = holds && was?.width === from.width && was.height === from.height ? heldOf(index, from, was.index, holds) : { held: index, changed: [] };
    const alone = same ? { out: index, disagree: [0] } : blocksOf(index, from, [width, height], rgbs.length, plant);
    const stored = same ? { out: kept.held, disagree: [0] } : kept.changed.length ? blocksOf(kept.held, from, [width, height], rgbs.length, plant, movedOf(kept.changed, from, [width, height]), alone) : alone;
    if (last) { flips.flips_alone += changes(last.alone, alone.out); flips.flips_held += changes(last.held, stored.out); }
    last = { alone: alone.out, held: stored.out };
    was = { width: from.width, height: from.height, index: kept.held };
    const pixels = from.width * from.height;
    const disagree = stored.disagree.reduce((n, v) => n + v, 0);
    return { bytes: pinnedRgba(width, height, rgbaOf(stored.out, rgbs)), pixels, snap: { block, support, chance, disagree: disagree / pixels } };
  };
  return { snap, flips };
}

export function snapped(bytes, size, palette, { frame = 'frame.0', plant, palettes = [] } = {}) {
  return snapper(size, palette, { plant, palettes }).snap(bytes, frame);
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
  const nearest = nearestIn(rgbs).of;
  for (let cell = 0; cell < out.length; cell++) if (out[cell] !== CLEAR) out[cell] = nearest(...[0, 1, 2].map((c) => Math.round(sums[cell * 4 + c] / sums[cell * 4 + 3])));
  return out;
}

function tallyOf(index, from, width, [ownerX, ownerY], count, cells) {
  const votes = new Int32Array(cells * count);
  const [opaque, total] = [new Int32Array(cells), new Int32Array(cells)];
  for (let y = 0; y < from.height; y++) for (let x = 0; x < from.width; x++) {
    const cell = ownerY[y] * width + ownerX[x];
    const i = index[y * from.width + x];
    total[cell]++;
    if (i !== CLEAR) { opaque[cell]++; votes[cell * count + i]++; }
  }
  return { votes, opaque, total };
}

function retallied({ votes, opaque, total }, changed, index, held, from, width, [ownerX, ownerY], count) {
  const again = { votes: Int32Array.from(votes), opaque: Int32Array.from(opaque), total };
  for (const p of changed) {
    const cell = ownerY[Math.floor(p / from.width)] * width + ownerX[p % from.width];
    if (index[p] !== CLEAR) { again.opaque[cell]--; again.votes[cell * count + index[p]]--; }
    if (held[p] !== CLEAR) { again.opaque[cell]++; again.votes[cell * count + held[p]]++; }
  }
  return again;
}

function majorityOf({ votes, opaque, total }, count, coverage) {
  const out = new Int8Array(total.length).fill(CLEAR);
  for (let cell = 0; cell < out.length; cell++) {
    if (!opaque[cell] || opaque[cell] / total[cell] < coverage) continue;
    let pick = 0;
    for (let i = 1; i < count; i++) if (votes[cell * count + i] > votes[cell * count + pick]) pick = i;
    out[cell] = pick;
  }
  return out;
}

function disagreeOf(out, { votes, opaque, total }, count) {
  let n = 0;
  for (let cell = 0; cell < out.length; cell++) n += out[cell] === CLEAR ? opaque[cell] : total[cell] - votes[cell * count + out[cell]];
  return n;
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

function cellsOf(index, from, [width, height], tally, [ownerX, ownerY], { rgbs, lightness, coverage, ring, outline, plant }) {
  const out = majorityOf(tally, rgbs.length, coverage);
  if (plant === 'reduce_cell_mean' || plant === 'reduce_cell_center') plantedPicks(plant, index, from, rgbs, [ownerX, ownerY], width, out);
  const first = lonePass(out, width, height, lightness, plant);
  const second = lonePass(first.out, width, height, lightness, plant);
  const cells = ring ? outlined(second.out, width, height, outline, plant) : second.out;
  return { cells, disagree: disagreeOf(out, tally, rgbs.length), lone: [first.changed, second.changed] };
}

export function reducer([width, height], { palette, coverage = COVERAGE, outline }, { plant, palettes = [], hold = 0 } = {}) {
  const rgbs = rgbsOf(palette, palettes);
  const near = nearestIn(rgbs, hold);
  const holds = holdsOf(rgbs, near, plant === 'reduce_each_frame_alone' ? 0 : hold, plant);
  const ring = outline === undefined ? 0 : 1;
  const inner = [width - 2 * ring, height - 2 * ring];
  const asked = { rgbs, lightness: rgbs.map(([r, g, b]) => oklab(r, g, b)[0]), coverage, ring, outline, plant };
  const flips = { flips_alone: 0, flips_held: 0 };
  let was;
  let last;
  const reduce = (bytes, frame = 'frame.0') => {
    if (plant === 'reduce_slow') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
    const from = decodePng(bytes);
    if (plant !== 'reduce_without_floor' && (from.width < FLOOR * inner[0] || from.height < FLOOR * inner[1])) {
      const within = ring ? `, ${inner.join(' × ')} inside the outline,` : '';
      return { refused: `pixel.source_small: ${frame} is ${from.width} × ${from.height} px for the asked ${width} × ${height} cells${within} so a cell gets ${(from.width / inner[0]).toFixed(2)} × ${(from.height / inner[1]).toFixed(2)} source pixels, fewer than ${FLOOR} on an axis, too few voters for its majority` };
    }
    const index = colorsOf(from, near);
    const owners = [ownersOf(from.width, inner[0], ring), ownersOf(from.height, inner[1], ring)];
    const tally = tallyOf(index, from, width, owners, rgbs.length, width * height);
    const kept = holds && was?.width === from.width && was.height === from.height ? heldOf(index, from, was.index, holds) : { held: index, changed: [] };
    const alone = cellsOf(index, from, [width, height], tally, owners, asked);
    const stored = kept.changed.length ? cellsOf(kept.held, from, [width, height], retallied(tally, kept.changed, index, kept.held, from, width, owners, rgbs.length), owners, asked) : alone;
    if (last) { flips.flips_alone += changes(last.alone, alone.cells); flips.flips_held += changes(last.held, stored.cells); }
    last = { alone: alone.cells, held: stored.cells };
    was = { width: from.width, height: from.height, index: kept.held };
    const pixels = from.width * from.height;
    return { bytes: pinnedRgba(width, height, rgbaOf(stored.cells, rgbs)), pixels, reduce: { per_cell: [from.width / inner[0], from.height / inner[1]], disagree: stored.disagree / pixels, lone: stored.lone } };
  };
  return { reduce, flips };
}

export function reduced(bytes, size, pixel, { frame = 'frame.0', plant, palettes = [] } = {}) {
  return reducer(size, pixel, { plant, palettes }).reduce(bytes, frame);
}
