import { PLAIN_LOOK } from '../424/helpers.ts';
import { DAY_SKY, cameraItem, doc3, hexRgb, sunItem, unlit, type Cam, type V3 } from '../506/helpers.ts';
import { keyOf, normal, seeded, type GeoRow, type LonLat, type Xy } from './points.ts';
import type { JsonObject, JsonValue } from './helpers.ts';

export const R_KM = 6371.0088;
export const RAD = Math.PI / 180;

const ROLE_HEX: Record<string, string> = { low: '#12324a', high: '#ffd21f', spot: '#e4572e' };
export const LOOK: JsonObject = { light: { ground: [255, 255, 255], ink: [0, 0, 0], muted: [90, 90, 90], ...Object.fromEntries(Object.entries(ROLE_HEX).map(([role, hex]) => [role, hexRgb(hex)])) } };
export function gpuLook(): JsonObject {
  const palette: JsonObject = { ...(PLAIN_LOOK['palette'] as JsonObject) };
  const roles: JsonObject = { ...(PLAIN_LOOK['roles'] as JsonObject) };
  for (const [role, hex] of Object.entries(ROLE_HEX)) { palette[`c-${role}`] = hex; roles[role] = `c-${role}`; }
  return { ...PLAIN_LOOK, id: 'look-1192', description: 'The plain physical look with the #1192 roles.', palette, roles };
}

const f64Column = (values: number[]): JsonObject => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => bytes.writeDoubleLE(v, i * 8));
  return { dtype: 'f64', len: values.length, data: bytes.toString('base64') };
};
const strColumn = (values: string[]): JsonObject => ({ dtype: 'str', len: values.length, data: [...values] });

export interface PlaneRow { key: string; x: number; y: number }
type Rows = GeoRow[] | PlaneRow[];
const isGeo = (rows: Rows): rows is GeoRow[] => 'lon' in rows[0]!;
const columnsOf = (rows: Rows): JsonObject => ({
  key: strColumn(rows.map((r) => r.key)),
  ...(isGeo(rows) ? { lon: f64Column(rows.map((r) => r.lon)), lat: f64Column(rows.map((r) => r.lat)) } : { x: f64Column(rows.map((r) => r.x)), y: f64Column(rows.map((r) => r.y)) }),
});
const placed: JsonObject = { lon: 'lon', lat: 'lat', scale: 'geo' };
const encodeOf = (rows: Rows): JsonObject => (isGeo(rows) ? { x: placed, y: placed } : { x: { column: 'x' }, y: { column: 'y' } });

function markSet(id: string, rows: Rows, params: JsonObject, encode: JsonObject = {}): JsonObject {
  return { id, kind: 'marks@1', name: id, params: { n: rows.length, key: 'key', columns: columnsOf(rows), encode: { ...encodeOf(rows), ...encode }, ...params } };
}
export const rawPoints = (id: string, rows: Rows): JsonObject => markSet(id, rows, { mark: 'point', paint: { fill: { role: 'spot' } } }, { size: 3 });
export const clusterSet = (id: string, rows: Rows, cluster: JsonObject = {}, role = 'spot', size: JsonValue = 14): JsonObject =>
  markSet(id, rows, { mark: 'point', transforms: [{ cluster }], paint: { fill: { role } } }, { size });
export const hexSet = (id: string, rows: Rows, bin: JsonObject, scale: string): JsonObject =>
  markSet(id, rows, { mark: 'area', transforms: [{ 'bin.hex': bin }] }, { role: { column: 'value', scale } });
export const heatSet = (id: string, rows: Rows, heat: JsonObject, scale: string): JsonObject =>
  markSet(id, rows, { mark: 'area', transforms: [{ heat }] }, { role: { column: 'density', scale } });
export const ramp = (id: string): JsonObject => ({ id, kind: 'scale@1', name: id, params: { type: 'linear', range: ['low', 'high'] } });
export const countLabels = (id: string, set: string): JsonObject => ({ id, kind: 'label@1', name: id, params: { target: `${set}#*`, text: '{count} fires' } });

