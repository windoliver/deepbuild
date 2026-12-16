import { PACK, PLANT, Refused, SEAMS_PLANT, byName, paletteOf, palettesOf, rgbOf, seedOf, serve, snapped, streamOf } from './common.mjs';
import { decodePng, encodeRgba } from './png.mjs';

const CLASS = /^[a-z][a-z0-9_]*$/;
const N = 1, NE = 2, E = 4, SE = 8, S = 16, SW = 32, W = 64, NW = 128;
const ABOVE = { sides: 1 | 2 | 8, corners_and_sides: N | NE | NW };
const SIDE_BITS = { sides: { n: 1, e: 2, s: 4, w: 8 }, corners_and_sides: { n: N, e: E, s: S, w: W } };

function hexCorners(w, h) {
  return [[w, (3 * h) / 4], [w, h / 4], [w / 2, 0], [0, h / 4], [0, (3 * h) / 4], [w / 2, h]];
}

function hexPlace(w, h) {
  const p = hexCorners(w, h);
  const [cx, cy] = [w / 2, h / 2];
  return (x, y) => {
    for (let i = 0; i < 6; i++) {
      const [ax, ay] = p[i];
      const [bx, by] = p[(i + 1) % 6];
      const det = (ax - cx) * (by - cy) - (bx - cx) * (ay - cy);
      const u = ((x - cx) * (by - cy) - (bx - cx) * (y - cy)) / det;
      const v = ((ax - cx) * (y - cy) - (x - cx) * (ay - cy)) / det;
      if (u >= 0 && v >= 0 && u + v <= 1) return { edge: i, depth: 1 - u - v, along: u + v > 0 ? v / (u + v) : 0.5 };
    }
    return null;
  };
}

function cutOf(stream, ragged, steps) {
  return Array.from({ length: steps }, () => (ragged ? stream.below(3) - 1 : 0));
}

function squareTile(rules, mask, w, h, stream, ragged) {
  const bits = SIDE_BITS[rules];
  const band = (len) => Math.max(1, Math.round(len * 0.3));
  const wobble = Math.max(1, Math.round(Math.min(w, h) / 16));
  const sides = Object.fromEntries(Object.entries(bits).map(([side, bit]) => {
    const along = side === 'n' || side === 's' ? w : h;
    const depth = band(side === 'n' || side === 's' ? h : w);
    return [side, mask & bit ? cutOf(stream, ragged, along).map((r) => depth + r * wobble) : null];
  }));
  const corners = rules === 'corners_and_sides' ? [[NE, w, 0], [SE, w, h], [SW, 0, h], [NW, 0, 0]].filter(([bit]) => mask & bit).map(([, x, y]) => [x, y, band(Math.min(w, h)) + 1 + (ragged ? stream.below(3) - 1 : 0) * wobble]) : [];
  return (x, y) => (sides.n && y < sides.n[x]) || (sides.s && h - 1 - y < sides.s[x]) || (sides.w && x < sides.w[y]) || (sides.e && w - 1 - x < sides.e[y])
    || corners.some(([cx, cy, r]) => {
      const [dx, dy] = [Math.abs(x + 0.5 - cx), Math.abs(y + 0.5 - cy)];
      return dx < r && dy < r && dx + dy < 1.5 * r;
    });
}

function hexTile(mask, w, h, stream, ragged) {
  const place = hexPlace(w, h);
  const cuts = Array.from({ length: 6 }, () => cutOf(stream, ragged, 8));
  return (x, y) => {
    const at = place(x + 0.5, y + 0.5);
    if (!at) return null;
    if (!(mask & (1 << at.edge))) return false;
    return at.depth < 0.4 + cuts[at.edge][Math.min(7, Math.floor(at.along * 8))] * 0.08;
  };
}

