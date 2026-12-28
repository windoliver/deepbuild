export const tolerance = 1e-12;
export const source = 'Khronos PBR Neutral tone mapping, the reference implementation of the Khronos 3D Formats Working Group';
export const input = (random) => [8 * random(), 8 * random(), 8 * random()];
export function reference(rgb) {
  const start = 0.8 - 0.04;
  const desaturation = 0.15;
  const low = Math.min(...rgb);
  const offset = low < 0.08 ? low - 6.25 * low * low : 0.04;
  const color = rgb.map((v) => v - offset);
  const peak = Math.max(...color);
  if (peak < start) return color;
  const d = 1 - start;
  const top = 1 - (d * d) / (peak + d - start);
  const g = 1 - 1 / (desaturation * (peak - top) + 1);
  return color.map((v) => (v * top) / peak).map((v) => v * (1 - g) + top * g);
}
