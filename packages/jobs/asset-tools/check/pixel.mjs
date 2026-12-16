import { PACK, PALETTE_PLANT, Refused, layoutOf, paletteOf, standingOf } from '../pixel/common.mjs';
import { decodePng, encodeRgba } from '../pixel/png.mjs';
import { decodePixels } from './pixels.mjs';

export { paletteOf };
export { atlasTiles, seamsHold } from './seams.mjs';

function imageOf(bytes, name = '') {
  try {
    const { width, height, data } = decodePng(bytes);
    return { width, height, data, scale: 1 };
  } catch {
    const { width, height, depth, data } = decodePixels(bytes, name);
    return { width, height, data, scale: depth === 16 ? 257 : 1 };
  }
}

const offset = (img, x, y) => (y * img.width + x) * 4;
const rgbaOf = (img, i) => Array.from(img.data.subarray(i, i + 4), (v) => v / img.scale);
const hexOf = (p) => `#${p.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const keyOf = (hex) => parseInt(hex.slice(1), 16);
function colorKey(img, i) {
  const [r, g, b] = [img.data[i], img.data[i + 1], img.data[i + 2]];
  if (img.scale === 1) return (r << 16) | (g << 8) | b;
  return r % 257 || g % 257 || b % 257 ? -1 : ((r / 257) << 16) | ((g / 257) << 8) | (b / 257);
}
function same(img, i, j) {
  const d = img.data;
  return d[i] === d[j] && d[i + 1] === d[j + 1] && d[i + 2] === d[j + 2] && d[i + 3] === d[j + 3];
}
const stripOf = (img) => (img.width % img.height === 0 ? { count: img.width / img.height, side: img.height } : { count: 1, side: img.width });

function paletteKeys(palette, palettes) {
  try { return new Set(paletteOf(palette, palettes).map(keyOf)); } catch (e) {
    if (e instanceof Refused) return e.message;
    throw e;
  }
}

function offPixels(img, keys, count, side, label) {
  const opaque = 255 * img.scale;
  let soft;
  let off;
  for (let f = 0; f < count && !(soft && off); f++) {
    for (let y = 0; y < img.height && !(soft && off); y++) {
      for (let x = 0; x < side; x++) {
        const i = offset(img, f * side + x, y);
        const a = img.data[i + 3];
        if (a !== 0 && a !== opaque) soft ??= `pixel.soft_alpha: ${label(f)}'s pixel (${x}, ${y}) has alpha ${Math.round(a / img.scale)}, not 0 or 255`;
        else if (a !== 0 && !keys.has(colorKey(img, i))) off ??= `pixel.off_palette: ${label(f)}'s pixel (${x}, ${y}) is ${hexOf(rgbaOf(img, i).slice(0, 3))}, no color of the palette`;
      }
    }
  }
  return [soft, off].filter(Boolean);
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

function runsOf({ img, x0, side }) {
  const { data: d, width, height } = img;
  const differs = (i, j) => !((d[i + 3] === 0 && d[j + 3] === 0) || (d[i] === d[j] && d[i + 1] === d[j + 1] && d[i + 2] === d[j + 2] && d[i + 3] === d[j + 3]));
  let k = gcd(side, height);
  let shortest;
  let changed = false;
  const settled = () => k === 1 && shortest?.length === 1;
  for (let y = 0; y < height && !settled(); y++) {
    for (let x = 1, start = 0, i = (y * width + x0 + 1) * 4; x < side; x++, i += 4) {
      if (!differs(i, i - 4)) continue;
      changed = true;
      if (k > 1) k = gcd(k, x);
      if (start > 0 && !(shortest?.length <= x - start)) shortest = { length: x - start, from: [start, y], to: [x - 1, y] };
      start = x;
    }
  }
  for (let x = 0; x < side && !settled(); x++) {
    for (let y = 1, start = 0, i = (width + x0 + x) * 4; y < height; y++, i += width * 4) {
      if (!differs(i, i - width * 4)) continue;
      changed = true;
      if (k > 1) k = gcd(k, y);
      if (start > 0 && !(shortest?.length <= y - start)) shortest = { length: y - start, from: [x, start], to: [x, y - 1] };
      start = y;
    }
  }
  return { changed, k, shortest };
}

