import { linearOfOklab, oklab, parseHex, srgbOf } from '../check/colour.mjs';
import { CLEAR as CLEARED, changes, holding } from './hold.mjs';

export const CANVAS = 720;
const ROOM = { left: 64, top: 40, width: 592, height: 512 };
const LEAN = 40;
const RING = 2;
const CORE = 2;
const NEAR = 4;
const FAR = 8;
const SPILL = 3;
const CLEAR = 0.06;
const SOLID = 0.94;
const LIMITS = { first_frame: 0.9, area: [0.72, 1.32], edge: 2, extra: 0.015, end: 0.8 };

const LEANS = {
  '#ff00ff': (r, g, b) => (r < b ? r : b) - g,
  '#00ff00': (r, g, b) => g - (r > b ? r : b),
  '#0000ff': (r, g, b) => b - (r > g ? r : g),
};

export function placementOf([width, height], pixel) {
  const fit = Math.min(ROOM.width / width, ROOM.height / height);
  const scale = pixel ? Math.floor(fit) : fit;
  if (scale < 1 && pixel) return { refused: `a still with pixel is enlarged by a whole number, and a ${width} × ${height} still is larger than the clip's ${ROOM.width} × ${ROOM.height} room` };
  return { scale, offset: [Math.round(CANVAS / 2 - (scale * width) / 2), Math.round(ROOM.top + ROOM.height - scale * height)] };
}

function weightsOf(from, to, n, nearest) {
  const span = to - from;
  const inside = Math.max(0, Math.min(to, n) - Math.max(from, 0)) / span;
  if (inside <= 0) return [];
  if (nearest) return [[Math.min(n - 1, Math.floor(Math.max(0, from) + 1e-9)), 1]];
  if (span >= 1) {
    const out = [];
    for (let i = Math.max(0, Math.floor(from)); i < Math.min(n, Math.ceil(to)); i++) out.push([i, (Math.min(to, i + 1) - Math.max(from, i)) / span]);
    return out;
  }
  const centre = Math.min(n - 1, Math.max(0, (from + to) / 2 - 0.5));
  const i = Math.floor(centre);
  const f = centre - i;
  return f > 0 && i + 1 < n ? [[i, (1 - f) * inside], [i + 1, f * inside]] : [[i, inside]];
}

function tapsOf(count, n, spanOf, nearest = false) {
  const index = [];
  const weight = [];
  const at = new Int32Array(count + 1);
  for (let d = 0; d < count; d++) {
    const [from, to] = spanOf(d);
    for (const [i, w] of weightsOf(from, to, n, nearest)) { index.push(i); weight.push(w); }
    at[d + 1] = index.length;
  }
  return { at, index: Int32Array.from(index), weight: Float32Array.from(weight) };
}

function resampled(src, sw, sh, cols, rows, dw, dh) {
  const mid = new Float32Array(dw * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < dw; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let t = cols.at[x]; t < cols.at[x + 1]; t++) {
        const s = (y * sw + cols.index[t]) * 4;
        const w = cols.weight[t];
        const k = (src[s + 3] / 255) * w;
        r += src[s] * k; g += src[s + 1] * k; b += src[s + 2] * k; a += src[s + 3] * w;
      }
      const o = (y * dw + x) * 4;
      mid[o] = r; mid[o + 1] = g; mid[o + 2] = b; mid[o + 3] = a;
    }
  }
  const out = new Float32Array(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    for (let t = rows.at[y]; t < rows.at[y + 1]; t++) {
      const w = rows.weight[t];
      const from = rows.index[t] * dw * 4;
      const to = y * dw * 4;
      for (let i = 0; i < dw * 4; i++) out[to + i] += mid[from + i] * w;
    }
  }
  return out;
}