export const projection = (uPerKm: number, at: [number, number, number], placement: JsonValue = 'plane'): JsonObject =>
  ({ id: 'map', kind: 'projection@1', name: 'Map', params: { kind: 'equirectangular', center: [0, 0], scale: uPerKm, placement }, at: { pos: [...at] } });
const order = (i: number): string => `a${String(i).padStart(4, '0')}`;
export function figure(id: string, title: string, size: Xy, items: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'figure', title, description: `${title}, a fixture the acceptance tests judge.`, size: [...size], requires: { modules: { geo: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, ...extra,
    items: Object.fromEntries(items.map((item, i) => [String(item['id']), { layer: 'main', order: order(i), ...item }])),
  };
}

export const WORLD_U = 1440;
const WORLD_PAGE: Xy = [WORLD_U, WORLD_U / 2];
const U_PER_DEGREE = WORLD_U / 360;
export const worldAt = (lon: number, lat: number): Xy => [WORLD_PAGE[0] / 2 + lon * U_PER_DEGREE, WORLD_PAGE[1] / 2 - lat * U_PER_DEGREE];
const worldMap = (): JsonObject => projection(WORLD_U / (2 * Math.PI * R_KM), [WORLD_PAGE[0] / 2, WORLD_PAGE[1] / 2, 0]);
export const MAX_BUCKET = 15;
const EDGE_ROWS = 12;
export function worldRows(count = 10_000): GeoRow[] {
  const next = seeded(1192);
  const spots = Array.from({ length: 40 }, (): LonLat => [340 * next() - 170, 120 * next() - 60]);
  const inside = (lon: number): number => Math.max(-179.4, Math.min(179.4, lon));
  return Array.from({ length: count }, (_, i): GeoRow => {
    const key = keyOf('p', i);
    if (i >= count - EDGE_ROWS) {
      const k = i - (count - EDGE_ROWS);
      return { key, lon: (k % 2 === 0 ? 1 : -1) * (180 - (0.0203 + 0.00731 * k)), lat: 1 + 0.031 * k };
    }
    if (i % 5 < 2) return { key, lon: 358.8 * next() - 179.4, lat: 150 * next() - 75 };
    const [lon, lat] = spots[i % spots.length]!;
    return { key, lon: inside(lon + 2.5 * normal(next)), lat: lat + 2.5 * normal(next) };
  });
}
export const worldDoc = (rows: GeoRow[]): JsonObject => figure('doc-1192-world', 'Ten thousand points on a world map', WORLD_PAGE, [worldMap(), clusterSet('fires', rows, { max_bucket: MAX_BUCKET })]);
export const edgeRowsLost = (rows: GeoRow[], bucket: number): number => rows.filter((r) => (180 - Math.abs(r.lon)) * U_PER_DEGREE * 2 ** bucket <= 1).length;

export const TOWN_A: Xy = [100, 100];
export const TOWN_B: Xy = [101, 100];
const scattered = (prefix: string, count: number, [x, y]: Xy): PlaneRow[] =>
  Array.from({ length: count }, (_, i) => ({ key: keyOf(prefix, i), x: x + 0.004 * Math.cos(2.399963 * i), y: y + 0.004 * Math.sin(2.399963 * i) }));
export const splitRows = (): PlaneRow[] => [...scattered('a', 120, TOWN_A), ...scattered('b', 80, TOWN_B)];
export const splitDoc = (rows: PlaneRow[]): JsonObject => figure('doc-1192-split', 'Two towns that split', [400, 200], [clusterSet('fires', rows, { max_bucket: MAX_BUCKET })]);

export const SPOT: Xy = [200, 100];
export const FAN_BUCKET = 6;
export const fanRows = (): PlaneRow[] => Array.from({ length: 12 }, (_, i) => ({ key: keyOf('s', i), x: SPOT[0], y: SPOT[1] }));
export const fanDoc = (rows: PlaneRow[]): JsonObject => figure('doc-1192-fan', 'Twelve rows at one spot', [400, 200], [clusterSet('fires', rows, { max_bucket: FAN_BUCKET })]);

export const h3Doc = (rows: GeoRow[], resolution: number): JsonObject => figure('doc-1192-h3', 'Points in H3 cells', WORLD_PAGE, [
  worldMap(), ramp('per_area'), hexSet('cells', rows, { grid: { h3: { resolution } }, value: 'count', per_area: true }, 'per_area'),
]);

export const SIGMA_KM = 10;
export const HEAT_PAGE: Xy = [800, 600];
export const fromKm = (x: number, y: number): LonLat => [(x - HEAT_PAGE[0] / 2) / R_KM / RAD, -(y - HEAT_PAGE[1] / 2) / R_KM / RAD];
export const heatDoc = (id: string, rows: GeoRow[]): JsonObject => figure(id, 'Heat in rows per square kilometre', HEAT_PAGE, [
  projection(1, [HEAT_PAGE[0] / 2, HEAT_PAGE[1] / 2, 0]), ramp('density'), heatSet('heat', rows, { sigma: { km: SIGMA_KM }, weight: 1 }, 'density'),
]);
export const onePoint = (): GeoRow[] => [{ key: 'only', lon: 0, lat: 0 }];
export const HOT_SPOT: Xy = [600, 250];
export function insideRows(): GeoRow[] {
  const next = seeded(5000);
  const edge = 6 * SIGMA_KM;
  const held = (v: number, size: number): number => Math.max(edge, Math.min(size - edge, v));
  return Array.from({ length: 5000 }, (_, i) => {
    const [x, y] = i % 8 === 0 ? [HOT_SPOT[0] + 20 * normal(next), HOT_SPOT[1] + 20 * normal(next)] : [edge + (HEAT_PAGE[0] - 2 * edge) * next(), edge + (HEAT_PAGE[1] - 2 * edge) * next()];
    const [lon, lat] = fromKm(held(x, HEAT_PAGE[0]), held(y, HEAT_PAGE[1]));
    return { key: keyOf('q', i), lon, lat };
  });
}

export const PANEL = 640;
export const CROWD = 60_000;
export const CROWD_AT: Xy = [80, 80];
export const CROWD_COUNT = 1049;
function crowdRows(): PlaneRow[] {
  const next = seeded(60_000);
  const spots = Array.from({ length: 60 }, (): Xy => [60 + 520 * next(), 60 + 520 * next()]);
  const away = ([x, y]: Xy): boolean => Math.hypot(x - CROWD_AT[0], y - CROWD_AT[1]) > 140 && x > 20 && x < PANEL - 20 && y > 20 && y < PANEL - 20;
  const wander = (i: number): Xy => {
    const [x, y] = spots[i % spots.length]!;
    const at: Xy = [x + 18 * normal(next), y + 18 * normal(next)];
    return away(at) ? at : wander(i + 7);
  };
  return Array.from({ length: CROWD }, (_, i) => { const [x, y] = i < CROWD_COUNT ? CROWD_AT : wander(i); return { key: keyOf('c', i), x, y }; });
}
export const CLUSTERS_PANEL = 0;
export const BINS_PANEL = PANEL;
const HEAT_PANEL = 2 * PANEL;
export function crowdDoc(): JsonObject {
  const rows = crowdRows();
  const moved = (by: number): PlaneRow[] => rows.map((r) => ({ ...r, x: r.x + by }));
  return figure('doc-1192-crowd', 'Sixty thousand rows three ways', [3 * PANEL, PANEL], [
    ramp('per_cell'), ramp('density'),
    heatSet('heat', moved(HEAT_PANEL), { sigma: { px: 12 } }, 'density'), hexSet('bins', moved(BINS_PANEL), { size: { px: 48 }, grid: 'plane', value: 'count' }, 'per_cell'), clusterSet('clusters', moved(CLUSTERS_PANEL)),
    countLabels('cluster_labels', 'clusters'), countLabels('bin_labels', 'bins'),
  ]);
}

export const GLOBE_M = 10;
const GLOBE_FRAME: Xy = [800, 600];
const GLOBE_FOV = 40;
export const radiiAt = (pxPerM: number): number => 1 + GLOBE_FRAME[0] / 2 / Math.tan((GLOBE_FOV / 2) * RAD) / pxPerM / GLOBE_M;
export const unitAt = (lon: number, lat: number): V3 => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];
export interface Eye { lon: number; lat: number; radii: number }
const eyeCam = ({ lon, lat, radii }: Eye): Cam => ({ kind: 'perspective', position: unitAt(lon, lat).map((v) => v * radii * GLOBE_M) as V3, target: [0, 0, 0], fov: GLOBE_FOV, size: GLOBE_FRAME });
export function globeDoc(id: string, title: string, eye: Eye, items: JsonObject[], body = false): JsonObject {
  const sphere: JsonObject = projection(1, [0, 0, 0], { sphere: { radius: GLOBE_M } });
  return doc3(id, title, GLOBE_FRAME, {
    cam: cameraItem(eyeCam(eye)), sky: DAY_SKY, sun: sunItem(3, 50),
    ...(body ? { sea: unlit([0.8, 0.83, 0.86]), body: { kind: 'mark.sphere@1', params: { size: [1.99 * GLOBE_M, 1.99 * GLOBE_M, 1.99 * GLOBE_M] }, at: { pos: [0, 0, 0] }, material: 'sea' } } : {}),
    map: sphere, ...Object.fromEntries(items.map((item) => [String(item['id']), item])),
  }, { requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } } });
}
export const FACE_ROWS = 500;
export const faceRows = (): GeoRow[] => ([['e', 0], ['w', 180]] as [string, number][]).flatMap(([prefix, lon]) =>
  Array.from({ length: FACE_ROWS }, (_, i) => ({ key: keyOf(prefix, i), lon, lat: -2 + (4 * i) / (FACE_ROWS - 1) })));

