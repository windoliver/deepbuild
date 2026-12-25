import type { JsonObject } from '../1371/helpers.ts';

export const SET = 'spikes';
export const HEIGHT_SCALE = 'spike_height';
export const NOTE = 'clamp_note';
export const CLAMP_MAX = 800;

export interface Place { key: string; lon: number; lat: number; people: number }
export const PLACES: readonly Place[] = [
  { key: 'arden', lon: -0.4, lat: 0.3, people: 100 },
  { key: 'brook', lon: 0.1, lat: 0.35, people: 1000 },
  { key: 'cliff', lon: 0.45, lat: -0.1, people: 400 },
  { key: 'dale', lon: -0.2, lat: -0.3, people: 900 },
  { key: 'elm', lon: 0.3, lat: 0.05, people: 250 },
  { key: 'fern', lon: -0.05, lat: -0.05, people: Number.NaN },
];
export const HUNDRED = 'arden';
export const THOUSAND = 'brook';
export const MISSING = 'fern';
export const VALID = PLACES.filter((p) => Number.isFinite(p.people)).map((p) => p.key);
export const CLIPPED = PLACES.filter((p) => p.people > CLAMP_MAX).map((p) => p.key);

const f64Column = (values: readonly number[]): JsonObject => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => bytes.writeDoubleLE(v, i * 8));
  return { dtype: 'f64', len: values.length, data: bytes.toString('base64') };
};
const strColumn = (values: readonly string[]): JsonObject => ({ dtype: 'str', len: values.length, data: [...values] });
const onMap: JsonObject = { lon: 'lon', lat: 'lat', scale: 'geo' };

export type HeightScale = 'linear' | 'log';
export interface Spikes { scale: HeightScale; clamp: boolean }

const heightScale = (type: HeightScale): JsonObject => type === 'linear'
  ? { kind: 'scale@1', params: { type: 'linear', domain: [0, 1000], range: [0, 50], zero: true, nice: false } }
  : { kind: 'scale@1', params: { type: 'log', domain: [1, 1000], range: [0, 50], nice: false } };

function spikeSet(clamp: boolean): JsonObject {
  return {
    kind: 'marks@1', params: {
      mark: 'box', n: PLACES.length, key: 'place',
      columns: {
        place: strColumn(PLACES.map((p) => p.key)), lon: f64Column(PLACES.map((p) => p.lon)),
        lat: f64Column(PLACES.map((p) => p.lat)), people: f64Column(PLACES.map((p) => p.people)),
      },
      encode: { x: { ...onMap }, y: { ...onMap } },
      height: { column: 'people', scale: HEIGHT_SCALE, ...(clamp ? { clamp: { max: CLAMP_MAX, disclose: NOTE } } : {}) },
      paint: { fill: { role: 'accent' } },
    },
  };
}

export function spikeMap(id: string, o: Spikes, layered: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 140, 140], target: [0, 0, 0], view_width: 200, near: 0.05, far: 500 } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-45, 30, 0] } },
    map: { kind: 'projection@1', params: { kind: 'equirectangular', center: [0, 0], scale: 1, placement: 'plane' }, at: { pos: [0, 0, 0] } },
    [HEIGHT_SCALE]: heightScale(o.scale),
    [SET]: spikeSet(o.clamp),
    ...(o.clamp ? { [NOTE]: { kind: 'overlay.text@1', params: { anchor: 'corner', role: 'caption', template: '{clipped} places clipped at {max} people', show: true } } } : {}),
  };
  const placed = Object.fromEntries(Object.entries(items).map(([key, item], k) => [key, {
    id: key, name: key, order: `a${String(k).padStart(4, '0')}`, ...(layered ? { layer: 'main' } : {}), ...item,
  }]));
  return {
    format: 1, id, profile: 'scene', title: 'People by place',
    description: 'Spikes on a map of places, each as tall as its people; a place with no count draws no spike.',
    size: [640, 480], camera: 'cam',
    requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } },
    ...(layered ? { layers: { main: { writer: 'you:you', title: 'You', order: 'a0' } } } : {}),
    items: placed,
  };
}