function straight(premult) {
  const out = new Uint8Array(premult.length);
  for (let i = 0; i < premult.length; i += 4) {
    const a = premult[i + 3];
    if (a < 0.5) continue;
    const k = 255 / a;
    out[i] = Math.min(255, Math.round(premult[i] * k));
    out[i + 1] = Math.min(255, Math.round(premult[i + 1] * k));
    out[i + 2] = Math.min(255, Math.round(premult[i + 2] * k));
    out[i + 3] = Math.min(255, Math.round(a));
  }
  return out;
}

export function placed(still, { scale, offset: [ox, oy] }, key, pixel) {
  const cols = tapsOf(CANVAS, still.width, (d) => [(d - ox) / scale, (d + 1 - ox) / scale], pixel);
  const rows = tapsOf(CANVAS, still.height, (d) => [(d - oy) / scale, (d + 1 - oy) / scale], pixel);
  const laid = resampled(still.data, still.width, still.height, cols, rows, CANVAS, CANVAS);
  const [kr, kg, kb] = parseHex(key);
  const request = new Uint8Array(CANVAS * CANVAS * 4);
  const mask = new Uint8Array(CANVAS * CANVAS);
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    const a = laid[i + 3] / 255;
    mask[p] = a >= 0.5 ? 1 : 0;
    request[i] = Math.round(Math.min(255, laid[i] + (1 - a) * kr));
    request[i + 1] = Math.round(Math.min(255, laid[i + 1] + (1 - a) * kg));
    request[i + 2] = Math.round(Math.min(255, laid[i + 2] + (1 - a) * kb));
    request[i + 3] = 255;
  }
  return { request, mask };
}

function tableOf(values, width, height) {
  const w1 = width + 1;
  const table = new Float64Array(w1 * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += values[y * width + x];
      table[(y + 1) * w1 + x + 1] = table[y * w1 + x + 1] + row;
    }
  }
  return table;
}

function boxOf(width, height) {
  const w1 = width + 1;
  return (table, x, y, r) => {
    const x0 = Math.max(0, x - r); const y0 = Math.max(0, y - r);
    const x1 = Math.min(width, x + r + 1); const y1 = Math.min(height, y + r + 1);
    return table[y1 * w1 + x1] - table[y0 * w1 + x1] - table[y1 * w1 + x0] + table[y0 * w1 + x0];
  };
}

function median(values) {
  const sorted = Float64Array.from(values).sort();
  return sorted[sorted.length >> 1];
}

function groundOf(bgra, width, height, leanOf) {
  const r = []; const g = []; const b = []; const lean = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= RING && y >= RING && x < width - RING && y < height - RING) continue;
      const i = (y * width + x) * 4;
      r.push(bgra[i + 2]); g.push(bgra[i + 1]); b.push(bgra[i]);
      lean.push(leanOf(bgra[i + 2], bgra[i + 1], bgra[i]));
    }
  }
  const middle = median(lean);
  return { rgb: [median(r), median(g), median(b)], spread: median(lean.map((l) => Math.abs(l - middle))) };
}

export function keyed(bgra, width, height, asked, plant) {
  const n = width * height;
  const leanOf = LEANS[asked];
  const ground = groundOf(bgra, width, height, leanOf);
  const key = plant === 'clip-keys-asked' ? parseHex(asked) : ground.rgb;
  const top = leanOf(...key) - Math.max(6, 3 * ground.spread);
  const out = new Uint8Array(n * 4);
  if (top < LEAN + 8) {
    for (let p = 0, i = 0; p < n; p++, i += 4) { out[i] = bgra[i + 2]; out[i + 1] = bgra[i + 1]; out[i + 2] = bgra[i]; out[i + 3] = 255; }
    return out;
  }
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (leanOf(bgra[i + 2], bgra[i + 1], bgra[i]) >= top) continue;
      if (x < x0) x0 = x;
      if (x >= x1) x1 = x + 1;
      if (y < y0) y0 = y;
      y1 = y + 1;
    }
  }
  if (x1 <= x0) return out;
  const margin = CORE + FAR + SPILL + 1;
  [x0, y0, x1, y1] = [Math.max(0, x0 - margin), Math.max(0, y0 - margin), Math.min(width, x1 + margin), Math.min(height, y1 + margin)];
  const [w, h] = [x1 - x0, y1 - y0];
  const crop = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) crop.set(bgra.subarray(((y0 + y) * width + x0) * 4, ((y0 + y) * width + x1) * 4), y * w * 4);
  const part = separated(crop, w, h, key, top, leanOf, asked);
  for (let y = 0; y < h; y++) out.set(part.subarray(y * w * 4, (y + 1) * w * 4), ((y0 + y) * width + x0) * 4);
  return out;
}

