import type { JsonObject, JsonValue } from './helpers.ts';
import { R_KM, type LonLat } from './shapes.ts';

export type Xy = [number, number];

const closed = (ring: LonLat[]): LonLat[] => [...ring, ring[0]!];
export const lineString = (points: LonLat[]): JsonObject => ({ type: 'LineString', coordinates: points as JsonValue });
export const multiLineString = (...parts: LonLat[][]): JsonObject => ({ type: 'MultiLineString', coordinates: parts as JsonValue });
export const polygon = (...rings: LonLat[][]): JsonObject => ({ type: 'Polygon', coordinates: rings.map(closed) as JsonValue });
export const feature = (properties: JsonObject, geometry: JsonObject): JsonObject => ({ type: 'Feature', properties, geometry });
export const geojson = (features: JsonObject[]): Buffer => Buffer.from(JSON.stringify({ type: 'FeatureCollection', features }));

export interface Road { ref: string; name: string; lanes: number; width: number; paved: boolean; parts: LonLat[][]; multi: boolean }
export const ROADS: Road[] = [
  { ref: 'A1', name: 'Old Mill Lane', lanes: 2, width: 6.5, paved: true, parts: [[[0, 0], [1, 0.5], [2, 0.25]]], multi: false },
  { ref: 'B2', name: 'Ferry Way', lanes: 1, width: 3.25, paved: false, parts: [[[3, 0], [3, 1]], [[4, 0], [4.5, 1], [5, 1]]], multi: true },
  { ref: 'C3', name: 'Ridge Track', lanes: 4, width: 12.75, paved: true, parts: [[[6, 0], [7, 1]]], multi: false },
];
const roadFeature = ({ parts, multi, ...properties }: Road): JsonObject => feature(properties, multi ? multiLineString(...parts) : lineString(parts[0]!));
export const threeRoads = (): Buffer => geojson(ROADS.map(roadFeature));
export const withDot = (): Buffer => geojson([...ROADS.map(roadFeature), feature({ ref: 'Dot', name: 'Dot', lanes: 1, width: 1, paved: false }, lineString([[8, 0]]))]);
export const withStall = (): Buffer => geojson([...ROADS.map(roadFeature), feature({ ref: 'Stall', name: 'Stall', lanes: 1, width: 1, paved: false }, lineString([[9, 0], [9.5, 0.5], [9.5, 0.5], [10, 1]]))]);

export const JUNCTION: LonLat = [10.5, 50.25];
export const NORTH_ROAD: LonLat[] = [[10.00000003, 50.00000004], [10.2, 50.1], JUNCTION];
export const EAST_ROAD: LonLat[] = [JUNCTION, [10.8, 50.3], [11.00000007, 50.60000002]];
export const meetingRoads = (): Buffer => geojson([
  feature({ name: 'North Road' }, lineString(NORTH_ROAD)),
  feature({ name: 'East Road' }, lineString(EAST_ROAD)),
]);

export const SILK: LonLat[] = [[80, 30], [105, 45], [130, 35]];
export const silkRoad = (): Buffer => geojson([feature({ name: 'Silk' }, lineString(SILK))]);

export const SEAM: LonLat[] = [[179, -1], [-179, -1], [-179, 1], [179, 1]];
export const SEAM_AREA_KM2 = 49_455;
export const seamBox = (): Buffer => geojson([feature({ name: 'Seam' }, polygon(SEAM))]);
export const RINGED_OUTER: LonLat[] = [[178, -2], [-178, -2], [-178, 2], [178, 2]];
export const RINGED_HOLE: LonLat[] = [[178.5, -0.5], [178.5, 0.5], [179.5, 0.5], [179.5, -0.5]];
export const ringedBox = (): Buffer => geojson([feature({ name: 'Ringed' }, polygon(RINGED_OUTER, RINGED_HOLE))]);

