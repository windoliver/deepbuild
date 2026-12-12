export const tolerance = 1e-9;
export const source = 'The practical split scheme of parallel-split shadow maps (Zhang et al. 2006): each split the mix by lambda of the logarithmic and the uniform split';
export const input = (random) => [0.05 + random(), 10 + 990 * random(), 4, random()];
export function reference([near, far, count, lambda]) {
  return Array.from({ length: count + 1 }, (_, i) => {
    const k = i / count;
    return lambda * near * (far / near) ** k + (1 - lambda) * (near + (far - near) * k);
  });
}