function separated(bgra, width, height, [kr, kg, kb], top, leanOf, asked) {
  const n = width * height;
  const out = new Uint8Array(n * 4);
  const coarse = new Float32Array(n);
  const partial = new Uint8Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const a = (top - leanOf(bgra[i + 2], bgra[i + 1], bgra[i])) / (top - LEAN);
    coarse[p] = a <= 0 ? 0 : a >= 1 ? 1 : a;
    partial[p] = coarse[p] < 1 ? 1 : 0;
  }
  const box = boxOf(width, height);
  const notSolid = tableOf(partial, width, height);
  const core = new Uint8Array(n);
  const coreR = new Float32Array(n); const coreG = new Float32Array(n); const coreB = new Float32Array(n);
  const coreA = new Float32Array(n); const coreBb = new Float32Array(n);
  const edged = new Uint8Array(n);
  let edges = 0; let sumA = 0; let sumBb = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (coarse[p] !== 1 || box(notSolid, x, y, CORE) > 0) continue;
      const i = p * 4;
      core[p] = 1; coreR[p] = bgra[i + 2]; coreG[p] = bgra[i + 1]; coreB[p] = bgra[i];
      if (box(notSolid, x, y, FAR + SPILL) === 0) continue;
      const [, la, lb] = oklab(bgra[i + 2], bgra[i + 1], bgra[i]);
      coreA[p] = la; coreBb[p] = lb; edged[p] = 1; edges++; sumA += la; sumBb += lb;
    }
  }
  const count = tableOf(core, width, height);
  const tR = tableOf(coreR, width, height); const tG = tableOf(coreG, width, height); const tB = tableOf(coreB, width, height);
  const tA = tableOf(coreA, width, height); const tBb = tableOf(coreBb, width, height);
  const lab = tableOf(edged, width, height);
  const localOf = (x, y, counted, tables, whole) => {
    for (const r of [NEAR, FAR]) {
      const c = box(counted, x, y, r);
      if (c > 0) return tables.map((t) => box(t, x, y, r) / c);
    }
    return whole;
  };
  const wholeAb = edges ? [sumA / edges, sumBb / edges] : [0, 0];
  const alpha = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      const [r, g, b] = [bgra[i + 2], bgra[i + 1], bgra[i]];
      let a = coarse[p];
      if (a > 0 && !core[p]) {
        const f = localOf(x, y, count, [tR, tG, tB]);
        if (f) {
          const [dr, dg, db] = [f[0] - kr, f[1] - kg, f[2] - kb];
          const dd = dr * dr + dg * dg + db * db;
          if (dd >= 64) a = Math.max(0, Math.min(1, ((r - kr) * dr + (g - kg) * dg + (b - kb) * db) / dd));
        }
      }
      if (a < CLEAR) a = 0;
      else if (a > SOLID) a = 1;
      alpha[p] = a;
      if (a === 0) continue;
      out[i] = Math.max(0, Math.min(255, Math.round((r - (1 - a) * kr) / a)));
      out[i + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - a) * kg) / a)));
      out[i + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - a) * kb) / a)));
      out[i + 3] = Math.round(a * 255);
    }
  }
  despilled(out, alpha, width, height, asked, (x, y) => localOf(x, y, lab, [tA, tBb], wholeAb));
  return out;
}