function sizeHolds(name, frames, plant) {
  const read = [];
  for (const f of frames) {
    const runs = runsOf(f);
    if (runs.k === 1 && runs.shortest?.length === 1) return [];
    if (runs.changed) read.push({ ...f, ...runs });
  }
  if (!read.length) return [];
  const k = read.reduce((g, f) => gcd(g, f.k), 0);
  if (k >= 2) return [`pixel.upscaled: ${name} is made of whole ${k} × ${k} blocks of one color from the top left of every frame that holds more than one color, k = ${k}, so the same art stored at 1/${k} of its size draws the same picture`];
  if (plant === 'grid_whole_blocks_only' || read.some((f) => !f.shortest || f.shortest.length < 2)) return [];
  const { label, shortest: { length, from, to } } = read[0];
  return [`pixel.mixed_size: ${label}'s shortest run of equal pixels, from (${from.join(', ')}) to (${to.join(', ')}), has length ${length}; no frame that holds more than one color has a run under 2 px, not counting runs a frame's edge cuts, and the frames aren't whole blocks, so the art's own pixel is larger than a stored pixel and uneven`];
}

export function gridHolds(assets, palette, cell, palettes = []) {
  const keys = paletteKeys(palette, palettes);
  if (typeof keys === 'string') return [keys];
  const plant = process.env.DEEP_2373_PLANT;
  const sized = (name, frames) => (plant === 'grid_colors_alpha_size_only' ? [] : sizeHolds(name, frames, plant));
  const found = [];
  const flipbook = [];
  for (const { name, bytes, frame } of assets) {
    let img;
    try { img = imageOf(bytes, name); } catch (e) { found.push(`pixel.off_grid: ${name} isn't an image the check reads: ${e.message}`); continue; }
    const { count, side } = frame === undefined ? stripOf(img) : { count: 1, side: img.width };
    const label = (f) => `${name} frame ${frame ?? f + 1}`;
    const [cw, ch] = Array.isArray(cell) ? cell : [cell, cell];
    if (side % cw || img.height % ch) {
      const [x, y] = side % cw ? [side - (side % cw), 0] : [0, img.height - (img.height % ch)];
      found.push(`pixel.off_grid: ${label(0)} is ${side} × ${img.height} px, not a whole number of ${cw === ch ? cw : `${cw} × ${ch}`} px cells, so its pixel (${x}, ${y}) lies off the grid`);
    }
    if (PALETTE_PLANT !== 'grid_id_skips_palette' || !/^[0-9a-f]{64}$/.test(palette)) found.push(...offPixels(img, keys, count, side, label));
    const frames = Array.from({ length: count }, (_, f) => ({ img, x0: f * side, side, label: label(f) }));
    if (frame === undefined) found.push(...sized(name, frames));
    else flipbook.push({ name, frames });
  }
  if (flipbook.length) found.push(...sized(flipbook.map((a) => a.name).join(', '), flipbook.flatMap((a) => a.frames)));
  return found;
}

export function coverageHolds(index, rules, pairs) {
  const masks = Array.isArray(rules) ? rules : PACK.rules[rules];
  if (!masks) return [`tiles.missing_mask: the rule set ${JSON.stringify(rules)} is none of ${Object.keys(PACK.rules).join(', ')}`];
  const names = new Set(Array.isArray(index) ? index.map((row) => row.name) : Object.keys(index ?? {}));
  return pairs.flatMap(([a, b]) => {
    const missing = masks.filter((m) => !names.has(`${a}.${b}.${m}`));
    return missing.length ? [`tiles.missing_mask: the pair ${a}.${b} has no tile for mask ${missing[0]}${Array.isArray(rules) ? '' : ` of ${rules}`}, and misses ${missing.length} of its ${masks.length} masks`] : [];
  });
}

function boxOf(img, f, side) {
  let box = null;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < side; x++) {
      if (img.data[offset(img, f * side + x, y) + 3] === 0) continue;
      box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y];
    }
  }
  return box;
}

