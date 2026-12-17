import { GLINT_PLANT, PACK, PALETTE_PLANT, PLANT, Refused, nearestOf, paletteOf, palettesOf, rgbOf, seedOf, serve, streamOf } from './common.mjs';
import { encodeRgba } from './png.mjs';

const KINDS = ['creature', 'item', 'tile', 'hero'];
const luma = ([r, g, b]) => 2126 * r + 7152 * g + 722 * b;
const tri = (t, n) => (t <= n ? t : t <= 3 * n ? 2 * n - t : t - 4 * n);
const roundDiv = (a, d) => Math.sign(a) * Math.floor((2 * Math.abs(a) + d) / (2 * d));
const phaseOf = (k, n) => tri((4 * k + n) % (4 * n), n);
const MERGE_BASE_GLINT = GLINT_PLANT === 'glint_merge_base';

function rolesOf(rgbs, stream) {
  const byLight = rgbs.map((c, i) => [c, i]).sort(([p, i], [q, j]) => luma(p) - luma(q) || i - j).map(([c]) => c);
  const middle = byLight.length > 2 ? byLight.slice(1, -1) : byLight;
  const body = middle[stream.below(middle.length)];
  const others = byLight.filter((c) => c !== body);
  const pick = (target) => nearestOf(others.length ? others : byLight, ...target);
  return {
    outline: byLight[0],
    body,
    shade: pick(body.map((v) => Math.floor((v * 5) / 8))),
    light: pick(body.map((v) => v + Math.floor(((255 - v) * 3) / 8))),
    accent: byLight[byLight.length - 1] === body ? byLight[0] : byLight[byLight.length - 1],
  };
}

function templateOf(kind, c) {
  const half = c / 2;
  return (x, y) => {
    const dx = (Math.abs(x + 0.5 - half)) / c;
    const v = (y + 0.5) / c;
    if (kind === 'tile') return 1;
    if (x < 1 || y < 1 || x > c - 2 || y > c - 2) return 0;
    if (kind === 'item') {
      const r = dx / 0.32 + Math.abs(v - 0.5) / 0.38;
      return r < 0.6 ? 2 : r < 1 ? 1 : 0;
    }
    if (kind === 'hero') {
      const head = Math.hypot(dx, v - 0.24) / 0.15;
      if (head < 0.7) return 2;
      if (v >= 0.38 && v < 0.68 && dx < 0.21) return 2;
      if (head < 1 || (v >= 0.36 && v < 0.62 && dx < 0.3) || (v < 0.12 && dx < 0.12)) return 1;
      return 0;
    }
    const blob = Math.hypot(dx / 0.38, (v - 0.5) / 0.28);
    if (blob < 0.75 || (v >= 0.5 && v < 0.78 && dx < 0.22)) return 2;
    return blob < 1.05 || (v < 0.3 && dx > 0.1 && dx < 0.3) ? 1 : 0;
  };
}

function grown(kind, c, stream) {
  const half = c / 2;
  const template = templateOf(kind, c);
  const mask = Array.from({ length: c }, () => new Uint8Array(c));
  for (let y = 0; y < c; y++) {
    for (let x = 0; x < half; x++) {
      const t = template(x, y);
      mask[y][x] = mask[y][c - 1 - x] = t === 2 || (t === 1 && stream.below(kind === 'tile' ? 4 : 2) === 1) ? 1 : 0;
    }
  }
  if (kind === 'tile') return mask;
  const at = (x, y) => (x >= 0 && y >= 0 && x < c && y < c ? mask[y][x] : 0);
  const near = (x, y) => at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1);
  const next = mask.map((row, y) => row.map((v, x) => (template(x, y) === 2 ? 1 : v && near(x, y) === 0 ? 0 : !v && template(x, y) && near(x, y) >= 3 ? 1 : v)));
  return next;
}

function walker(kind, c) {
  const hip = Math.round(c * (kind === 'hero' ? 0.68 : 0.78));
  const half = c / 2;
  const leg = Math.max(1, Math.round(c / 16));
  const gap = 2 * Math.max(0, Math.round(c / 32));
  const left = half - gap / 2 - leg - Math.max(1, Math.round(c / 32));
  return { hip, leg, left, reach: Math.max(1, Math.floor(c / 8)) };
}

function glintOf(mask) {
  const xs = mask.flatMap((row) => [...row.keys()].filter((x) => row[x]));
  const quarter = Math.floor((Math.max(...xs) - Math.min(...xs)) / 4);
  return [Math.min(...xs) + quarter, Math.max(...xs) - quarter];
}

function framesHeld(kind, c, mask) {
  if (kind === 'tile') return c;
  if (kind === 'item') {
    const [lo, hi] = glintOf(mask);
    return c < 12 ? 1 : Math.max(1, 2 * (hi - lo));
  }
  return 4 * walker(kind, c).reach;
}

