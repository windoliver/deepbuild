import { PLANT, Refused, byName, layoutOf, serve, sha256 } from './common.mjs';
import { decodePng, encodeRgba } from './png.mjs';

const whole = (v, name, min, max) => {
  if (!Number.isInteger(v) || v < min || v > max) throw new Refused(`${name} is ${JSON.stringify(v)}, not a whole number from ${min} to ${max}`);
  return v;
};
const inCodePoints = (a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
const OWN = ['atlas', 'kept', 'retired'];

function keptOf(id, files) {
  const file = [files ?? []].flat().map((b) => Buffer.from(String(b), 'base64')).find((b) => sha256(b) === id);
  if (!file) throw new Refused(`keep names the index ${id}, and no input keep has that ID`);
  let index;
  try { index = JSON.parse(file.toString('utf8')); } catch { index = undefined; }
  const numbers = (o) => o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every((k) => Number.isInteger(k) && k >= 0);
  const { atlas: _a, kept: _k, retired = {}, ...named } = index ?? {};
  if (!numbers(named) || !numbers(retired)) throw new Refused(`keep's index ${id} isn't an atlas.pack index: name → tile index, with retired the same`);
  return { named, retired };
}

function numbered(names, keep) {
  if (!keep) return { at: new Map(names.map((n, k) => [n, k])), retired: {} };
  const held = { ...keep.retired, ...keep.named };
  const at = new Map(names.filter((n) => n in held).map((n) => [n, held[n]]));
  let next = Math.max(-1, ...Object.values(held)) + 1;
  for (const n of names) if (!at.has(n)) at.set(n, next++);
  const retired = Object.fromEntries(Object.entries(held).filter(([n]) => !at.has(n)).sort(([, a], [, b]) => a - b));
  return { at, retired };
}

serve('atlas.pack', async (params, inputs) => {
  const size = whole(params.size, 'size', 1, 4096);
  const padding = whole(params.padding ?? 1, 'padding', 0, 64);
  if (!Array.isArray(params.cell) || params.cell.length !== 2) throw new Refused(`cell ${JSON.stringify(params.cell)} is no [width, height] in px`);
  const [w, h] = params.cell.map((v, i) => whole(v, `cell[${i}]`, 1, 4096));
  const files = byName(params.inputs, inputs.tiles, 'inputs');
  const names = Object.keys(files).sort(inCodePoints);
  const own = names.find((n) => OWN.includes(n));
  if (own) throw new Refused(`a tile is named ${own}, a name the index keeps for itself`);
  const keep = params.keep === undefined ? undefined : keptOf(params.keep, inputs.keep);
  const { at, retired } = numbered(names, keep);
  const { columns, rows, at: cellAt } = layoutOf([w, h], padding, size);
  const cells = Math.max(-1, ...at.values(), ...Object.values(retired)) + 1;
  if (cells > columns * rows) throw new Refused(`${cells} cells don't fit a ${size} × ${size} atlas of ${w} × ${h} cells with padding ${padding}: it holds ${columns * rows}, ${columns} × ${rows}`);
  const atlas = new Uint8Array(size * size * 4);
  for (const name of names) {
    let tile;
    try { tile = decodePng(files[name]); } catch (e) { throw new Refused(`tile ${JSON.stringify(name)} doesn't read: ${e.message}`); }
    if (tile.width !== w || tile.height !== h) throw new Refused(`tile ${JSON.stringify(name)} is ${tile.width} × ${tile.height}, not one ${w} × ${h} cell`);
    const [x0, y0] = cellAt(at.get(name));
    const ring = PLANT === 'atlas_padding_empty' ? 0 : padding;
    for (let y = -ring; y < h + ring; y++) {
      for (let x = -ring; x < w + ring; x++) {
        const [ax, ay] = [x0 + x, y0 + y];
        if (ax < 0 || ay < 0 || ax >= size || ay >= size) continue;
        const from = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4;
        atlas.set(tile.data.subarray(from, from + 4), (ay * size + ax) * 4);
      }
    }
  }
  const png = encodeRgba(size, size, atlas);
  const named = [...at].sort(([, a], [, b]) => a - b);
  const index = { ...Object.fromEntries(named), atlas: sha256(png), ...(keep ? { kept: params.keep, retired } : {}) };
  return { atlas: png, index: Buffer.from(`${JSON.stringify(index)}\n`) };
});