function changed(img, side, f, g) {
  let n = 0;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < side; x++) if (!same(img, offset(img, f * side + x, y), offset(img, g * side + x, y))) n++;
  return n;
}

function blinksOf(img, side, n, loop) {
  const per = new Int32Array(n);
  const d = img.data;
  let opaque = 0;
  for (let f = loop ? 0 : 1; f < (loop ? n : n - 1); f++) {
    const [b, a] = [((f + n - 1) % n) * side * 4, ((f + 1) % n) * side * 4];
    const m = f * side * 4;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0, row = y * img.width * 4; x < side * 4; x += 4) {
        const [i, j, k] = [row + b + x, row + m + x, row + a + x];
        if (d[i + 3] === 0 || d[j + 3] === 0 || d[k + 3] === 0) continue;
        opaque++;
        if (d[i] === d[k] && d[i + 1] === d[k + 1] && d[i + 2] === d[k + 2] && d[i + 3] === d[k + 3] && !same(img, i, j)) per[f]++;
      }
    }
  }
  const worst = per.reduce((w, c, f) => (c > per[w] ? f : w), 0);
  const blinking = per.reduce((t, c) => t + c, 0);
  return { worst, count: per[worst], share: opaque ? blinking / opaque : 0, blinking, opaque };
}

const medianOf = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

function weightOf(img, f, side, plant) {
  const columns = new Uint32Array(side);
  let [count, low, sum] = [0, -1, 0];
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < side; x++) {
      if (img.data[offset(img, f * side + x, y) + 3] === 0) continue;
      columns[x]++;
      count++;
      sum += x;
      low = y;
    }
  }
  if (!count) return null;
  let body = 0;
  for (let seen = columns[0]; seen * 2 < count; seen += columns[++body]);
  return { low, body: plant === 'body_reads_mean_column' ? sum / count : body, box: plant === 'ground_reads_box' ? boxOf(img, f, side) : undefined };
}

function mergeBaseDrift(img, n, side, drift) {
  const boxes = Array.from({ length: n }, (_, f) => boxOf(img, f, side));
  for (let k = 1; k < n; k++) {
    const [was, now] = [boxes[k - 1], boxes[k]];
    if (!was !== !now) return `sprite.drift: frame ${k + 1} ${now ? 'shows opaque pixels where' : 'has no opaque pixels, where'} frame ${k} ${now ? 'has none' : 'has some'}`;
    if (!now) continue;
    const moved = Math.max(...now.map((v, i) => Math.abs(v - was[i])));
    if (moved > drift) return `sprite.drift: frame ${k + 1}'s opaque pixels' bounding box (left, top, right, bottom) moves from (${was.join(', ')}) to (${now.join(', ')}), ${moved} px, past the drift of ${drift} px from the frame before it`;
  }
  return undefined;
}

function weightMoves(read, stands, drift, sway) {
  const standing = new Set(stands.filter((k) => read[k - 1]));
  const ground = standing.size ? Math.max(...[...standing].map((k) => read[k - 1].low)) : Infinity;
  let last;
  for (let k = 1; k <= read.length; k++) {
    const [was, now] = [read[k - 2], read[k - 1]];
    if (k > 1 && !was !== !now) return `sprite.drift: frame ${k} ${now ? 'shows opaque pixels where' : 'has no opaque pixels, where'} frame ${k - 1} ${now ? 'has none' : 'has some'}`;
    if (!now) continue;
    if (standing.has(k)) {
      const before = last && read[last - 1];
      if (before?.box && Math.max(...now.box.map((v, i) => Math.abs(v - before.box[i]))) > drift) return `sprite.drift: frame ${k}'s opaque pixels' bounding box moves from (${before.box.join(', ')}) to (${now.box.join(', ')}), past the drift of ${drift} px from the standing frame before it`;
      if (before && Math.abs(now.low - before.low) > drift) return `sprite.drift: frame ${k}'s ground row, its lowest opaque row, moves from row ${before.low} to row ${now.low}, past the drift of ${drift} px from the standing frame before it`;
      last = k;
    } else if (now.low > ground) return `sprite.sunk: frame ${k}'s lowest opaque row is row ${now.low}, below the clip's ground row ${ground}, where a frame the clip doesn't stand on lies at or above it`;
    if (was && Math.abs(now.body - was.body) > sway) return `sprite.sway: frame ${k}'s body, the median column of its opaque pixels, moves from column ${was.body} to column ${now.body}, ${Math.abs(now.body - was.body)} px, past the sway of ${sway} px from the frame before it`;
  }
  return undefined;
}

