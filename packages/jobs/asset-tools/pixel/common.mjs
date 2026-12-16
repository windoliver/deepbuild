import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export class Refused extends Error {}

export const PACK = JSON.parse(readFileSync(new URL('./pixel.json', import.meta.url), 'utf8'));
export const PLANT = process.env.DEEP_195_PLANT || undefined;
export const PALETTE_PLANT = process.env.DEEP_2376_PLANT || undefined;
export const GLINT_PLANT = process.env.DEEP_5579_PLANT || undefined;
export const SEAMS_PLANT = process.env.DEEP_2374_PLANT || undefined;

const DRAWN = 32;

function heldPalette(id, palettes) {
  const file = palettes.find((b) => sha256(b) === id);
  if (!file) throw new Refused(`palette.unreadable: no palette asset given has the ID ${id}`);
  let colors;
  try { ({ colors } = JSON.parse(Buffer.from(file).toString('utf8'))); } catch { colors = undefined; }
  if (!Array.isArray(colors) || !colors.length || colors.length > 256 || !colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c))) throw new Refused(`palette.unreadable: the palette asset ${id} isn't {colors: [#rrggbb]} of 1 to 256 colors`);
  const twice = colors.findIndex((c, i) => colors.indexOf(c) !== i);
  if (twice >= 0) throw new Refused(`palette.unreadable: the palette asset ${id} lists ${colors[twice]} at index ${colors.indexOf(colors[twice])} and ${twice}, so one color has two indices`);
  return colors;
}

export function paletteOf(palette, palettes = [], { draw = false } = {}) {
  if (typeof palette === 'string' && /^[0-9a-f]{64}$/.test(palette)) {
    const colors = heldPalette(palette, palettes);
    if (draw && colors.length > DRAWN) throw new Refused(`palette.too_large_to_draw: the palette asset ${palette} holds ${colors.length} colors, and a job that draws takes at most ${DRAWN}`);
    return colors;
  }
  if (typeof palette === 'string') {
    const named = PACK.palettes[palette];
    if (!named) throw new Refused(`palette ${JSON.stringify(palette)} is no pixel@1 palette; it has ${Object.keys(PACK.palettes).join(', ')}`);
    return named;
  }
  if (Array.isArray(palette) && palette.length >= 1 && palette.length <= 32 && palette.every((c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c))) return palette.map((c) => c.toLowerCase());
  throw new Refused(`palette ${JSON.stringify(palette)} is neither a pixel@1 palette's name nor a list of 1 to 32 #rrggbb colors`);
}

export function standingOf(ground, n) {
  if (ground === 'all') return Array.from({ length: n }, (_, f) => f + 1);
  if (ground === 'none') return [];
  if (Array.isArray(ground) && ground.every((k) => Number.isInteger(k) && k >= 1 && k <= n)) return [...new Set(ground)].sort((a, b) => a - b);
  throw new Refused(`the clip's ground ${JSON.stringify(ground)} is neither all, none nor a list of its frames 1 to ${n}`);
}

export const palettesOf = (inputs) => [inputs?.palette ?? []].flat().map((b64) => Buffer.from(String(b64), 'base64'));

export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const hexOf = (r, g, b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

export function nearestOf(rgbs, r, g, b) {
  let best = 0;
  let far = Infinity;
  for (let i = 0; i < rgbs.length; i++) {
    const [pr, pg, pb] = rgbs[i];
    const d = (pr - r) ** 2 + (pg - g) ** 2 + (pb - b) ** 2;
    if (d < far) { far = d; best = i; }
  }
  return rgbs[best];
}

export function snapped(data, rgbs) {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    out.set([...nearestOf(rgbs, data[i], data[i + 1], data[i + 2]), 255], i);
  }
  return out;
}

export function seedOf(seed) {
  if (Number.isSafeInteger(seed) && seed >= 0) return String(seed);
  if (typeof seed === 'string' && /^\d+$/.test(seed) && BigInt(seed) < 1n << 64n) return String(BigInt(seed));
  throw new Refused(`seed ${JSON.stringify(seed)} is no whole number below 2^64`);
}

export function streamOf(...parts) {
  const key = JSON.stringify(parts);
  let block = 0;
  let bytes = Buffer.alloc(0);
  let at = 0;
  const byte = () => {
    if (at === bytes.length) { bytes = createHash('sha256').update(`${key}#${block++}`).digest(); at = 0; }
    return bytes[at++];
  };
  return { byte, below: (n) => ((byte() << 8) | byte()) % n };
}

export async function serve(kind, run) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  let answer;
  try {
    if (typeof params !== 'object' || params === null) throw new Refused('the job has no params');
    const wrote = await run(params, inputs);
    answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, Buffer.from(b).toString('base64')])) };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    answer = { refused: `${kind}: ${e.message}` };
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function byName(inputs, list, what) {
  const bySha = new Map((Array.isArray(list) ? list : list === undefined ? [] : [list]).map((b64) => {
    const bytes = Buffer.from(String(b64), 'base64');
    return [sha256(bytes), bytes];
  }));
  if (typeof inputs !== 'object' || inputs === null || Array.isArray(inputs) || !Object.keys(inputs).length) throw new Refused(`${what} names nothing: it maps each name to its file's SHA-256`);
  return Object.fromEntries(Object.entries(inputs).map(([name, sha]) => {
    const bytes = bySha.get(sha);
    if (!bytes) throw new Refused(`${what} names ${JSON.stringify(name)} by the SHA-256 ${sha}, which no input file has`);
    return [name, bytes];
  }));
}

export function layoutOf(cell, padding, size) {
  const [w, h] = cell;
  const columns = Math.floor((size + padding) / (w + 2 * padding));
  const rows = Math.floor((size + padding) / (h + 2 * padding));
  return { columns, rows, at: (k) => [padding + (k % columns) * (w + 2 * padding), padding + Math.floor(k / columns) * (h + 2 * padding)] };
}
