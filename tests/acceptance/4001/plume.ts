import { blackSky, box, camera, matte, sceneDoc, sun, volume, writeAsset, writeJson, type JsonObject, type Shot, type Size } from './helpers.ts';
import { STEPS_OF_ONE, denseF32, sparseAsset, type Steps } from './sparse.ts';

export const SIZE: Size = [96, 128];
export const PLUME = 'plume';
const METRES = 1.6;

const plumeSteps = (n: number): Steps => (i, j, k) => {
  const x = (i + 0.5) / n - 0.5; const h = (j + 0.5) / n; const z = (k + 0.5) / n - 0.5;
  const r = Math.hypot(x - 0.06 * Math.sin(6 * h), z - 0.05 * Math.cos(5 * h)) / (0.06 + 0.14 * h);
  const ripple = 0.75 + 0.25 * Math.sin(37 * x + 29 * h) * Math.cos(31 * z - 23 * h);
  return Math.round(STEPS_OF_ONE * Math.max(0, 1 - r * r) * ripple * Math.min(1, 10 * (1 - h)));
};

function shotOf(dir: string, name: string, grid: JsonObject | null, assets: Record<string, string>): Shot {
  const medium: JsonObject = { sigma_a: [1.5, 1.5, 1.5], sigma_s: [6, 6, 6], density: 1, phase: 'isotropic', g: 0 };
  const doc = sceneDoc(name, SIZE, {
    cam: camera([0.7, 1.3, -1.8], [0, 0.9, 0], 50), sky: blackSky(20), stone: matte(0.4), sun: sun(12, 45), floor: box([8, 0.2, 8], [0, -0.1, 1], 'stone'),
    ...(grid ? { [PLUME]: volume({ kind: 'smoke', ...grid, size: [METRES, METRES, METRES], medium }, [0, 0.9, 0]) } : {}),
  });
  return { doc: writeJson(dir, name, doc), size: SIZE, assets };
}
export function sparsePlume(dir: string, n: number): { shot: Shot; bricks: number } {
  const sparse = sparseAsset(n, plumeSteps(n)); const asset = writeAsset(dir, sparse.bytes);
  return { shot: shotOf(dir, `sparse-${n}`, { grid: asset.sha }, { [asset.sha]: asset.path }), bricks: sparse.bricks };
}
export function densePlume(dir: string, n: number): Shot {
  const asset = writeAsset(dir, denseF32(n, plumeSteps(n)));
  return shotOf(dir, `dense-${n}`, { grid: asset.sha, dims: [n, n, n], dtype: 'f32' }, { [asset.sha]: asset.path });
}
export const withoutPlume = (dir: string): Shot => shotOf(dir, 'no-plume', null, {});
