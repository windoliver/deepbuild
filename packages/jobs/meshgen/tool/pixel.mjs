import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decodePng, encodeRgba } from './png.mjs';

const PACK = JSON.parse(readFileSync(new URL('./pixel.json', import.meta.url), 'utf8'));
const ID = /^[0-9a-f]{64}$/;

function heldColors(id, palettes) {
  const file = palettes.find((b) => createHash('sha256').update(b).digest('hex') === id);
  if (!file) return `palette.unreadable: no palette asset given has the ID ${id}`;
  let colors;
  try { ({ colors } = JSON.parse(file.toString('utf8'))); } catch { colors = undefined; }
  if (!Array.isArray(colors) || !colors.length || colors.length > 256 || !colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c))) return `palette.unreadable: the palette asset ${id} isn't {colors: [#rrggbb]} of 1 to 256 colors`;
  const twice = colors.findIndex((c, i) => colors.indexOf(c) !== i);
  if (twice >= 0) return `palette.unreadable: the palette asset ${id} lists ${colors[twice]} at index ${colors.indexOf(colors[twice])} and ${twice}, so one color has two indices`;
  return colors;
}

function paletteOf(palette, palettes) {
  if (typeof palette === 'string' && ID.test(palette)) return heldColors(palette, palettes);
  return typeof palette === 'string' ? PACK.palettes[palette] : palette.map((c) => c.toLowerCase());
}

export function offGrid({ size, pixel }, palettes) {
  if (typeof pixel.palette === 'string' && ID.test(pixel.palette)) {
    const colors = heldColors(pixel.palette, palettes);
    if (typeof colors === 'string') return colors;
    if (colors.length > 32) return `palette.too_large_to_draw: the palette asset ${pixel.palette} holds ${colors.length} colors, and a job that draws takes at most 32`;
  } else if (typeof pixel.palette === 'string' && !PACK.palettes[pixel.palette]) return `pixel.palette ${JSON.stringify(pixel.palette)} is no pixel@1 palette; it has ${Object.keys(PACK.palettes).join(', ')}`;
  if (size[0] % pixel.cell || size[1] % pixel.cell) return `size [${size.join(', ')}] isn't a whole number of ${pixel.cell} px cells, so a drawing with pixel can't keep to its grid`;
  return undefined;
}

export function snapped(bytes, [width, height], palette, palettes) {
  const from = decodePng(bytes);
  const rgbs = paletteOf(palette, palettes).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (Math.floor((y * from.height) / height) * from.width + Math.floor((x * from.width) / width)) * 4;
      if (from.data[at + 3] < 128) continue;
      let best = rgbs[0];
      let far = Infinity;
      for (const rgb of rgbs) {
        const d = (rgb[0] - from.data[at]) ** 2 + (rgb[1] - from.data[at + 1]) ** 2 + (rgb[2] - from.data[at + 2]) ** 2;
        if (d < far) { far = d; best = rgb; }
      }
      out.set([...best, 255], (y * width + x) * 4);
    }
  }
  return encodeRgba(width, height, out);
}
