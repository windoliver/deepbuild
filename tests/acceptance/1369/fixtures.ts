import { doc3, DAY_SKY, sunItem } from '../506/helpers.ts';
import { figure, projection, withId, type Projection } from '../898/helpers.ts';
import { FRAME, HEIGHT_M, R_KM, WIDER_FOV, deg, mercatorY, rad, type Albers, type LonLat, type Xy } from './closed-forms.ts';
import type { JsonObject } from './helpers.ts';

const MODULES: JsonObject = { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } };

export const mark = (id: string, params: JsonObject, extra: JsonObject = {}): JsonObject => ({ id, kind: 'marks@1', name: id, ...extra, params });
export const scaleBar = (id: string, at: Xy, max: number): JsonObject => mark(id, { mark: 'scale_bar', at: [...at], max, unit: 'km', divisions: 4 });
export const groundBar = (id: string, at: LonLat, km: number, bearing: number): JsonObject => mark(id, { mark: 'ground_bar', at: [...at], km, bearing });
export const north = (id: string, at: LonLat, kind: 'true' | 'grid'): JsonObject => mark(id, { mark: 'north', at: [...at], kind });
export const graticule = (id: string, every: number | 'auto'): JsonObject => mark(id, { mark: 'graticule', every, labels: 'edge', paint: { stroke: { role: 'muted', width: 1 } } });
export const locator = (id: string, main: string, maxKm: number): JsonObject => mark(id, { mark: 'locator', main, max_km: maxKm }, { parent: 'overview' });

export const MERCATOR_SCALE = 1.5;
export const MERCATOR_PAGE: Xy = [400, 200];
export const BAR_AT: Xy = [200, 100];
const mercator = (at: Xy): Projection => ({ kind: 'mercator', center: [0, 0], scale: MERCATOR_SCALE, at });
export const equatorDoc = (): JsonObject => withId('doc-1369-equator', figure('A Mercator page on the equator', MERCATOR_PAGE, [projection(mercator(BAR_AT)), scaleBar('bar-equator', BAR_AT, 180)]));
export const north60Doc = (): JsonObject =>
  withId('doc-1369-north60', figure('A Mercator page at 60°N', MERCATOR_PAGE, [projection(mercator([BAR_AT[0], BAR_AT[1] + MERCATOR_SCALE * mercatorY(60)])), scaleBar('bar-60n', BAR_AT, 360)]));

export const GRID_ALBERS: Albers = { center: [110, 30], parallels: [25, 47] };
export const GRID_SCALE = 0.5;
export const GRID_PAGE: Xy = [1016, 1372];
export const GRID_AT: Xy = [508, 706];
const gridProjection = (): JsonObject => projection({ kind: 'albers', center: GRID_ALBERS.center, parallels: GRID_ALBERS.parallels, scale: GRID_SCALE, at: GRID_AT });
export const albersGridDoc = (): JsonObject => withId('doc-1369-albers-grid', figure('An Albers graticule over 100–120°E, 20–40°N', GRID_PAGE, [gridProjection(), graticule('grat', 5)]));
export const flatDoc = (): JsonObject =>
  withId('doc-1369-flat', figure('Map furniture on a flat map', GRID_PAGE, [gridProjection(), graticule('grat', 5), scaleBar('bar', [160, 1300], 180), north('arrow', [110, 30], 'true')]));

export interface Cam { position?: [number, number, number]; target: [number, number, number]; orbit?: JsonObject }
const camera = (c: Cam): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', target: [...c.target], ...(c.position ? { position: [...c.position] } : {}), ...(c.orbit ? { orbit: c.orbit } : {}), fov: WIDER_FOV, near: 1, far: 20_000 } });
export const NADIR: Cam = { position: [0, HEIGHT_M, 0], target: [0, 0, 0] };
export const TILT = 45;
export const TILTED: Cam = { target: [0, 0, -HEIGHT_M * Math.tan(rad(TILT))], orbit: { azimuth: 0, elevation: 90 - TILT, distance: HEIGHT_M / Math.cos(rad(TILT)) } };
export const HEADING = 30;
const NUDGE_M = 0.001;
export const headed = (heading: number): Cam => ({ position: [0, HEIGHT_M, 0], target: [NUDGE_M * Math.sin(rad(heading)), 0, -NUDGE_M * Math.cos(rad(heading))] });
export const ORBIT_S = 10;
export const ORBIT_ELEVATION = 88;
export const ORBITING: Cam = { target: [0, 0, 0], orbit: { azimuth: 0, elevation: ORBIT_ELEVATION, distance: HEIGHT_M } };

