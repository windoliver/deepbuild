import { oklab } from '../check/colour.mjs';
import { decodePng, pinnedRgba } from './png.mjs';

const KEYS = ['#ff00ff', '#00ff00', '#0000ff'];
const LONGEST = 1024;
const FOUND = 0.9;
const WIDE = 0.5;
const SCALES = [0, -1, 1, -2, 2, -3, 3];
const TIE = 1e-12;
export const CLEAR = -1;

export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (r, g, b) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;

export function frameOf(png, frame = 0) {
  const image = decodePng(png);
  const count = image.width % image.height === 0 ? image.width / image.height : 1;
  if (frame >= count) throw new Error(`edit.frame ${frame} isn't a frame of the source, which holds ${count}`);
  const width = count > 1 ? image.height : image.width;
  const data = new Uint8Array(width * image.height * 4);
  for (let y = 0; y < image.height; y++) data.set(image.data.subarray((y * image.width + frame * width) * 4, (y * image.width + (frame + 1) * width) * 4), y * width * 4);
  return { width, height: image.height, data };
}

export function keyOf({ data }) {
  const held = new Set();
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) held.add(hexOf(data[i], data[i + 1], data[i + 2]));
  const named = KEYS.find((k) => !held.has(k));
  if (named) return named;
  for (let c = 0; ; c++) if (!held.has(hexOf(c >> 16, (c >> 8) & 255, c & 255))) return hexOf(c >> 16, (c >> 8) & 255, c & 255);
}

export const canvasOf = (src, [left, top, right, bottom]) => ({ cols: left + src.width + right, rows: top + src.height + bottom, left, top });

export function requestOf(source, { frame = 0, room = [0, 0, 0, 0], plant } = {}) {
  const src = frameOf(source, frame);
  const { cols, rows, left, top } = canvasOf(src, room);
  const key = keyOf(src);
  const k = plant === 'edit-enlarges-by-7.5' ? 7.5 : Math.max(1, Math.floor(LONGEST / Math.max(cols, rows)));
  const [width, height] = [Math.round(cols * k), Math.round(rows * k)];
  const [r, g, b] = rgbOf(key);
  const rgba = new Uint8Array(width * height * 4);
  const words = new Uint32Array(rgba.buffer);
  const ground = new Uint32Array(Uint8Array.of(r, g, b, 255).buffer)[0];
  const cells = new Uint32Array(src.width * src.height);
  for (let p = 0; p < cells.length; p++) cells[p] = src.data[p * 4 + 3] >= 128 ? new Uint32Array(Uint8Array.of(src.data[p * 4], src.data[p * 4 + 1], src.data[p * 4 + 2], 255).buffer)[0] : ground;
  for (let y = 0; y < height; y++) {
    const sy = Math.floor(y / k) - top;
    for (let x = 0; x < width; x++) {
      const sx = Math.floor(x / k) - left;
      words[y * width + x] = sx >= 0 && sy >= 0 && sx < src.width && sy < src.height ? cells[sy * src.width + sx] : ground;
    }
  }
  return { bytes: pinnedRgba(width, height, rgba), k, key, cols, rows };
}

export function stepOf(palette, key) {
  const labs = [rgbOf(key), ...palette.map(rgbOf)].map(([r, g, b]) => oklab(r, g, b));
  const seen = new Map();
  return (r, g, b, a) => {
    if (a < 128) return CLEAR;
    const at = (r << 16) | (g << 8) | b;
    let pick = seen.get(at);
    if (pick === undefined) {
      const lab = oklab(r, g, b);
      let far = Infinity;
      for (let i = 0; i < labs.length; i++) {
        const d = (labs[i][0] - lab[0]) ** 2 + (labs[i][1] - lab[1]) ** 2 + (labs[i][2] - lab[2]) ** 2;
        if (d < far - TIE) { far = d; pick = i; }
      }
      pick = pick === 0 ? CLEAR : pick - 1;
      seen.set(at, pick);
    }
    return pick;
  };
}

export function indexed(image, step) {
  const out = new Int16Array(image.width * image.height);
  for (let p = 0, at = 0; p < out.length; p++, at += 4) out[p] = step(image.data[at], image.data[at + 1], image.data[at + 2], image.data[at + 3]);
  return out;
}

function centres(cells, side, scale) {
  const out = new Int32Array(cells);
  for (let c = 0; c < cells; c++) out[c] = Math.floor(((2 * c + 1) * side * (100 + scale)) / (200 * cells));
  return out;
}