export function framesHold(sprite, palette, { drift = 1, sway = 2, ground = 'all', loop = false, palettes = [], blink_max = 0.002 } = {}) {
  const keys = paletteKeys(palette, palettes);
  if (typeof keys === 'string') return [keys];
  let img;
  try { img = imageOf(sprite); } catch (e) { return [`sprite.drift: the sprite isn't an image the check reads: ${e.message}`]; }
  if (img.width % img.height) return [`sprite.drift: the sprite is ${img.width} × ${img.height} px, not a strip of square frames sharing one cell`];
  const n = img.width / img.height;
  const side = img.height;
  const off = offPixels(img, keys, n, side, (f) => `frame ${f + 1}`);
  if (off.length) return off;
  let stands;
  try { stands = standingOf(ground, n); } catch (e) { return [`sprite.drift: ${e.message}`]; }
  const plant = process.env.DEEP_2426_PLANT;
  const moved = plant === 'frames_merge_base_box' ? mergeBaseDrift(img, n, side, drift) : weightMoves(Array.from({ length: n }, (_, f) => weightOf(img, f, side, plant)), stands, drift, sway);
  if (moved) return [moved];
  const found = [];
  if (n >= 3 && process.env.DEEP_2425_PLANT !== 'frames_box_baseline_only') {
    const { worst, count, share, blinking, opaque } = blinksOf(img, side, n, loop);
    if (share > blink_max) found.push(`sprite.blink: frame ${worst + 1} has ${count} pixels that blink, opaque in it and the frames on either side, a color in it that differs from theirs, which agree; over the flipbook ${blinking} of ${opaque} pixels opaque in three frames running blink, a share of ${share.toFixed(4)}, past blink_max ${blink_max}`);
  }
  if (!loop || n < 2) return found;
  const steps = Array.from({ length: n - 1 }, (_, f) => changed(img, side, f, f + 1));
  const m = medianOf(steps);
  if (n >= 3) {
    const wrap = changed(img, side, n - 1, 0);
    if (wrap < m / 2 || wrap > 2 * m) found.push(`sprite.drift: the wrap from frame ${n} back to frame 1 changes ${wrap} pixels, outside half to twice the median change between neighbours (${m}), so the loop snaps`);
  }
  if (n % 2 === 0) {
    const floor = Math.floor(m / 4);
    const half = n / 2;
    if (Array.from({ length: half }, (_, f) => changed(img, side, half + f, f)).every((d) => d <= floor)) {
      found.push(`sprite.drift: frames ${half + 1} to ${n} repeat frames 1 to ${half} within the noise floor of ${floor} pixels, so the loop is a half cycle shown twice`);
    }
  }
  return found;
}

const CAST_PLANT = process.env.DEEP_2428_PLANT || undefined;
const SLACK = 1e-9;
const SCALE = 4;
const SHADES = { ground: [138, 143, 152], line: [58, 63, 71], mark: [255, 212, 0] };

function standOf(img) {
  const { side } = stripOf(img);
  const solid = (x, y) => img.data[offset(img, x, y) + 3] >= 128 * img.scale;
  const lowest = (from, to) => {
    for (let y = img.height - 1; y >= 0; y--) for (let x = from; x <= to; x++) if (solid(x, y)) return y;
    return -1;
  };
  const ground = lowest(0, side - 1);
  if (ground < 0) return undefined;
  let [x0, x1] = [side, -1];
  for (let y = Math.max(0, ground - 2); y <= ground; y++) for (let x = 0; x < side; x++) if (solid(x, y)) [x0, x1] = [Math.min(x0, x), Math.max(x1, x)];
  const wide = Math.floor(side / 8);
  const [from, to] = CAST_PLANT === 'cast_reads_box' ? [0, side - 1] : [Math.max(0, x0 - wide), Math.min(side - 1, x1 + wide)];
  let top = ground;
  for (let y = 0; y < top; y++) for (let x = from; x <= to && top === ground; x++) if (solid(x, y)) top = y;
  return { height: ground - top + 1, feet: [x0, x1], anchor: [Math.ceil((x0 + x1) / 2), ground], columns: [from, to], side, img };
}

