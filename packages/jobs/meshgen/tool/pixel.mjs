import { readFileSync } from 'node:fs';
import { decodePng, encodeRgba } from './png.mjs';

const PACK = JSON.parse(readFileSync(new URL('./pixel.json', import.meta.url), 'utf8'));

function paletteOf(palette) {
  return typeof palette === 'string' ? PACK.palettes[palette] : palette.map((c) => c.toLowerCase());
}

export function offGrid({ size, pixel }) {
  if (typeof pixel.palette === 'string' && !PACK.palettes[pixel.palette]) return `pixel.palette ${JSON.stringify(pixel.palette)} is no pixel@1 palette; it has ${Object.keys(PACK.palettes).join(', ')}`;
  if (size[0] % pixel.cell || size[1] % pixel.cell) return `size [${size.join(', ')}] isn't a whole number of ${pixel.cell} px cells, so a drawing with pixel can't keep to its grid`;
  return undefined;
}

export function snapped(bytes, [width, height], palette) {
  const from = decodePng(bytes);
  const rgbs = paletteOf(palette).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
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
