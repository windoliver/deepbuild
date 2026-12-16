import { accumulate, flood, lengths, receivers, stack } from '../erode/drainage.mjs';
import { pow } from '../erode/maths.mjs';

export const KM2 = 1e6;
const LAKE = 1e-3;
const REACH = 2;

function lakesOf(g, h, fill, rec) {
  const { cols, rows } = g;
  const n = cols * rows;
  const lake = new Int32Array(n).fill(-1);
  const lakes = [];
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s] || !(fill[s] > h[s])) continue;
    const cells = [s];
    seen[s] = 1;
    let deepest = 0;
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k];
      deepest = Math.max(deepest, fill[i] - h[i]);
      const [c, r] = [i % cols, (i / cols) | 0];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const [cc, rr] = [c + dc, r + dr];
          if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
          const j = rr * cols + cc;
          if (!seen[j] && fill[j] > h[j]) { seen[j] = 1; cells.push(j); }
        }
      }
    }
    if (!(deepest > LAKE)) continue;
    let spill = s;
    while (rec[spill] >= 0 && fill[spill] > h[spill]) spill = rec[spill];
    for (const i of cells) lake[i] = lakes.length;
    lakes.push({ cells, spill, level: h[spill] });
  }
  return { lake, lakes };
}

function drained(g, lake, lakes, rec) {
  const { cols, rows } = g;
  for (const [k, l] of lakes.entries()) {
    const queue = [l.spill];
    const reached = new Set(queue);
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const [c, r] = [i % cols, (i / cols) | 0];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const [cc, rr] = [c + dc, r + dr];
          if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
          const j = rr * cols + cc;
          if (lake[j] !== k || reached.has(j)) continue;
          reached.add(j);
          rec[j] = i;
          queue.push(j);
        }
      }
    }
  }
}

function chains(n, rec, river, area) {
  const up = new Int32Array(n).fill(-1);
  const donors = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const j = rec[i];
    if (!river[i] || j < 0 || !river[j]) continue;
    donors[j]++;
    const u = up[j];
    if (u < 0 || area[i] > area[u] || (area[i] === area[u] && i < u)) up[j] = i;
  }
  const curves = [];
  for (let i = 0; i < n; i++) {
    if (!river[i] || donors[i] > 0) continue;
    const cells = [i];
    let k = i;
    while (rec[k] >= 0 && river[rec[k]] && up[rec[k]] === k) { k = rec[k]; cells.push(k); }
    curves.push({ cells, into: rec[k] });
  }
  return curves;
}

function smoothed(values) {
  const out = new Float64Array(values.length);
  for (let k = 0; k < values.length; k++) {
    let sum = 0;
    let count = 0;
    for (let q = Math.max(0, k - REACH); q <= Math.min(values.length - 1, k + REACH); q++) { sum += values[q]; count++; }
    out[k] = sum / count;
  }
  return out;
}

export function network(grid, { threshold, width = {}, freeboard }) {
  const { cols, rows, spacing, h } = grid;
  const n = cols * rows;
  const g = { cols, rows, dx: spacing, dz: spacing, len: lengths(spacing, spacing) };
  const outlet = new Uint8Array(n);
  for (const i of grid.outlets) outlet[i] = 1;
  const fill = new Float64Array(n);
  flood(g, h, fill, outlet);
  const rec = new Int32Array(n);
  receivers(g, fill, rec, new Float64Array(n), outlet, 0, rows);
  const { lake, lakes } = lakesOf(g, h, fill, rec);
  drained(g, lake, lakes, rec);
  const { order } = stack(n, rec);
  const area = new Float64Array(n);
  accumulate(order, rec, spacing * spacing, area);
  const river = new Uint8Array(n);
  for (let i = 0; i < n; i++) river[i] = lake[i] < 0 && area[i] > threshold * KM2 ? 1 : 0;
  const curves = chains(n, rec, river, area);
  const sm = new Float64Array(n);
  for (const c of curves) {
    const s = smoothed(c.cells.map((i) => fill[i]));
    c.cells.forEach((i, k) => { sm[i] = s[k]; });
  }
  const surface = new Float64Array(n).fill(NaN);
  const below = new Float64Array(n).fill(Infinity);
  for (let a = n - 1; a >= 0; a--) {
    const i = order[a];
    const j = rec[i];
    if (lake[i] >= 0) { if (j >= 0 && lake[j] < 0) below[j] = Math.min(below[j], lakes[lake[i]].level); continue; }
    if (!river[i]) continue;
    const s = Math.max(fill[i], Math.min(sm[i], h[i] + freeboard, below[i]));
    surface[i] = s;
    if (j >= 0) below[j] = Math.min(below[j], s);
  }
  const { a = 2, b = 0.5 } = width;
  const wide = (i) => a * pow(area[i] / KM2, b);
  return { lake, lakes, area, curves, surface, wide };
}