export const COIL: LonLat[] = [
  [-170, 0], [-100, 0], [-30, 0], [40, 0], [110, 0], [170, 0], [-100, 2], [170, 4], [110, 6], [40, 6], [-30, 6], [-100, 6], [-170, 6],
];
export const coiled = (): Buffer => geojson([
  feature({ name: 'Plain' }, polygon([[10, 10], [11, 10], [11, 11], [10, 11]])),
  feature({ name: 'Coil' }, polygon(COIL)),
]);

export const LOOK: JsonObject = { light: { ground: [255, 255, 255], ink: [0, 0, 0], muted: [120, 120, 120], term_blue: [40, 90, 200] } };
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the geo lines acceptance tests.' };
const KM_PER_DEGREE = (R_KM * Math.PI) / 180;

export const PAGE: Xy = [960, 600];
export const AT: Xy = [480, 300];
export const ALBERS = { kind: 'albers', center: [105, 36] as LonLat, parallels: [25, 47] as [number, number], scale: 0.1 };
const PROJECTIONS: Record<'albers' | 'equirectangular', JsonObject> = {
  albers: { kind: 'albers', center: ALBERS.center, parallels: ALBERS.parallels, scale: ALBERS.scale },
  equirectangular: { kind: 'equirectangular', center: ALBERS.center, scale: ALBERS.scale },
};

function document(id: string, size: Xy, items: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: id, description: `${id}, a geo lines acceptance fixture.`, size: [...size],
    requires: { modules: { geo: '^1' } }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, ...extra,
    items: Object.fromEntries(items.map((item, i) => [String(item['id']), { layer: 'main', order: `a${String(i).padStart(3, '0')}`, ...item }])),
  };
}
const projectionItem = (params: JsonObject, at: Xy): JsonObject => ({ id: 'map', kind: 'projection@1', name: 'Map', params, at: { pos: [...at, 0] } });
const f64Column = (values: number[]): JsonObject => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => bytes.writeDoubleLE(v, i * 8));
  return { dtype: 'f64', len: values.length, data: bytes.toString('base64') };
};
const placed: JsonObject = { lon: 'lon', lat: 'lat', scale: 'geo' };
export function pathItem(id: string, points: LonLat[]): JsonObject {
  return {
    id, kind: 'marks@1', name: id, params: {
      mark: 'path', n: points.length, key: 'stop',
      columns: { stop: { dtype: 'str', len: points.length, data: points.map((_, i) => `stop-${i + 1}`) }, lon: f64Column(points.map((p) => p[0])), lat: f64Column(points.map((p) => p[1])) },
      encode: { x: placed, y: placed }, paint: { stroke: { role: 'ink', width: 2 } },
    },
  };
}
export const lineDoc = (kind: 'albers' | 'equirectangular', points: LonLat[]): JsonObject =>
  document(`doc-geo-line-${kind}`, PAGE, [projectionItem(PROJECTIONS[kind], AT), pathItem('line', points)]);

const SEAM_PAGE: Xy = [320, 200];
export function datelineDoc(sha: string): JsonObject {
  return document('doc-geo-dateline-box', SEAM_PAGE, [
    projectionItem({ kind: 'equirectangular', center: [180, 0], scale: 40 / KM_PER_DEGREE }, [SEAM_PAGE[0] / 2, SEAM_PAGE[1] / 2]),
    { id: 'fills', kind: 'scale@1', name: 'Fills', params: { type: 'ordinal', domain: ['Seam'], range: ['term_blue'] } },
    {
      id: 'land', kind: 'marks@1', name: 'Land', params: {
        mark: 'regions', shapes: 'land_shapes', columns: { name: { from: 'land_shapes', column: 'name' } },
        transforms: [{ periods: { by: 'period', at: 2000, mix: 'hold' } }], encode: { role: { column: 'name', scale: 'fills' } },
        borders: [{ by: 'name', paint: { stroke: { role: 'ink', width: 2 } } }],
      },
    },
  ], { assets: { land_shapes: { sha256: sha, license: LICENSE } } });
}