const groundProjection = (params: JsonObject): JsonObject => ({ kind: 'projection@1', params: { ...params, placement: 'plane' }, at: { pos: [0, 0, 0] } });
const EQUATOR_GROUND: JsonObject = { kind: 'equirectangular', center: [0, 0], scale: 1000 };
const overview: Record<string, JsonObject> = {
  'overview-cam': { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 8000, 0], target: [0, 0, 0], view_width: 12_000, near: 1, far: 20_000 } },
  overview: { kind: 'overlay.view@1', params: { camera: 'overview-cam', include: ['ground'], size: [0.3, 0.3], border: 'ink' } },
};
const scene = (id: string, title: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject =>
  doc3(`doc-1369-${id}`, title, [...FRAME] as Xy, { sky: DAY_SKY, sun: sunItem(3, 50), ...items }, { requires: MODULES, ...extra });
const withoutId = ({ id: _id, ...rest }: JsonObject): JsonObject => rest;

export const kmNorth = (metres: number): number => deg(metres / 1000 / R_KM);
export const CENTRE_OF_TILTED: LonLat = [0, kmNorth(HEIGHT_M * Math.tan(rad(TILT)))];
export const CENTRE_PX: Xy = [FRAME[0] / 2, FRAME[1] / 2];

export const nadirDoc = (): JsonObject => scene('nadir', 'A camera straight down at 1,000 m', { cam: camera(NADIR), map: groundProjection(EQUATOR_GROUND), bar: withoutId(scaleBar('bar', CENTRE_PX, 300)) });
export const tiltedDoc = (): JsonObject => scene('tilted', 'A camera tilted 45° from nadir', {
  cam: camera(TILTED), map: groundProjection(EQUATOR_GROUND), bar: withoutId(scaleBar('bar', CENTRE_PX, 300)),
  ground: withoutId(groundBar('ground', CENTRE_OF_TILTED, 0.2, 90)), ...overview, grat: withoutId(graticule('grat', 'auto')), loc: withoutId(locator('loc', 'cam', 10)),
}, { collections: { ground: { members: ['grat', 'loc'] } } });

export const NORTH_ALBERS: Albers = { center: [105, 36], parallels: [25, 47] };
export const ARROW_LONS = [115, 95, 105] as const;
export const albersNorthDoc = (heading: number): JsonObject => scene(`albers-north-${heading}`, `True and grid north at a heading of ${heading}°`, {
  cam: camera(headed(heading)), map: groundProjection({ kind: 'albers', center: NORTH_ALBERS.center, parallels: NORTH_ALBERS.parallels, scale: 1 }),
  ...Object.fromEntries(ARROW_LONS.flatMap((lon) => [[`arrow-${lon}`, withoutId(north(`arrow-${lon}`, [lon, 36], 'true'))], [`grid-${lon}`, withoutId(north(`grid-${lon}`, [lon, 36], 'grid'))]])),
});

export const orbitDoc = (): JsonObject => scene('orbit', 'A 10 s orbit over the map', {
  cam: camera(ORBITING), map: groundProjection(EQUATOR_GROUND), bar: withoutId(scaleBar('bar', CENTRE_PX, 300)),
  ground: withoutId(groundBar('ground', [0, 0], 0.2, 90)), arrow: withoutId(north('arrow', [0, 0], 'true')), ...overview,
  grat: withoutId(graticule('grat', 'auto')), loc: withoutId(locator('loc', 'cam', 10)),
}, {
  collections: { ground: { members: ['grat', 'loc'] } },
  transport: { span: `${ORBIT_S}s` },
  channels: { orbit: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: `${ORBIT_S}s`, value: 360, interp: 'linear' } } } },
});