function despilled(rgba, alpha, width, height, asked, interiorOf) {
  const [, ka, kb] = oklab(...parseHex(asked));
  const length = Math.hypot(ka, kb) || 1;
  const [tx, ty] = [ka / length, kb / length];
  const open = new Uint8Array(alpha.length);
  for (let p = 0; p < alpha.length; p++) open[p] = alpha[p] < 1 ? 1 : 0;
  const near = tableOf(open, width, height);
  const box = boxOf(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (alpha[p] < 0.5 || box(near, x, y, SPILL) === 0) continue;
      const i = p * 4;
      const [L, a, b] = oklab(rgba[i], rgba[i + 1], rgba[i + 2]);
      const [ma, mb] = interiorOf(x, y);
      const lean = (a - ma) * tx + (b - mb) * ty;
      if (lean <= 0) continue;
      const rgb = linearOfOklab([L, a - lean * tx, b - lean * ty]).map(srgbOf);
      rgba[i] = rgb[0]; rgba[i + 1] = rgb[1]; rgba[i + 2] = rgb[2];
    }
  }
}

export function registered(rgba, [width, height], { scale, offset: [ox, oy] }, plant) {
  if (plant === 'clip-crops-to-bounds') return cropped(rgba, scale);
  const [x0, y0] = [Math.max(0, Math.floor(ox)), Math.max(0, Math.floor(oy))];
  const [x1, y1] = [Math.min(CANVAS, Math.ceil(ox + scale * width) + 1), Math.min(CANVAS, Math.ceil(oy + scale * height) + 1)];
  const [w, h] = [x1 - x0, y1 - y0];
  const placedPart = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) placedPart.set(rgba.subarray(((y0 + y) * CANVAS + x0) * 4, ((y0 + y) * CANVAS + x1) * 4), y * w * 4);
  const cols = tapsOf(width, w, (x) => [ox - x0 + scale * x, ox - x0 + scale * (x + 1)]);
  const rows = tapsOf(height, h, (y) => [oy - y0 + scale * y, oy - y0 + scale * (y + 1)]);
  return { width, height, data: straight(resampled(placedPart, w, h, cols, rows, width, height)) };
}

function cropped(rgba, scale) {
  let [x0, y0, x1, y1] = [CANVAS, CANVAS, 0, 0];
  for (let y = 0; y < CANVAS; y++) {
    for (let x = 0; x < CANVAS; x++) {
      if (rgba[(y * CANVAS + x) * 4 + 3] < 128) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
    }
  }
  if (x1 <= x0) return { width: 1, height: 1, data: new Uint8Array(4) };
  const [width, height] = [Math.max(1, Math.round((x1 - x0) / scale)), Math.max(1, Math.round((y1 - y0) / scale))];
  const cols = tapsOf(width, CANVAS, (x) => [x0 + ((x1 - x0) * x) / width, x0 + ((x1 - x0) * (x + 1)) / width]);
  const rows = tapsOf(height, CANVAS, (y) => [y0 + ((y1 - y0) * y) / height, y0 + ((y1 - y0) * (y + 1)) / height]);
  return { width, height, data: straight(resampled(rgba, CANVAS, CANVAS, cols, rows, width, height)) };
}