export const PICTURE_PAGE: Xy = [1280, 640];
const PICTURE_U_PER_DEGREE = PICTURE_PAGE[0] / 360;
export const VILLAGE: LonLat = [23.7, 38.1];
export const villageAt: Xy = [PICTURE_PAGE[0] / 2 + VILLAGE[0] * PICTURE_U_PER_DEGREE, PICTURE_PAGE[1] / 2 - VILLAGE[1] * PICTURE_U_PER_DEGREE];
export function fireRows(): GeoRow[] {
  const next = seeded(19200);
  const belts = Array.from({ length: 90 }, () => ({ lon: 340 * next() - 170, lat: 45 * normal(next) * 0.55, wide: 1 + 6 * next(), tall: 0.6 + 2.5 * next(), share: next() ** 2 }));
  const total = belts.reduce((sum, b) => sum + b.share, 0);
  const pickBelt = (): (typeof belts)[number] => { let at = next() * total; return belts.find((b) => (at -= b.share) <= 0) ?? belts[0]!; };
  return Array.from({ length: CROWD }, (_, i): GeoRow => {
    const key = keyOf('f', i);
    if (i < 12) return { key, lon: VILLAGE[0] + (1 + (i % 4) - 2.5) * 0.9, lat: VILLAGE[1] + (Math.floor(i / 4) - 1) * 0.9 };
    const draw = (): LonLat => { const b = pickBelt(); return [b.lon + b.wide * normal(next), b.lat + b.tall * normal(next)]; };
    let [lon, lat] = draw();
    while (Math.hypot(lon - VILLAGE[0], lat - VILLAGE[1]) < 9 || Math.abs(lon) > 179.5 || Math.abs(lat) > 72) [lon, lat] = draw();
    return { key, lon, lat };
  });
}
export const pictureMap = (): JsonObject => projection(PICTURE_PAGE[0] / (2 * Math.PI * R_KM), [PICTURE_PAGE[0] / 2, PICTURE_PAGE[1] / 2, 0]);