function castPicture(order, read) {
  const ground = Math.max(...order.map((n) => read[n].anchor[1]));
  const slots = order.map((n) => ({ n, dy: ground - read[n].anchor[1] }));
  const cols = slots.reduce((w, { n }) => w + read[n].side + 4, 2);
  const rows = Math.max(ground + 2, ...slots.map(({ n, dy }) => dy + read[n].img.height));
  const out = new Uint8Array(cols * SCALE * rows * SCALE * 4);
  const fill = (cx, cy, [r, g, b]) => {
    for (let y = cy * SCALE; y < (cy + 1) * SCALE; y++) for (let x = cx * SCALE; x < (cx + 1) * SCALE; x++) out.set([r, g, b, 255], (y * cols * SCALE + x) * 4);
  };
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) fill(cx, cy, cy === ground + 1 ? SHADES.line : SHADES.ground);
  let left = 2;
  for (const { n, dy } of slots) {
    const { img, side, height, columns } = read[n];
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < side; x++) {
        const i = offset(img, x, y);
        if (img.data[i + 3] >= 128 * img.scale) fill(left + 2 + x, dy + y, rgbaOf(img, i).slice(0, 3).map(Math.round));
      }
    }
    for (let y = ground - height + 1; y <= ground; y++) fill(left, y, SHADES.mark);
    for (let x = columns[0]; x <= columns[1]; x++) for (let px = (left + 2 + x) * SCALE; px < (left + 3 + x) * SCALE; px++) out.set([...SHADES.mark, 255], ((ground - height + 1) * SCALE * cols * SCALE + px) * 4);
    left += side + 4;
  }
  return encodeRgba(cols * SCALE, rows * SCALE, out);
}

export function castHolds(sprites, { reference, heights = {}, tolerance = 0.02 } = {}) {
  const failures = [];
  const read = {};
  for (const [name, bytes] of Object.entries(sprites)) {
    let img;
    try { img = imageOf(bytes, name); } catch (e) { failures.push(`sprite.cast_height: ${name} isn't an image the check reads: ${e.message}`); continue; }
    read[name] = standOf(img);
    if (!read[name]) failures.push(`sprite.cast_height: ${name} has no opaque pixel, so it has no height`);
  }
  const ruler = read[reference];
  if (!(reference in sprites)) failures.push(`sprite.cast_height: the reference ${reference} is no sprite of the cast`);
  for (const name of Object.keys(sprites)) {
    if (!ruler || name === reference || !read[name]) continue;
    const asked = heights[name];
    if (asked === undefined) {
      failures.push(`sprite.cast_height: ${name} has no height in the check input, so it can't be held to ${reference}'s; give it a ratio or a range in heights`);
      continue;
    }
    const [lo, hi] = Array.isArray(asked) ? asked : [asked - tolerance, asked + tolerance];
    const [h, of] = [read[name].height, ruler.height];
    if (h + 1 >= lo * of - SLACK && h - 1 <= hi * of + SLACK) continue;
    failures.push(`sprite.cast_height: ${name} is ${h} rows tall and the reference ${reference} ${of}, a ratio of ${(h / of).toFixed(2)}, outside ${Array.isArray(asked) ? `[${lo}, ${hi}]` : `${asked} within ${tolerance}`} by more than a row`);
  }
  const order = [reference, ...Object.keys(sprites).filter((n) => n !== reference)].filter((n) => read[n]);
  const cast = Object.fromEntries(order.map((n) => [n, { height: read[n].height, feet: read[n].feet, anchor: read[n].anchor }]));
  return { failures, cast, ...(order.length && { picture: castPicture(order, read) }) };
}

