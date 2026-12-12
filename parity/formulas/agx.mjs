export const tolerance = 1e-12;
export const source = 'docs/canvas-primitives.md, Look look@1: tone_map agx, the analytic curve per channel with its toe, shoulder and white';
export const input = (random) => [20 * random(), 2 + 20 * random(), 0.8 + random()];
export function reference([x, white, c]) {
  if (!(x > 0)) return [0];
  const a = (1 / 0.18 - 1) * 0.18 ** c;
  if (x <= 0.18) return [x ** c / (x ** c + a)];
  if (x >= white) return [1];
  const slope = (c * 0.18 ** (c - 1) * a) / (0.18 ** c + a) ** 2;
  const w = (slope * (white - 0.18) ** 2) / 0.82;
  const d = x - 0.18;
  return [0.18 + (slope * d * (1 + d / w)) / (1 + (slope * d) / 0.82)];
}