export function readerOf([width, height], { scale, offset: [ox, oy] }, palette, hold, plant) {
  const rgbs = palette.map(parseHex);
  const labs = rgbs.map((c) => oklab(...c));
  const memo = new Map();
  const nearest = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let best = memo.get(key);
    if (best !== undefined) return best;
    const lab = oklab(r, g, b);
    let far = Infinity;
    for (let i = 0; i < labs.length; i++) {
      const d = (labs[i][0] - lab[0]) ** 2 + (labs[i][1] - lab[1]) ** 2 + (labs[i][2] - lab[2]) ** 2;
      if (d < far) { far = d; best = i; }
    }
    memo.set(key, best);
    return best;
  };
  const holds = hold > 0 && holding(rgbs, nearest, hold, plant);
  const margin = scale >= 4 ? 1 : 0;
  const [w, h] = [width * scale, height * scale];
  const flips = { flips_alone: 0, flips_held: 0 };
  let was;
  let first;
  let last;
  const won = (votes) => {
    let at = 0;
    for (let v = 1; v < votes.length; v++) if (votes[v] > votes[at]) at = v;
    return at - 1;
  };
  const cellsOf = (part) => {
    const now = new Int8Array(w * h);
    const held = holds && was ? new Int8Array(w * h) : now;
    const alone = new Int8Array(width * height);
    const kept = held === now ? alone : new Int8Array(width * height);
    const [votes, keptVotes] = [new Int32Array(rgbs.length + 1), new Int32Array(rgbs.length + 1)];
    for (let cy = 0; cy < height; cy++) {
      for (let cx = 0; cx < width; cx++) {
        votes.fill(0);
        keptVotes.fill(0);
        for (let y = cy * scale + margin; y < (cy + 1) * scale - margin; y++) {
          for (let x = cx * scale + margin, p = y * w + x; x < (cx + 1) * scale - margin; x++, p++) {
            const i = p * 4;
            const n = part[i + 3] < 128 ? CLEARED : nearest(part[i], part[i + 1], part[i + 2]);
            now[p] = n;
            votes[n + 1]++;
            if (held === now) continue;
            held[p] = was[p] === n ? n : holds(was[p], n, part[i], part[i + 1], part[i + 2], part[i + 3]);
            keptVotes[held[p] + 1]++;
          }
        }
        alone[cy * width + cx] = won(votes);
        if (kept !== alone) kept[cy * width + cx] = won(keptVotes);
      }
    }
    was = held;
    return { alone, kept };
  };
  return {
    holds: !!holds,
    crop(canvas) {
      const part = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) part.set(canvas.subarray(((oy + y) * CANVAS + ox) * 4, ((oy + y) * CANVAS + ox + w) * 4), y * w * 4);
      return part;
    },
    warm(part) { cellsOf(part); },
    read(part) {
      const cells = cellsOf(part);
      if (last) { flips.flips_alone += changes(last.alone, cells.alone); flips.flips_held += changes(last.kept, cells.kept); }
      first ??= cells;
      last = cells;
      const out = new Uint8Array(width * height * 4);
      cells.kept.forEach((c, o) => { if (c !== CLEARED) out.set([...rgbs[c], 255], o * 4); });
      return { width, height, data: out };
    },
    flips(loop) {
      if (!loop) return flips;
      return { flips_alone: flips.flips_alone + changes(last.alone, first.alone), flips_held: flips.flips_held + changes(last.kept, first.kept) };
    },
  };
}

function overlap(a, b) {
  let both = 0; let either = 0;
  for (let p = 0; p < a.length; p++) { both += a[p] & b[p]; either += a[p] | b[p]; }
  return either ? both / either : 1;
}

function extraShare(mask, seen, stack) {
  seen.fill(0);
  let body = 0;
  let all = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let top = 0; let size = 0;
    stack[top++] = start; seen[start] = 1;
    while (top) {
      const p = stack[--top];
      size++;
      const x = p % CANVAS;
      for (let ny = Math.max(0, (p - x) / CANVAS - 1); ny <= Math.min(CANVAS - 1, (p - x) / CANVAS + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(CANVAS - 1, x + 1); nx++) {
          const q = ny * CANVAS + nx;
          if (mask[q] && !seen[q]) { seen[q] = 1; stack[top++] = q; }
        }
      }
    }
    all += size;
    body = Math.max(body, size);
  }
  return body ? (all - body) / body : 0;
}

