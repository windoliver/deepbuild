import { decodePng, pinnedRgba } from './png.mjs';
import { CLEAR, canvasOf, frameOf, indexed, keyOf, readingOf, requestOf, rgbOf, stepOf } from './sprite-edit.mjs';

const FOUND = 0.9;
const PART = 4;

const roomOf = (src, size) => [0, Math.max(0, size[1] - src.height), size[0], 0];
const mod = (a, m) => ((a % m) + m) % m;

export const besideRequestOf = (reference, size) => requestOf(reference, { room: roomOf(frameOf(reference), size) });

function linesOf({ width, index }, box, block, place, plant) {
  if (plant === 'beside-reads-on-ruler-lines') return [0, 0];
  const [x0, y0, x1, y1] = box;
  const bins = block.map((b) => new Uint32Array(Math.ceil(b)));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const at = index[y * width + x];
      if (x > x0 && at !== index[y * width + x - 1]) bins[0][Math.floor(mod(x - place[0], block[0]))]++;
      if (y > y0 && at !== index[(y - 1) * width + x]) bins[1][Math.floor(mod(y - place[1], block[1]))]++;
    }
  }
  return bins.map((b) => b.reduce((best, n, i) => (n > b[best] ? i : best), 0));
}

function cellsOf(made, size, canvas, block, place, lines, count) {
  const [w, h] = size;
  const [left, top] = [canvas.cols - w, canvas.rows - h];
  const shift = lines.map((o, a) => Math.floor(o / block[a] + 0.5));
  const cells = new Int16Array(w * h).fill(CLEAR);
  const tally = new Uint32Array(count);
  for (let r = 0; r < h; r++) {
    const from = place[1] + lines[1] + (top + r - shift[1]) * block[1];
    const [ya, yb] = [Math.max(0, Math.ceil(from)), Math.min(made.height, Math.ceil(from + block[1]))];
    for (let c = 0; c < w; c++) {
      const at = place[0] + lines[0] + (left + c - shift[0]) * block[0];
      const [xa, xb] = [Math.max(0, Math.ceil(at)), Math.min(made.width, Math.ceil(at + block[0]))];
      tally.fill(0);
      let [clear, all] = [0, 0];
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          const i = made.index[y * made.width + x];
          all++;
          if (i === CLEAR) clear++;
          else tally[i]++;
        }
      }
      if (!all || clear * 2 > all) continue;
      cells[r * w + c] = tally.reduce((best, n, i) => (n > tally[best] ? i : best), 0);
    }
  }
  return cells;
}

function specksDropped(cells, w, h) {
  const seen = new Uint8Array(cells.length);
  let specks = 0;
  for (let s = 0; s < cells.length; s++) {
    if (seen[s] || cells[s] === CLEAR) continue;
    const part = [s];
    seen[s] = 1;
    for (let i = 0; i < part.length; i++) {
      const [x, y] = [part[i] % w, Math.floor(part[i] / w)];
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
          const n = ny * w + nx;
          if (seen[n] || cells[n] === CLEAR) continue;
          seen[n] = 1;
          part.push(n);
        }
      }
    }
    if (part.length >= PART) continue;
    specks++;
    for (const p of part) cells[p] = CLEAR;
  }
  return specks;
}

export function besideOf(reference, result, { size, palette, plant }) {
  const src = frameOf(reference);
  const canvas = canvasOf(src, roomOf(src, size));
  const step = stepOf(palette, keyOf(src));
  const decoded = decodePng(result);
  const made = { width: decoded.width, height: decoded.height, index: indexed(decoded, step) };
  const { found, scale, place } = readingOf(made, src, indexed(src, step), canvas);
  if (found < FOUND) {
    return { refused: `drawing.ruler_lost: found ${found.toFixed(2)}: only ${found.toFixed(2)} of the reference's ${src.width * src.height} cells came back equal at the best block size and place, under ${FOUND}, so the image model redrew the reference and the new figure's size can't be read against it; nothing was stored`, found };
  }
  const block = [(made.width * (100 + scale)) / (100 * canvas.cols), (made.height * (100 + scale)) / (100 * canvas.rows)];
  const box = [
    Math.max(0, Math.ceil(place[0] + src.width * block[0])), Math.max(0, Math.ceil(place[1] + (canvas.rows - size[1]) * block[1])),
    Math.min(made.width, Math.ceil(place[0] + canvas.cols * block[0])), Math.min(made.height, Math.ceil(place[1] + canvas.rows * block[1])),
  ];
  const lines = linesOf(made, box, block, place, plant);
  const cells = cellsOf(made, size, canvas, block, place, lines, palette.length);
  const specks = specksDropped(cells, size[0], size[1]);
  const colors = palette.map(rgbOf);
  const rgba = new Uint8Array(size[0] * size[1] * 4);
  cells.forEach((c, p) => { if (c !== CLEAR) rgba.set([...colors[c], 255], p * 4); });
  return { bytes: pinnedRgba(size[0], size[1], rgba), found, block, offset: lines, specks };
}
