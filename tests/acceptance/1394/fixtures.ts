import { box, blackSky, camera, fogBox, matte, sceneDoc, sun, volume, writeAsset, type JsonObject, type Medium, type Size, type V3 } from './helpers.ts';

export const HALL = {
  size: [128, 72] as Size, eye: [0, 1.5, 0] as V3, target: [0, 1.5, 8] as V3, fov: 45,
  fog: { center: [0, 1.5, 8] as V3, size: [8, 3, 4] as V3 },
  medium: { sigma_a: [0.134, 0.13, 0.126], sigma_s: [0.016, 0.02, 0.024], density: 1, phase: 'isotropic', g: 0 } as Medium,
  lux: 80, elevation: 60, slats: [-3, -1, 1, 3], slat: { size: [0.3, 0.1, 8] as V3, y: 5, z: 9.3 },
};
export function hallDoc(o: { size?: Size; fog?: boolean } = {}): JsonObject {
  const h = HALL; const size = o.size ?? h.size;
  const items: Record<string, JsonObject> = {
    cam: camera(h.eye, h.target, h.fov), sky: blackSky(20), dark: matte(0.005), sun: sun(h.lux, h.elevation), floor: box([12, 0.2, 6], [0, -0.1, 7], 'dark'),
  };
  h.slats.forEach((x, i) => { items[`slat_${i}`] = box(h.slat.size, [x, h.slat.y, h.slat.z], 'dark'); });
  if (o.fog !== false) items['mist'] = volume(fogBox(h.fog.size, h.medium), h.fog.center);
  return sceneDoc(o.fog === false ? 'hall-clear' : 'hall-fog', size, items);
}

export interface Grid { dims: V3; values: Float32Array }
export function plumeGrid(): Grid {
  const dims: V3 = [24, 32, 24]; const values = new Float32Array(dims[0] * dims[1] * dims[2]);
  for (let k = 0; k < dims[2]; k++) for (let j = 0; j < dims[1]; j++) for (let i = 0; i < dims[0]; i++) {
    const h = (j + 0.5) / dims[1]; const x = ((i + 0.5) / dims[0] - 0.5) * 2; const z = ((k + 0.5) / dims[2] - 0.5) * 2;
    const r = Math.hypot(x - 0.25 * Math.sin(5 * h), z - 0.2 * Math.cos(4 * h)) / (0.2 + 0.45 * h);
    const ripple = 0.75 + 0.25 * Math.sin(9 * x + 14 * h) * Math.cos(8 * z - 11 * h);
    values[(k * dims[1] + j) * dims[0] + i] = Math.max(0, 1 - r * r) * ripple * Math.min(1, 8 * (1 - h));
  }
  return { dims, values };
}
export const bytesOf = (g: Grid): Buffer => { const b = Buffer.alloc(g.values.length * 4); g.values.forEach((v, i) => b.writeFloatLE(v, i * 4)); return b; };
export function smokeDoc(dir: string, size: Size): { doc: JsonObject; assets: Record<string, string> } {
  const grid = plumeGrid(); const asset = writeAsset(dir, bytesOf(grid));
  const medium: JsonObject = { sigma_a: [0.4, 0.4, 0.4], sigma_s: [2, 2, 2], density: 1, phase: 'isotropic', g: 0 };
  const doc = sceneDoc('smoke-plume', size, {
    cam: camera([0, 1.4, -4], [0, 1.4, 0], 50), sky: blackSky(20), stone: matte(0.4), sun: sun(12, 45), floor: box([8, 0.2, 8], [0, -0.1, 1], 'stone'),
    plume: volume({ kind: 'smoke', grid: asset.sha, dims: grid.dims, dtype: 'f32', size: [1.8, 2.6, 1.8], medium, majorant: 'trilinear' }, [0, 1.4, 0]),
  });
  return { doc, assets: { [asset.sha]: asset.path } };
}

export const CLOUD = { size: [96, 54] as Size, bottom: 1500, top: 1800, sigma: 0.06 };
export function thickCloudDoc(): JsonObject {
  const medium: JsonObject = { sigma_a: [0.0006, 0.0006, 0.0006], sigma_s: [0.0594, 0.0594, 0.0594], density: 1, phase: 'hg', g: 0.6 };
  return sceneDoc('thick-cloud', CLOUD.size, {
    cam: camera([0, 2400, 0], [0, 1800, 1500], 50, 10_000), sky: blackSky(100), stone: matte(0.3), sun: sun(20, 50), mast: box([4, 10, 4], [0, 2385, 37], 'stone'),
    layer: volume({ kind: 'cloud', bottom: CLOUD.bottom, top: CLOUD.top, coverage: 1, noise: null, medium, majorant: 'procedural' }, [0, 0, 0]),
  });
}
