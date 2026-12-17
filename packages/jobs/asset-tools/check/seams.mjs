import { PACK, SEAMS_PLANT, layoutOf, sha256 } from '../pixel/common.mjs';
import { decodePng, encodeRgba } from '../pixel/png.mjs';

const SCALE = 4;
const REPEAT = 3;
const SIDES = {
  corners_and_sides: { above: [1, 128 | 2], right: [4, 2 | 8], below: [16, 8 | 32], left: [64, 32 | 128] },
  sides: { above: [1, 8 | 2], right: [2, 1 | 4], below: [4, 2 | 8], left: [8, 4 | 1] },
};

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function oklab(r, g, b) {
  const [lr, lg, lb] = [r, g, b].map((c) => linear(c / 255));
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function labOf(img) {
  const n = img.width * img.height;
  const lab = new Float64Array(n * 3);
  const opaque = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const d = img.data;
    opaque[i] = d[i * 4 + 3] === 0 ? 0 : 1;
    if (opaque[i]) lab.set(oklab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), i * 3);
  }
  return { width: img.width, height: img.height, lab, opaque };
}

function distance(t, i, j) {
  if (t.opaque[i] !== t.opaque[j]) return 1;
  if (!t.opaque[i]) return 0;
  return Math.hypot(t.lab[i * 3] - t.lab[j * 3], t.lab[i * 3 + 1] - t.lab[j * 3 + 1], t.lab[i * 3 + 2] - t.lab[j * 3 + 2]);
}

function stepsOf(t, axis) {
  const [lines, across] = axis === 'x' ? [t.width, t.height] : [t.height, t.width];
  const at = axis === 'x' ? (line, k) => k * t.width + line : (line, k) => line * t.width + k;
  const read = SEAMS_PLANT === 'seams_corner_pixels_only' ? [0, across - 1] : Array.from({ length: across }, (_, k) => k);
  const step = (p, q) => read.reduce((sum, k) => sum + distance(t, at(p, k), at(q, k)), 0);
  let inside = 0;
  for (let line = 0; line + 1 < lines; line++) inside = Math.max(inside, step(line, line + 1));
  return { wrap: step(lines - 1, 0), inside };
}

const fixed = (v) => v.toFixed(4);

function enlarged(img) {
  const side = [img.width * REPEAT * SCALE, img.height * REPEAT * SCALE];
  const out = new Uint8Array(side[0] * side[1] * 4);
  const source = (x, y) => {
    const i = ((((y % img.height) + img.height) % img.height) * img.width + (((x % img.width) + img.width) % img.width)) * 4;
    return img.data.subarray(i, i + 4);
  };
  for (let y = 0; y < side[1]; y++) {
    for (let x = 0; x < side[0]; x++) {
      const o = (y * side[0] + x) * 4;
      if (SEAMS_PLANT !== 'seams_evidence_linear') {
        out.set(source(Math.floor(x / SCALE), Math.floor(y / SCALE)), o);
        continue;
      }
      const [u, v] = [(x + 0.5) / SCALE - 0.5, (y + 0.5) / SCALE - 0.5];
      const [x0, y0] = [Math.floor(u), Math.floor(v)];
      const [fx, fy] = [u - x0, v - y0];
      for (let c = 0; c < 4; c++) {
        const top = source(x0, y0)[c] * (1 - fx) + source(x0 + 1, y0)[c] * fx;
        const bottom = source(x0, y0 + 1)[c] * (1 - fx) + source(x0 + 1, y0 + 1)[c] * fx;
        out[o + c] = Math.round(top * (1 - fy) + bottom * fy);
      }
    }
  }
  return encodeRgba(side[0], side[1], out);
}

