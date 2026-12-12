import { PLANT, Refused, byName, layoutOf, serve } from './common.mjs';
import { decodePng, encodeRgba } from './png.mjs';

const whole = (v, name, min, max) => {
  if (!Number.isInteger(v) || v < min || v > max) throw new Refused(`${name} is ${JSON.stringify(v)}, not a whole number from ${min} to ${max}`);
  return v;
};
const inCodePoints = (a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));

serve('atlas.pack', async (params, inputs) => {
  const size = whole(params.size, 'size', 1, 4096);
  const padding = whole(params.padding ?? 1, 'padding', 0, 64);
  if (!Array.isArray(params.cell) || params.cell.length !== 2) throw new Refused(`cell ${JSON.stringify(params.cell)} is no [width, height] in px`);
  const [w, h] = params.cell.map((v, i) => whole(v, `cell[${i}]`, 1, 4096));
  const files = byName(params.inputs, inputs.tiles, 'inputs');
  const names = Object.keys(files).sort(inCodePoints);
  const { columns, rows, at } = layoutOf([w, h], padding, size);
  if (names.length > columns * rows) throw new Refused(`${names.length} tiles don't fit a ${size} × ${size} atlas of ${w} × ${h} cells with padding ${padding}: it holds ${columns} × ${rows}`);
  const atlas = new Uint8Array(size * size * 4);
  names.forEach((name, k) => {
    let tile;
    try { tile = decodePng(files[name]); } catch (e) { throw new Refused(`tile ${JSON.stringify(name)} doesn't read: ${e.message}`); }
    if (tile.width !== w || tile.height !== h) throw new Refused(`tile ${JSON.stringify(name)} is ${tile.width} × ${tile.height}, not one ${w} × ${h} cell`);
    const [x0, y0] = at(k);
    const ring = PLANT === 'atlas_padding_empty' ? 0 : padding;
    for (let y = -ring; y < h + ring; y++) {
      for (let x = -ring; x < w + ring; x++) {
        const [ax, ay] = [x0 + x, y0 + y];
        if (ax < 0 || ay < 0 || ax >= size || ay >= size) continue;
        const from = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4;
        atlas.set(tile.data.subarray(from, from + 4), (ay * size + ax) * 4);
      }
    }
  });
  return {
    atlas: encodeRgba(size, size, atlas),
    index: Buffer.from(`${JSON.stringify(Object.fromEntries(names.map((n, k) => [n, k])))}\n`),
  };
});
