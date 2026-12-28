export const tolerance = 1e-12;
export const source = 'glTF 2.0, Appendix C: Animation Sampler Interpolation Modes, cubic spline: a cubic Hermite between keys with tangents scaled by the keys\' interval';
export const ours = { module: 'packages/jobs/asset-tools/check/faces.mjs', export: 'sampleAt', call: (sampleAt, [t0, t1, s, v0, b0, a1, v1]) => sampleAt([t0, t1], [0, v0, b0, a1, v1, 0], 1, 'CUBICSPLINE', t0 + s * (t1 - t0)) };
export const input = (random) => [10 * random(), 10.1 + 10 * random(), 0.01 + 0.98 * random(), 4 * random() - 2, 4 * random() - 2, 4 * random() - 2, 4 * random() - 2];
export function reference([t0, t1, s, v0, b0, a1, v1]) {
  const td = t1 - t0;
  const s2 = s * s;
  const s3 = s2 * s;
  return [(2 * s3 - 3 * s2 + 1) * v0 + td * (s3 - 2 * s2 + s) * b0 + (-2 * s3 + 3 * s2) * v1 + td * (s3 - s2) * a1];
}
