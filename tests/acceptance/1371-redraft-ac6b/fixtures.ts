import type { JsonObject } from '../1371/helpers.ts';

export const SET = 'spikes';
export const NOTE = 'clamp-note';
export const HEIGHTS = 'people-height';
export const CLAMP_MAX = 800;

export interface Place { key: string; lon: number; lat: number; people: number }
export const PLACES: readonly Place[] = [
  { key: 'harbor', lon: -0.3, lat: 0.2, people: 100 },
  { key: 'market', lon: 0.25, lat: 0.25, people: 1000 },
  { key: 'mill', lon: -0.1, lat: -0.2, people: 450 },
  { key: 'ford', lon: 0.3, lat: -0.15, people: 900 },
  { key: 'moor', lon: 0, lat: 0.05, people: NaN },
  { key: 'quay', lon: -0.25, lat: -0.3, people: 250 },
];
export const HUNDRED = 'harbor';
export const THOUSAND = 'market';
export const VALID = PLACES.filter((p) => !Number.isNaN(p.people)).map((p) => p.key);
export const CLIPPED = PLACES.filter((p) => p.people > CLAMP_MAX).map((p) => p.key);

export type SpikeScale = 'linear' | 'log';
export interface SpikeMap { scale: SpikeScale; clamp: boolean }

const f64Column = (values: readonly number[]): JsonObject => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => bytes.writeDoubleLE(v, i * 8));
  return { dtype: 'f64', len: values.length, data: bytes.toString('base64') };
};
const strColumn = (values: readonly string[]): JsonObject => ({ dtype: 'str', len: values.length, data: [...values] });
const onMap: JsonObject = { lon: 'lon', lat: 'lat', scale: 'geo' };

const heightScale = (scale: SpikeScale): JsonObject => ({
  kind: 'scale@1',
  params: { type: scale, domain: [scale === 'linear' ? 0 : 10, 1000], range: [0, 50], nice: false },
});

const spikeSet = ({ clamp }: SpikeMap): JsonObject => ({
  kind: 'marks@1',
  params: {
    mark: 'box', n: PLACES.length, key: 'place',
    columns: {
      place: strColumn(PLACES.map((p) => p.key)),
      lon: f64Column(PLACES.map((p) => p.lon)),
      lat: f64Column(PLACES.map((p) => p.lat)),
      people: f64Column(PLACES.map((p) => p.people)),
    },
    encode: { x: onMap, y: onMap },
    height: { column: 'people', scale: HEIGHTS, ...(clamp ? { clamp: { max: CLAMP_MAX, disclose: NOTE } } : {}) },
    paint: { fill: { role: 'ink' } },
  },
});

const clampNote: JsonObject = {
  kind: 'overlay.text@1',
  params: { anchor: 'corner', role: 'caption', template: 'Spikes clipped at {max} people: {clipped} places', show: true },
};

export function spikeMapDocument(id: string, map: SpikeMap): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 60, 90], target: [0, 0, 0], fov: 40, near: 0.5, far: 1000 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.45, 0.6, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
    map: { kind: 'projection@1', params: { kind: 'equirectangular', center: [0, 0], scale: 1, placement: 'plane' }, at: { pos: [0, 0, 0] } },
    [HEIGHTS]: heightScale(map.scale),
    [SET]: spikeSet(map),
    ...(map.clamp ? { [NOTE]: clampNote } : {}),
  };
  return {
    format: 1, id, profile: 'scene', title: 'Village populations as spikes',
    description: 'Village populations as spikes on a map, a fixture of the spike map redraft.',
    size: [640, 480], camera: 'cam', seed: 7, transport: { span: '2s' },
    requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } },
    layers: { 'you-main': { writer: 'you:you', title: 'You', order: 'a0' } },
    items: Object.fromEntries(Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'you-main', ...item }])),
  };
}

export function asWritten(document: JsonObject): JsonObject {
  const out = JSON.parse(JSON.stringify(document)) as JsonObject;
  delete out['layers'];
  for (const item of Object.values(out['items'] as Record<string, JsonObject>)) delete item['layer'];
  return out;
}

export const SESSION = 'sess-alpha';
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB1371S', n);
export const claimId = (n: number): string => `claim:${ulid('01JB1371C', n)}`;
export const requirementId = (n: number): string => `req:${ulid('01JB1371Q', n)}`;

export const showCall = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document: asWritten(document), include: ['issues'] });
export const geometryCall = (doc: string): JsonObject => ({ call: 'geometry', doc, items: [SET] });
export const verdictCall = (n: number): JsonObject => ({ call: 'verdict', claim: claimId(n) });

export interface World { shown: string[]; judged?: { n: number; doc: string; document: JsonObject }; calls: JsonObject[] }
export function scenarioOf(evidence: string, world: World): JsonObject {
  const docs: JsonObject = Object.fromEntries(world.shown.map((d) => [d, { panel: 'main' }]));
  const claims: JsonObject = {};
  if (world.judged) {
    const { n, doc, document } = world.judged;
    docs[doc] = { panel: 'main', document };
    claims[claimId(n)] = { session: SESSION, deliverables: [doc], requirements: [{ id: requirementId(n), check: { kind: 'honest_numbers' } }] };
  }
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: spike map', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs, ...(world.judged ? { claims } : {}), calls: world.calls,
  };
}