function labelsOf(mask, a, b) {
  const label = (i) => (mask & (1 << i) ? b : a);
  return PLANT === 'edges_clockwise' ? [0, 1, 2, 3, 4, 5].map((i) => label((6 - i) % 6)) : [0, 1, 2, 3, 4, 5].map(label);
}

function squareLabelsOf(rules, mask, a, b) {
  const on = (i) => (mask & (1 << i)) !== 0;
  if (rules === 'sides') return [0, 1, 2, 3].map((i) => (on(i) ? b : a));
  return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (on(i) && (i % 2 === 0 || (!on(i - 1) && !on((i + 1) % 8))) ? b : a));
}

function masksOf(rules) {
  const masks = PACK.rules[rules];
  if (PLANT === 'rules_without_t_junction' && rules === 'corners_and_sides') return masks.filter((m) => m !== 234);
  if (PLANT === 'four_edges_only' && rules === 'edges_6') return masks.filter((m) => m < 16);
  return masks;
}

serve('tiles.transitions', async (params, inputs) => {
  const { rules } = params;
  if (!Object.hasOwn(PACK.rules, rules)) throw new Refused(`rules ${JSON.stringify(rules)} is none of ${Object.keys(PACK.rules).join(', ')}`);
  const ragged = (params.mask ?? 'ragged') === 'ragged';
  if (!['straight', 'ragged'].includes(params.mask ?? 'ragged')) throw new Refused(`mask ${JSON.stringify(params.mask)} is neither straight nor ragged`);
  const seed = seedOf(params.seed);
  const palette = paletteOf(params.palette, palettesOf(inputs), { draw: true }).map(rgbOf);
  const files = byName(params.bases, inputs.bases, 'bases');
  const bases = {};
  for (const [name, bytes] of Object.entries(files)) {
    if (!CLASS.test(name)) throw new Refused(`class ${JSON.stringify(name)} isn't a lowercase name`);
    try { bases[name] = decodePng(bytes); } catch (e) { throw new Refused(`base ${name} doesn't read: ${e.message}`); }
  }
  const [{ width: w, height: h }] = Object.values(bases);
  for (const [name, b] of Object.entries(bases)) if (b.width !== w || b.height !== h) throw new Refused(`base ${name} is ${b.width} × ${b.height}, where the other bases are ${w} × ${h}`);
  if (!Array.isArray(params.pairs) || !params.pairs.length) throw new Refused('pairs names no pair of classes');
  const out = {};
  const rows = [];
  const hex = rules === 'edges_6';
  for (const pair of params.pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] || !pair.every((c) => Object.hasOwn(bases, c))) throw new Refused(`pair ${JSON.stringify(pair)} isn't two different classes the bases name`);
    const [a, b] = pair;
    for (const mask of masksOf(rules)) {
      const stream = streamOf('tiles.transitions', seed, a, b, mask);
      const cut = hex ? hexTile(mask, w, h, stream, ragged) : squareTile(rules, mask, w, h, stream, ragged);
      const inside = SEAMS_PLANT === 'transitions_ragged_into_edge' && ragged && !hex && !(mask & ABOVE[rules]) ? (x, y) => (y === 0 && x === w >> 1) || cut(x, y) : cut;
      const wholeHex = hex && mask === 63;
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const which = inside(x, y);
          if (which === null) continue;
          const from = wholeHex || which ? bases[b] : bases[a];
          const i = (y * w + x) * 4;
          data.set(from.data.subarray(i, i + 4), i);
        }
      }
      const name = `${a}.${b}.${mask}`;
      const terrain = wholeHex ? b : a;
      out[`tile.${name}`] = encodeRgba(w, h, snapped(data, palette));
      rows.push({ name, pair: [a, b], mask, terrain, ...(hex ? { edges: labelsOf(mask, a, b) } : { labels: squareLabelsOf(rules, mask, a, b) }) });
    }
  }
  return { ...out, tiles: Buffer.from(`${JSON.stringify(rows)}\n`) };
});