export function readingOf(result, src, own, canvas) {
  const { cols, rows, left, top } = canvas;
  let best = { equal: -1 };
  for (const scale of SCALES) {
    const [xs, ys] = [centres(cols, result.width, scale), centres(rows, result.height, scale)];
    const [hx, hy] = [Math.floor((result.width * (100 + scale)) / (200 * cols)), Math.floor((result.height * (100 + scale)) / (200 * rows))];
    const places = [];
    for (let oy = -hy; oy <= hy; oy++) for (let ox = -hx; ox <= hx; ox++) places.push([ox, oy]);
    places.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]) || a[1] - b[1] || a[0] - b[0]);
    for (const [ox, oy] of places) {
      let equal = 0;
      for (let y = 0; y < src.height; y++) {
        const py = ys[top + y] + oy;
        for (let x = 0; x < src.width; x++) {
          const px = xs[left + x] + ox;
          const read = px < 0 || py < 0 || px >= result.width || py >= result.height ? CLEAR : result.index[py * result.width + px];
          if (read === own[y * src.width + x]) equal++;
        }
      }
      if (equal > best.equal) best = { equal, xs, ys, ox, oy, scale };
    }
  }
  const read = new Int16Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const [px, py] = [best.xs[cx] + best.ox, best.ys[cy] + best.oy];
      read[cy * cols + cx] = px < 0 || py < 0 || px >= result.width || py >= result.height ? CLEAR : result.index[py * result.width + px];
    }
  }
  return { found: best.equal / (src.width * src.height), read, scale: best.scale, place: [best.ox, best.oy] };
}

function takenOf(read, own, src, canvas, region, plant) {
  const { cols, rows, left, top } = canvas;
  const taken = new Uint8Array(cols * rows);
  const inSource = (cx, cy) => cx >= left && cy >= top && cx < left + src.width && cy < top + src.height;
  if (plant === 'edit-stores-whole-result') return taken.fill(1);
  if (plant === 'edit-takes-every-change') {
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      const got = read[cy * cols + cx];
      if (inSource(cx, cy) ? got !== own[(cy - top) * src.width + (cx - left)] : got !== CLEAR) taken[cy * cols + cx] = 1;
    }
    return taken;
  }
  if (region) {
    const [x, y, w, h] = region;
    for (let cy = y; cy < Math.min(rows, y + h); cy++) for (let cx = x; cx < Math.min(cols, x + w); cx++) taken[cy * cols + cx] = 1;
    return taken;
  }
  const differs = (cx, cy) => inSource(cx, cy) && read[cy * cols + cx] !== own[(cy - top) * src.width + (cx - left)];
  const queue = [];
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) if (!inSource(cx, cy) && read[cy * cols + cx] !== CLEAR) { taken[cy * cols + cx] = 1; queue.push(cy * cols + cx); }
  while (queue.length) {
    const at = queue.pop();
    const [cx, cy] = [at % cols, Math.floor(at / cols)];
    for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || taken[ny * cols + nx] || !differs(nx, ny)) continue;
      taken[ny * cols + nx] = 1;
      queue.push(ny * cols + nx);
    }
  }
  return taken;
}

function boxOf(taken, cols) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
  taken.forEach((t, at) => {
    if (!t) return;
    const [x, y] = [at % cols, Math.floor(at / cols)];
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  });
  return x1 < 0 ? [0, 0, 0, 0] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

export function editOf(source, result, { frame = 0, room = [0, 0, 0, 0], region, palette, cell = 1, plant } = {}) {
  const src = frameOf(source, frame);
  const canvas = canvasOf(src, room);
  const { cols, rows, left, top } = canvas;
  const key = keyOf(src);
  const step = stepOf(palette, key);
  const own = indexed(src, step);
  const made = decodePng(result);
  const { found, read } = readingOf({ width: made.width, height: made.height, index: indexed(made, step) }, src, own, canvas);
  if (found < FOUND && plant !== 'edit-takes-lost-result') {
    return { refused: `drawing.edit_lost: found ${found.toFixed(2)}: only ${found.toFixed(2)} of the source's ${src.width * src.height} cells came back equal at the best block size and place, under ${FOUND}, so the image model redrew the figure rather than edit it; nothing was stored`, found };
  }
  const taken = takenOf(read, own, src, canvas, region, plant);
  const [width, height] = [Math.ceil(cols / cell) * cell, Math.ceil(rows / cell) * cell];
  const rgba = new Uint8Array(width * height * 4);
  const shown = new Uint8Array(width * height * 4);
  const colors = palette.map(rgbOf);
  let opaque = 0;
  let same = 0;
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const at = (cy * width + cx) * 4;
      const [sx, sy] = [cx - left, cy - top];
      const inside = sx >= 0 && sy >= 0 && sx < src.width && sy < src.height;
      const from = (sy * src.width + sx) * 4;
      if (taken[cy * cols + cx]) {
        const c = read[cy * cols + cx];
        if (c !== CLEAR) rgba.set([...colors[c], 255], at);
        shown.set(rgba.subarray(at, at + 4), at);
      } else if (inside) rgba.set(src.data.subarray(from, from + 4), at);
      if (inside && src.data[from + 3] >= 128) {
        opaque++;
        if (rgba[at] === src.data[from] && rgba[at + 1] === src.data[from + 1] && rgba[at + 2] === src.data[from + 2] && rgba[at + 3] === src.data[from + 3]) same++;
      }
    }
  }
  const kept = opaque ? same / opaque : 1;
  if (1 - kept > WIDE && plant !== 'edit-takes-wide-region') {
    return { refused: `drawing.edit_wide: the region changes ${(1 - kept).toFixed(2)} of the source's ${opaque} opaque cells, more than ${WIDE}, so it is a new drawing rather than an edit; ask it and pick it as one`, found, kept };
  }
  return { bytes: pinnedRgba(width, height, rgba), found, kept, region: region ?? boxOf(taken, cols), picture: pinnedRgba(width, height, shown), key };
}