function wrapOf(name, img, axes, held) {
  const t = labOf(img);
  let image = null;
  for (const axis of axes) {
    const { wrap, inside } = stepsOf(t, axis);
    const ratio = inside > 0 ? wrap / inside : wrap > 0 ? Infinity : 0;
    for (const [what, v] of [['wrap', wrap], ['inside', inside], ...(inside > 0 ? [['ratio', ratio]] : [])]) held.readings[`${name}.${axis}.${what}`] = v;
    const steps = `the wrap's step ${fixed(wrap)} against the largest step inside, ${fixed(inside)}`;
    const failing = SEAMS_PLANT === 'seams_fails_suspect' ? ratio > 1 : ratio > 2;
    if (!failing && (ratio <= 1 || SEAMS_PLANT === 'seams_no_notice')) continue;
    image ??= enlarged(img);
    const hash = sha256(image);
    held.evidence[hash] = image;
    if (failing) held.failures.push(`tiles.seam: tile ${name} on the ${axis} axis: ${steps}, a ratio of ${Number.isFinite(ratio) ? fixed(ratio) : 'no bound, every step inside being 0'}; evidence ${hash}`);
    else held.notices.push(`tiles.seam_suspect: tile ${name} on the ${axis} axis: ${steps}, a ratio of ${fixed(ratio)}, which no number settles; the tile drawn three by three is ${hash}`);
  }
}

const along = (side, w, h) => Array.from({ length: side === 'above' || side === 'below' ? w : h }, (_, i) =>
  side === 'above' ? [i, 0] : side === 'below' ? [i, h - 1] : side === 'left' ? [0, i] : [w - 1, i]);
const hexAt = (img, x, y) => `#${Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4), (v) => v.toString(16).padStart(2, '0')).join('')}`;

function edgeOf(pair, mask, tile, bases, sides) {
  for (const [side, [bit, ends]] of Object.entries(sides)) {
    const whole = mask & bit ? pair[1] : mask & ends ? null : pair[0];
    if (whole === null) continue;
    const base = bases[whole];
    for (const [x, y] of along(side, tile.width, tile.height)) {
      const [got, want] = [hexAt(tile, x, y), hexAt(base, x, y)];
      if (got !== want) return `tiles.edge: pair ${pair[0]} and ${pair[1]}, mask ${mask}, the ${side} edge, wholly ${whole}'s: pixel (${x}, ${y}) is ${got} where ${whole}'s base tile has ${want}`;
    }
  }
  return null;
}

export function seamsHold(tiles, { bases = [], wrap = 'both', pairs = [], rules } = {}) {
  const held = { failures: [], notices: [], readings: {}, evidence: {} };
  const images = {};
  const read = (name) => {
    if (!(name in images)) images[name] = !tiles[name] ? null : Buffer.isBuffer(tiles[name]) ? decodePng(tiles[name]) : tiles[name];
    return images[name];
  };
  const axes = SEAMS_PLANT === 'seams_x_axis_only' ? ['x'] : wrap === 'both' ? ['x', 'y'] : [wrap];
  for (const name of bases) {
    const img = read(name);
    if (!img) held.failures.push(`tiles.seam: base tile ${name} isn't among the tiles read`);
    else wrapOf(name, img, axes, held);
  }
  const sides = SIDES[rules];
  if (!sides) return held;
  for (const pair of pairs) {
    const own = Object.fromEntries(pair.map((c) => [c, read(c)]));
    if (pair.some((c) => !own[c])) continue;
    for (const mask of PACK.rules[rules]) {
      const tile = read(`${pair[0]}.${pair[1]}.${mask}`);
      const found = tile && edgeOf(pair, mask, tile, own, sides);
      if (found) held.failures.push(found);
    }
  }
  return held;
}

export function atlasTiles(atlas, index, { cell, padding = 1 }) {
  const img = decodePng(atlas);
  const [w, h] = cell;
  const { at } = layoutOf(cell, padding, img.width);
  return Object.fromEntries(Object.entries(index).map(([name, k]) => {
    const [x0, y0] = at(k);
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) data.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4);
    return [name, { width: w, height: h, data }];
  }));
}