export function readings(mask) {
  let still = 0;
  for (let p = 0; p < mask.length; p++) still += mask[p];
  const seen = new Uint8Array(mask.length);
  const stack = new Int32Array(mask.length);
  const frames = [];
  let first;
  let last;
  return {
    add(rgba) {
      const opaque = new Uint8Array(mask.length);
      let area = 0;
      let edge = CANVAS;
      for (let y = 0, p = 0; y < CANVAS; y++) {
        for (let x = 0; x < CANVAS; x++, p++) {
          if (rgba[p * 4 + 3] < 128) continue;
          opaque[p] = 1;
          area++;
          edge = Math.min(edge, x, y, CANVAS - 1 - x, CANVAS - 1 - y);
        }
      }
      first ??= opaque;
      last = opaque;
      frames.push({ overlap: frames.length ? undefined : overlap(opaque, mask), area: area / still, edge, extra: extraShare(opaque, seen, stack) });
    },
    verdict(loop) {
      const end = overlap(last, first);
      const areas = frames.map((f) => f.area);
      const read = {
        first_frame: round(frames[0].overlap), area: [round(Math.min(...areas)), round(Math.max(...areas))],
        edge: Math.min(...frames.map((f) => f.edge)), extra: round(Math.max(...frames.map((f) => f.extra))), end: round(end),
      };
      const at = (fails) => frames.findIndex(fails);
      const percent = (x) => `${(x * 100).toFixed(2)}%`;
      let refused;
      if (frames[0].overlap < LIMITS.first_frame) refused = `clip.first_frame: frame 0: its opaque shape overlaps the still's as placed by ${frames[0].overlap.toFixed(2)}, under ${LIMITS.first_frame}`;
      else if (at((f) => f.area < LIMITS.area[0] || f.area > LIMITS.area[1]) >= 0) {
        const i = at((f) => f.area < LIMITS.area[0] || f.area > LIMITS.area[1]);
        refused = `clip.area: frame ${i}: its opaque area is ${percent(frames[i].area)} of the still's as placed, outside ${percent(LIMITS.area[0])} to ${percent(LIMITS.area[1])}`;
      } else if (at((f) => f.edge < LIMITS.edge) >= 0) {
        const i = at((f) => f.edge < LIMITS.edge);
        refused = `clip.edge: frame ${i}: an opaque pixel is ${frames[i].edge} px from the clip's border, within ${LIMITS.edge} px`;
      } else if (at((f) => f.extra >= LIMITS.extra) >= 0) {
        const i = at((f) => f.extra >= LIMITS.extra);
        refused = `clip.extra: frame ${i}: pieces apart from its body hold ${percent(frames[i].extra)} of the body's area, ${percent(LIMITS.extra)} or more`;
      } else if (loop && end < LIMITS.end) {
        refused = `clip.end: frame ${frames.length - 1}: the loop's last frame overlaps its first by ${end.toFixed(2)}, under ${LIMITS.end}`;
      }
      return { readings: read, ...(refused && { refused }) };
    },
  };
}

const round = (x) => Math.round(x * 1e4) / 1e4;

function boxesIn(buf, start, end) {
  const out = [];
  for (let at = start; at + 8 <= end;) {
    let size = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    let head = 8;
    if (size === 1) { size = Number(buf.readBigUInt64BE(at + 8)); head = 16; } else if (size === 0) size = end - at;
    if (size < head || at + size > end) throw Error(`its ${type} box runs past the box it is in`);
    out.push({ type, start: at, body: at + head, end: at + size });
    at += size;
  }
  return out;
}

const inside = (buf, box, ...types) => types.reduce((b, t) => b && boxesIn(buf, b.body, b.end).find((c) => c.type === t), box);

