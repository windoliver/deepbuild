import { DAY_SKY, sunItem, type Cam } from '../506/helpers.ts';
import type { LonLat } from '../1371/fixtures.ts';
import type { JsonObject } from '../1371/helpers.ts';

type Pinhole = Extract<Cam, { kind: 'perspective' }>;

export const COVER_PAGE: [number, number] = [240, 120];
export const COVER_ZOOM = 4;
export const DRAPE_SUN = 45;
export const DRAPE_CAM: Pinhole = { kind: 'perspective', position: [300, 1200, 1500], target: [0, 40, 180], fov: 40, size: [960, 640] };
export const SPIKE_CAM: Pinhole = { kind: 'perspective', position: [700, 950, 1500], target: [0, 120, 160], fov: 40, size: [960, 640] };

const M_PER_KM = 100;
const PLATE_M = 800;
const TALLEST_M = 240;
const MOST_PEOPLE = 1000;

interface Town { name: string; at: LonLat; people: number }
const TOWNS: Town[] = [
  { name: 'harbour', at: [-0.03, 0.025], people: 1000 },
  { name: 'mill', at: [-0.01, 0.03], people: 100 },
  { name: 'ford', at: [0.015, 0.012], people: 640 },
  { name: 'market', at: [-0.022, -0.005], people: 380 },
  { name: 'chapel', at: [0.005, -0.015], people: 250 },
  { name: 'quarry', at: [0.03, 0.03], people: Number.NaN },
];
const SPIKE_KEY = { at: [-0.025, -0.027] as LonLat, values: [100, 500, 1000] };

const numberColumn = (values: number[], unit?: string): JsonObject => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => bytes.writeDoubleLE(v, i * 8));
  return { dtype: 'f64', len: values.length, ...(unit ? { unit } : {}), data: bytes.toString('base64') };
};
const textColumn = (values: string[]): JsonObject => ({ dtype: 'str', len: values.length, data: [...values] });
const onMap: JsonObject = { lon: 'lon', lat: 'lat', scale: 'geo' };

const pinholeCamera = (c: Pinhole): JsonObject => ({
  kind: 'camera@1',
  params: { projection: 'perspective', position: [...c.position], target: [...c.target], fov: c.fov, near: 0.5, far: 6000 },
});

export function spikeMap(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: pinholeCamera(SPIKE_CAM),
    sky: DAY_SKY,
    sun: sunItem(3, 45),
    soil: { kind: 'material@1', params: { base_color: [0.28, 0.34, 0.24, 1], roughness: 1 } },
    ground: { kind: 'plate@1', material: 'soil', params: { terrain: { height: '0', size: [PLATE_M, PLATE_M], spacing: 10, tile: PLATE_M / 2, lod_levels: 1 } } },
    map: { kind: 'projection@1', params: { kind: 'equirectangular', center: [0, 0], scale: M_PER_KM, placement: { plate: { plate: 'ground', scale: M_PER_KM, exaggerate: 1 } } }, at: { pos: [0, 0, 0] } },
    heights: { kind: 'scale@1', params: { type: 'linear', domain: [0, MOST_PEOPLE], range: [0, TALLEST_M], zero: true } },
    towns: {
      kind: 'marks@1', params: {
        mark: 'box', n: TOWNS.length, key: 'town',
        columns: {
          town: textColumn(TOWNS.map((t) => t.name)),
          lon: numberColumn(TOWNS.map((t) => t.at[0])),
          lat: numberColumn(TOWNS.map((t) => t.at[1])),
          people: numberColumn(TOWNS.map((t) => t.people), 'people'),
        },
        encode: { x: onMap, y: onMap },
        height: { column: 'people', scale: 'heights', key: { at: [...SPIKE_KEY.at], values: [...SPIKE_KEY.values] } },
        paint: { fill: { role: 'tint' } },
      },
    },
  };
  return {
    format: 1, id: 'doc-1371-redraft-spikes', profile: 'scene', title: 'People in six towns, as spikes with a key',
    description: 'People in six towns as spikes on a flat plate, with a key of reference spikes, a fixture the acceptance tests draw for a taste call.',
    size: [...SPIKE_CAM.size], camera: 'cam', seed: 1371, transport: { span: '1s' },
    requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, layer: 'main', order: `a${String(k).padStart(4, '0')}`, ...item }])),
  };
}
