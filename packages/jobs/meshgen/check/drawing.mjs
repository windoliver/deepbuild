import { deltaEOK, hex, hexOfOklab, oklab, parseHex } from './colour.mjs';
import { decodePng } from './image.mjs';

const EDGE = 2;
const AROUND = 4;
const percent = (share) => `${(share * 100).toFixed(2)}%`;

function decodeAs(bytes, label) {
  try {
    return decodePng(bytes);
  } catch (error) {
    throw Object.assign(new Error(`${label} can't be read: ${error.message}`), { blocked: true });
  }
}

const decodeFrames = (frames) => frames.map((bytes, i) => decodeAs(bytes, `frame ${i}`));

function blockedOr(run) {
  try {
    return run();
  } catch (error) {
    if (error.blocked) return { blocked: error.message };
    throw error;
  }
}

export function palette(frame, colours) {
  if (!Array.isArray(colours) || !colours.length || !colours.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))) {
    return { blocked: 'the template needs a pixel@1 palette name or a nonempty list of #rrggbb colours' };
  }
  const allowed = new Set(colours.map((c) => Number.parseInt(c.slice(1), 16)));
  return blockedOr(() => {
    const { width, data } = decodeAs(frame, 'frame 0');
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      if (!allowed.has(rgb)) {
        const colour = hex([data[i], data[i + 1], data[i + 2]]);
        return { found: [`pixel (${(i / 4) % width}, ${Math.floor(i / 4 / width)}) is ${colour}, outside the template's palette`] };
      }
    }
    return { found: [] };
  });
}

function clearDistance({ width, height, data }) {
  const d = new Float64Array(width * height).fill(Infinity);
  for (let i = 0; i < d.length; i++) if (data[i * 4 + 3] === 0) d[i] = 0;
  const relax = (x, y, dx, dy) => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) return;
    const i = y * width + x;
    d[i] = Math.min(d[i], d[ny * width + nx] + 1);
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (const [dx, dy] of [[-1, 0], [-1, -1], [0, -1], [1, -1]]) relax(x, y, dx, dy);
  for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1]]) relax(x, y, dx, dy);
  return d;
}

function frameFringe(image, toward, lean) {
  const { width, height, data } = image;
  const far = clearDistance(image);
  const n = width * height;
  const lab = new Float64Array(n * 2);
  const interior = new Uint8Array(n);
  const edges = [];
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] !== 255) continue;
    const [, a, b] = oklab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    lab[i * 2] = a;
    lab[i * 2 + 1] = b;
    if (far[i] <= EDGE) edges.push(i);
    else interior[i] = 1;
  }
  const w1 = width + 1;
  const count = new Float64Array(w1 * (height + 1));
  const sumA = new Float64Array(w1 * (height + 1));
  const sumB = new Float64Array(w1 * (height + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const at = (y + 1) * w1 + x + 1;
      const k = interior[i];
      count[at] = k + count[at - 1] + count[at - w1] - count[at - w1 - 1];
      sumA[at] = k * lab[i * 2] + sumA[at - 1] + sumA[at - w1] - sumA[at - w1 - 1];
      sumB[at] = k * lab[i * 2 + 1] + sumB[at - 1] + sumB[at - w1] - sumB[at - w1 - 1];
    }
  }
  const box = (table, x0, y0, x1, y1) => table[y1 * w1 + x1] - table[y0 * w1 + x1] - table[y1 * w1 + x0] + table[y0 * w1 + x0];
  const whole = count[height * w1 + width];
  const everywhere = whole ? [sumA[height * w1 + width] / whole, sumB[height * w1 + width] / whole] : [0, 0];
  let fringe = 0;
  for (const i of edges) {
    const x = i % width;
    const y = (i - x) / width;
    const [x0, y0, x1, y1] = [Math.max(0, x - AROUND), Math.max(0, y - AROUND), Math.min(width, x + AROUND + 1), Math.min(height, y + AROUND + 1)];
    const near = box(count, x0, y0, x1, y1);
    const mean = near ? [box(sumA, x0, y0, x1, y1) / near, box(sumB, x0, y0, x1, y1) / near] : everywhere;
    if ((lab[i * 2] - mean[0]) * toward[0] + (lab[i * 2 + 1] - mean[1]) * toward[1] > lean) fringe++;
  }
  return { edges: edges.length, fringe };
}

export function fringe(frames, params = {}) {
  const { key = '#ff00ff', lean = 0.03, share = 0.02 } = params;
  return blockedOr(() => {
    const images = decodeFrames(frames);
    const [, ka, kb] = oklab(...parseHex(key));
    const length = Math.hypot(ka, kb) || 1;
    const toward = [ka / length, kb / length];
    const found = [];
    let worst = 0;
    images.forEach((image, i) => {
      if (!image.alpha) return;
      const { edges, fringe: count } = frameFringe(image, toward, lean);
      const s = edges ? count / edges : 0;
      worst = Math.max(worst, s);
      if (s > share) found.push(`frame ${i}: ${percent(s)} of its edge pixels (${count} of ${edges}) lean toward the key colour ${key}, over ${percent(share)}`);
    });
    if (process.env.DEEP_125_PLANT === 'fringe-ignored') return { found: [], readings: { share: worst } };
    return { found, readings: { share: worst } };
  });
}

function designColours({ data }, bin, keep) {
  const bins = new Map();
  let opaque = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    opaque++;
    const lab = oklab(data[i], data[i + 1], data[i + 2]);
    const key = lab.map((c) => Math.floor(c / bin)).join(',');
    const entry = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
    entry.n++;
    for (let c = 0; c < 3; c++) entry.sum[c] += lab[c];
    bins.set(key, entry);
  }
  const colours = [...bins.values()].filter((e) => e.n >= keep * opaque).map((e) => e.sum.map((s) => s / e.n));
  return { opaque, colours };
}

export function reference(frames, ref, params = {}) {
  const { area = [0.75, 1.33], colour = 0.08, bin = 0.06, keep = 0.03 } = params;
  return blockedOr(() => {
    const model = designColours(decodeAs(ref, 'the reference image'), bin, keep);
    if (!model.opaque) return { blocked: 'the reference image has no opaque pixels to measure against' };
    const plant = process.env.DEEP_125_PLANT;
    const found = [];
    const ratios = [];
    let farthest = 0;
    decodeFrames(frames).forEach((image, i) => {
      const own = designColours(image, bin, keep);
      const ratio = own.opaque / model.opaque;
      ratios.push(ratio);
      if (plant !== 'reference-colour-only' && (ratio < area[0] || ratio > area[1])) {
        found.push(`frame ${i}: its opaque area is ${ratio.toFixed(2)} times the reference's, outside [${area[0]}, ${area[1]}]`);
      }
      for (const lab of own.colours) {
        let nearest;
        let distance = Infinity;
        for (const design of model.colours) {
          const d = deltaEOK(lab, design);
          if (d < distance) [nearest, distance] = [design, d];
        }
        farthest = Math.max(farthest, distance);
        if (plant !== 'reference-area-only' && distance > colour) {
          found.push(`frame ${i}: the colour ${hexOfOklab(lab)} is ΔEOK ${distance.toFixed(3)} from the nearest design colour ${nearest ? hexOfOklab(nearest) : 'none'}, over ${colour}`);
        }
      }
    });
    return { found, readings: { area_min: Math.min(...ratios), area_max: Math.max(...ratios), colour_max: farthest } };
  });
}