function frameOf(kind, c, mask, roles, k, n) {
  const pixels = Array.from({ length: c }, () => new Array(c).fill(null));
  const filled = (x, y) => x >= 0 && y >= 0 && x < c && y < c && mask[y][x];
  const walking = kind === 'hero' || kind === 'creature';
  const legs = walking ? walker(kind, c) : null;
  if (kind === 'tile') {
    const step = Math.max(1, Math.round(c / 16));
    const shift = roundDiv(c * k, n);
    return pixels.map((row, y) => row.map((_, x) => ((x + y + shift) % c < step ? roles.light : mask[y][x] ? roles.shade : roles.body)));
  }
  for (let y = 0; y < c; y++) {
    for (let x = 0; x < c; x++) {
      if (!mask[y][x] || (legs && y >= legs.hip)) continue;
      pixels[y][x] = !filled(x, y - 1) ? roles.light : !filled(x, y + 1) ? roles.shade : roles.body;
    }
  }
  if (legs) {
    const reach = Math.min(legs.reach, Math.max(1, Math.floor(n / 4)));
    const swing = n > 1 ? roundDiv(reach * phaseOf(k, n), n) : 0;
    const bottom = c - 2;
    const draw = (x0, color) => {
      for (let y = legs.hip; y <= bottom; y++) for (let x = x0; x < x0 + legs.leg; x++) pixels[y][x] = color;
    };
    draw(legs.left + swing, roles.shade);
    draw(c - legs.left - legs.leg - swing, roles.body);
    const eye = Math.max(1, Math.round(c / 16));
    const [ey, ex] = kind === 'hero' ? [Math.round(c * 0.24), Math.round(c * 0.06)] : [Math.round(c * 0.42), Math.round(c * 0.12)];
    for (let y = ey; y < ey + eye; y++) for (let d = 0; d < eye; d++) {
      pixels[y][c / 2 - 1 - ex - d] = kind === 'hero' ? roles.outline : roles.accent;
      pixels[y][c / 2 + ex + d] = kind === 'hero' ? roles.outline : roles.accent;
    }
  }
  if (kind === 'item' && n > 1) {
    const [lo, hi] = glintOf(mask);
    const late = MERGE_BASE_GLINT ? 0 : Math.floor((n + 3) / 8);
    const gx = lo + roundDiv((hi - lo) * (phaseOf(k + n - late, n) + n), 2 * n);
    for (let y = 0; y < c; y++) if (mask[y][gx] && pixels[y][gx]) pixels[y][gx] = roles.light;
  }
  const solid = (x, y) => x >= 0 && y >= 0 && x < c && y < c && pixels[y][x] !== null;
  return pixels.map((row, y) => row.map((p, x) => p ?? ([[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([nx, ny]) => solid(nx, ny)) ? roles.outline : null)));
}

function snapOf(drawn) {
  const n = drawn.length;
  const changed = (a, b) => a.reduce((t, row, y) => t + row.filter((p, x) => String(p) !== String(b[y][x])).length, 0);
  const steps = drawn.slice(1).map((f, k) => changed(drawn[k], f)).sort((a, b) => a - b);
  const m = steps.length % 2 ? steps[(steps.length - 1) / 2] : (steps[steps.length / 2 - 1] + steps[steps.length / 2]) / 2;
  const wrap = n >= 3 ? changed(drawn[n - 1], drawn[0]) : m;
  if (wrap < m / 2 || wrap > 2 * m) return `its wrap would change ${wrap} pixels, outside half to twice the median change between neighbours (${m})`;
  if (n % 2 === 0 && drawn.slice(0, n / 2).every((f, k) => changed(drawn[k + n / 2], f) <= Math.floor(m / 4))) return 'its second half would repeat its first';
  return undefined;
}

serve('sprite.procedural', async (params, inputs) => {
  if (!KINDS.includes(params.kind)) throw new Refused(`kind ${JSON.stringify(params.kind)} is none of ${KINDS.join(', ')}`);
  if (!PACK.cells.includes(params.cell)) throw new Refused(`cell ${JSON.stringify(params.cell)} is no pixel@1 cell size (${PACK.cells.join(', ')})`);
  const frames = params.frames ?? 1;
  if (!Number.isInteger(frames) || frames < 1 || frames > 255) throw new Refused(`frames ${JSON.stringify(frames)} is no whole number from 1 to 255`);
  const palette = paletteOf(params.palette, palettesOf(inputs), { draw: PALETTE_PLANT !== 'procedural_draws_past_32' });
  const seed = PLANT === 'procedural_reads_clock' ? `${seedOf(params.seed)}:${Date.now()}` : seedOf(params.seed);
  const { kind, cell: c } = params;
  const stream = streamOf('sprite.procedural', seed, kind, c, palette);
  const roles = rolesOf(palette.map(rgbOf), stream);
  const mask = grown(kind, c, stream);
  const most = framesHeld(kind, c, mask);
  if (frames > most) throw new Refused(`a ${c} px ${kind} moves through ${most} distinct frames at most, so ${frames} frames would repeat some and snap at the wrap`);
  const drawn = [];
  for (let k = 0; k < frames; k++) {
    const pixels = frameOf(kind, c, mask, roles, k, frames);
    drawn.push(pixels);
  }
  const snap = kind === 'item' && frames > 1 && !MERGE_BASE_GLINT && snapOf(drawn);
  if (snap) throw new Refused(`a ${c} px item's glint loops through ${frames} frames with a snap: ${snap}`);
  const width = c * frames;
  const data = new Uint8Array(width * c * 4);
  for (const [k, pixels] of drawn.entries()) {
    for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) {
      const p = pixels[y][x];
      if (p) data.set([...p, 255], (y * width + k * c + x) * 4);
    }
  }
  return { sprite: encodeRgba(width, c, data), clip: Buffer.from(JSON.stringify({ ground: 'all' })) };
});
