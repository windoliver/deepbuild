import { cameraItem, doc3, sunItem, DAY_SKY, type Cam } from '../506/helpers.ts';
import { R_KM, type LonLat, type Xy } from './closed-forms.ts';
import { GHOST, REALM_BORDERS, figure, land, projection, realms, route, shapesAsset, withId, type JsonObject, type JsonValue, type Regions } from './helpers.ts';

export const perDegree = (u: number): number => u / (R_KM * Math.PI / 180);

export const ROUTE: [LonLat, LonLat] = [[-10, 60], [10, 60]];
export const ROUTE_SCALE = 0.1;
export const ROUTE_AT: Xy = [300, 800];
export const routeDoc = (): JsonObject => withId('doc-898-route', figure('A route over the north', [600, 300], [projection({ kind: 'equirectangular', center: [0, 0], scale: ROUTE_SCALE, at: ROUTE_AT }), route('route', ROUTE)]));

export const SQUARE_U = 32;
export const SQUARES_PAGE: Xy = [96, 64];
const SQUARES_AT: Xy = [16.3, 48.2];
export const squareAt = ([lon, lat]: LonLat): Xy => [SQUARES_AT[0] + SQUARE_U * lon, SQUARES_AT[1] - SQUARE_U * lat];
export const squaresDoc = (sha: string, o: Regions = {}): JsonObject =>
  withId('doc-898-squares', figure('Two squares that share an edge', SQUARES_PAGE, [projection({ kind: 'equirectangular', center: [0, 0], scale: perDegree(SQUARE_U), at: SQUARES_AT }), realms(), land(o)], shapesAsset(sha)));

export const CELL_U = 40;
export const GRID_PAGE: Xy = [160, 160];
const GRID_AT: Xy = [20, 140];
export const gridAt = ([lon, lat]: LonLat): Xy => [GRID_AT[0] + CELL_U * lon, GRID_AT[1] - CELL_U * lat];
export const gridItems = (o: Regions = {}): JsonObject[] => [projection({ kind: 'equirectangular', center: [0, 0], scale: perDegree(CELL_U), at: GRID_AT }), realms(), land({ borders: REALM_BORDERS, ghost: GHOST, ...o })];
export const gridDoc = (sha: string, o: Regions = {}): JsonObject => withId('doc-898-grid', figure('Nine provinces', GRID_PAGE, gridItems(o), shapesAsset(sha)));

export const SPAN_S = 2;
export const yearsPassing: JsonObject = {
  transport: { span: `${SPAN_S}s`, frame_rate: [60, 1] },
  channels: { years: { target: 'items/land/params/transforms/0/periods/at', type: 'f32', keys: { k0: { t: '0s', value: 1, interp: 'linear' }, k1: { t: `${SPAN_S}s`, value: 3, interp: 'linear' } } } },
};

export function globe(title: string, cam: Cam, placement: JsonValue, items: Record<string, JsonObject>, assets: JsonObject = {}): JsonObject {
  const map = projection({ kind: 'equirectangular', center: [0, 0], scale: 1, at: [0, 0], placement });
  return doc3(title.toLowerCase().replaceAll(' ', '-'), title, cam.size, { cam: cameraItem(cam), sky: DAY_SKY, sun: sunItem(3, 50), map, ...items }, {
    requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } }, ...assets,
  });
}