export function paddingHolds(atlas, index, { cell, padding = 1, size }) {
  let img;
  try { img = imageOf(atlas); } catch (e) { return [`atlas.pack.padding: the atlas isn't an image the check reads: ${e.message}`]; }
  if (img.width !== size || img.height !== size) return [`atlas.pack.padding: the atlas is ${img.width} × ${img.height} px, not ${size} × ${size}`];
  const [w, h] = cell;
  const { at } = layoutOf(cell, padding, size);
  for (const [name, k] of Object.entries(index).filter(([, v]) => typeof v === 'number').sort(([, a], [, b]) => a - b)) {
    const [x0, y0] = at(k);
    for (let y = -padding; y < h + padding; y++) {
      for (let x = -padding; x < w + padding; x++) {
        const [ax, ay] = [x0 + x, y0 + y];
        if ((x >= 0 && x < w && y >= 0 && y < h) || ax < 0 || ay < 0 || ax >= size || ay >= size) continue;
        const [ex, ey] = [x0 + Math.min(w - 1, Math.max(0, x)), y0 + Math.min(h - 1, Math.max(0, y))];
        if (!same(img, offset(img, ax, ay), offset(img, ex, ey))) return [`atlas.pack.padding: tile ${JSON.stringify(name)} (index ${k}) has the padding pixel (${ax}, ${ay}) at ${hexOf(rgbaOf(img, offset(img, ax, ay)))}, where its edge pixel (${ex}, ${ey}) is ${hexOf(rgbaOf(img, offset(img, ex, ey)))}: its ring doesn't repeat its edge`];
      }
    }
  }
  return [];
}

const MIDPOINTS = (w, h) => [[w, h / 2], [(3 * w) / 4, h / 8], [w / 4, h / 8], [0, h / 2], [w / 4, (7 * h) / 8], [(3 * w) / 4, (7 * h) / 8]];
const SQUARE_POINTS = {
  4: (w, h) => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]],
  8: (w, h) => [[w / 2, 0], [w, 0], [w, h / 2], [w, h], [w / 2, h], [0, h], [0, h / 2], [0, 0]],
};

function squareRead(row) {
  const n = row.labels.length;
  const sideOf = (i) => n === 4 || i % 2 === 0;
  const own = (i) => row.labels[(i + n) % n] === row.terrain;
  return { what: 'label', labels: row.labels, points: SQUARE_POINTS[n], read: (i) => sideOf(i) || (own(i - 1) && own(i + 1)) };
}

export function edgesHold(bases, tiles, rows) {
  const read = Object.fromEntries(Object.entries(bases).map(([c, b]) => [c, imageOf(b)]));
  for (const row of rows) {
    const square = Array.isArray(row.labels) && SQUARE_POINTS[row.labels.length];
    if (!Array.isArray(row.edges) && !square) continue;
    const { what, labels, points, read: reads } = square ? squareRead(row) : { what: 'edge', labels: row.edges, points: MIDPOINTS, read: () => true };
    if (!tiles[row.name]) return [`tiles.transitions.edges: tile ${row.name} is listed, and no file of it was written`];
    const img = imageOf(tiles[row.name]);
    const [w, h] = [img.width, img.height];
    for (let i = 0; i < labels.length; i++) {
      if (!reads(i)) continue;
      const [mx, my] = points(w, h)[i];
      const [x, y] = [Math.min(w - 1, Math.floor(mx + (w / 2 - mx) / 8)), Math.min(h - 1, Math.floor(my + (h / 2 - my) / 8))];
      const got = rgbaOf(img, offset(img, x, y));
      const far = (c) => rgbaOf(read[c], offset(read[c], x, y)).slice(0, 3).reduce((s, v, j) => s + (v - got[j]) ** 2, 0);
      const classes = got[3] === 0 ? [] : row.pair.filter((c) => read[c]);
      const near = Math.min(...classes.map(far));
      const fills = classes.filter((c) => far(c) === near);
      if (!fills.includes(labels[i])) return [`tiles.transitions.edges: tile ${row.name}'s ${what} ${i} is labelled ${labels[i]}, and ${fills.length ? fills.join(' or ') : 'no class'} fills its midpoint (${x}, ${y})`];
    }
  }
  return [];
}
