export const tolerance = 0.5;
export const source = 'docs/canvas-primitives.md, Level of detail: a level\'s error, a fraction of the bounds\' extent, projected to device px at the item\'s centre; the coarsest level within lod_px';
export function input(random) {
  const errors = [];
  let e = 0;
  for (let i = 0; i < 4; i += 1) errors.push((e += 2e-3 * random()));
  return [1 + 99 * random(), 500 + 1500 * random(), 0.5 + 1.5 * random(), 0.5 + 9.5 * random(), 1, ...errors];
}
export function reference([depth, focal, scale, extent, lodPx, ...errors]) {
  const projected = errors.map((e) => (e * extent * scale * focal) / depth);
  let level = 0;
  projected.forEach((p, i) => { if (p <= lodPx) level = i; });
  return [level];
}