function chunksOf(buf, trak) {
  const stbl = inside(buf, trak, 'mdia', 'minf', 'stbl');
  const table = (type) => stbl && inside(buf, stbl, type);
  const [stsz, stsc] = [table('stsz'), table('stsc')];
  const offsets = table('stco') ?? table('co64');
  if (!stsz || !stsc || !offsets) throw Error('a video track has no sample table to copy');
  const wide = offsets.type === 'co64';
  const chunks = buf.readUInt32BE(offsets.body + 4);
  const fixed = buf.readUInt32BE(stsz.body + 4);
  const sizeOf = (s) => (fixed || buf.readUInt32BE(stsz.body + 12 + s * 4));
  const runs = Array.from({ length: buf.readUInt32BE(stsc.body + 4) }, (_, i) => ({ first: buf.readUInt32BE(stsc.body + 8 + i * 12), samples: buf.readUInt32BE(stsc.body + 12 + i * 12) }));
  const out = [];
  let sample = 0;
  for (let c = 0; c < chunks; c++) {
    const run = runs.findLast((r) => r.first <= c + 1);
    let size = 0;
    for (let s = 0; s < (run?.samples ?? 0); s++) size += sizeOf(sample++);
    const at = offsets.body + 8 + c * (wide ? 8 : 4);
    out.push({ at, wide, from: wide ? Number(buf.readBigUInt64BE(at)) : buf.readUInt32BE(at), size });
  }
  return out;
}

export function videoOnly(bytes) {
  const buf = Buffer.from(bytes);
  const top = boxesIn(buf, 0, buf.length);
  const moov = top.find((b) => b.type === 'moov');
  if (!moov) throw Error('it has no moov box');
  if (top.some((b) => b.type === 'moof') || inside(buf, moov, 'mvex')) throw Error('it is a fragmented MP4, which is stored only as one movie');
  const handler = (trak) => { const h = inside(buf, trak, 'mdia', 'hdlr'); return h && buf.toString('latin1', h.body + 8, h.body + 12); };
  const children = boxesIn(buf, moov.body, moov.end);
  const kept = children.filter((b) => b.type !== 'trak' || handler(b) === 'vide');
  if (!kept.some((b) => b.type === 'trak')) throw Error('it holds no video track');
  if (kept.length === children.length) return { bytes: buf, dropped: 0 };
  const ftyp = top.find((b) => b.type === 'ftyp');
  const head = ftyp ? ftyp.end - ftyp.start : 0;
  const moovSize = 8 + kept.reduce((s, b) => s + b.end - b.start, 0);
  const chunks = kept.filter((b) => b.type === 'trak').flatMap((t) => chunksOf(buf, t)).sort((a, b) => a.from - b.from);
  const data = chunks.reduce((s, c) => s + c.size, 0);
  const large = data + 8 > 0xffffffff;
  let next = head + moovSize + (large ? 16 : 8);
  const moved = new Map(chunks.map((c) => { const at = next; next += c.size; return [c.at, at]; }));
  const parts = [];
  if (ftyp) parts.push(buf.subarray(ftyp.start, ftyp.end));
  const moovHead = Buffer.alloc(8);
  moovHead.writeUInt32BE(moovSize);
  moovHead.write('moov', 4, 'latin1');
  parts.push(moovHead);
  for (const box of kept) {
    const copy = Buffer.from(buf.subarray(box.start, box.end));
    for (const c of chunks) {
      if (c.at < box.start || c.at >= box.end) continue;
      const to = moved.get(c.at);
      if (c.wide) copy.writeBigUInt64BE(BigInt(to), c.at - box.start);
      else if (to > 0xffffffff) throw Error('its video moves past 4 GiB, where a 32-bit chunk offset reaches');
      else copy.writeUInt32BE(to, c.at - box.start);
    }
    parts.push(copy);
  }
  const mdat = Buffer.alloc(large ? 16 : 8);
  if (large) { mdat.writeUInt32BE(1); mdat.writeBigUInt64BE(BigInt(data + 16), 8); } else mdat.writeUInt32BE(data + 8);
  mdat.write('mdat', 4, 'latin1');
  parts.push(mdat, ...chunks.map((c) => buf.subarray(c.from, c.from + c.size)));
  return { bytes: Buffer.concat(parts), dropped: children.length - kept.length };
}
