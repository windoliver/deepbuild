import { PLAIN_LOOK } from '../424/helpers.ts';
import { DAY_SKY, ROLES as INSET_ROLES, sunItem, type Cam } from '../506/helpers.ts';
import { hexRgb, outputOf, runImport, sha256, type JsonObject, type JsonValue, type Planted, type Rgb } from './helpers.ts';

export type LonLat = [number, number];
const R_KM = 6371.0088;
export const KM_PER_DEGREE = (R_KM * Math.PI) / 180;

const SHORT = 3, LONG = 4, DOUBLE = 12, ASCII = 2;
const TYPE_SIZE: Record<number, number> = { [SHORT]: 2, [LONG]: 4, [DOUBLE]: 8, [ASCII]: 1 };
type Affine = [number, number, number, number, number, number];
type Georef = { west: number; north: number; step: number } | { affine: Affine };
interface TiffSpec { width: number; height: number; dtype: 'u8' | 'f32'; values: ArrayLike<number>; georef: Georef; nodata?: number; metadata?: string }

function geotiff(o: TiffSpec): Buffer {
  const shorts = (v: number[]): Buffer => { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeUInt16LE(x, 2 * i)); return b; };
  const longs = (v: number[]): Buffer => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32LE(x, 4 * i)); return b; };
  const doubles = (v: number[]): Buffer => { const b = Buffer.alloc(8 * v.length); v.forEach((x, i) => b.writeDoubleLE(x, 8 * i)); return b; };
  const ascii = (s: string): Buffer => Buffer.from(`${s}\0`, 'latin1');
  const bits = o.dtype === 'u8' ? 8 : 32;
  const pixels = Buffer.alloc((bits / 8) * o.width * o.height);
  if (o.dtype === 'u8') for (let k = 0; k < pixels.length; k++) pixels[k] = o.values[k]!;
  else for (let k = 0; k < o.width * o.height; k++) pixels.writeFloatLE(o.values[k]!, 4 * k);
  const georef: [number, number, number, Buffer][] = 'affine' in o.georef
    ? [[34264, DOUBLE, 16, doubles([o.georef.affine[0], o.georef.affine[1], 0, o.georef.affine[2], o.georef.affine[3], o.georef.affine[4], 0, o.georef.affine[5], 0, 0, 0, 0, 0, 0, 0, 1])]]
    : [[33550, DOUBLE, 3, doubles([o.georef.step, o.georef.step, 0])], [33922, DOUBLE, 6, doubles([0, 0, 0, o.georef.west, o.georef.north, 0])]];
  const tags: [number, number, number, Buffer][] = [
    [256, LONG, 1, longs([o.width])], [257, LONG, 1, longs([o.height])], [258, SHORT, 1, shorts([bits])], [259, SHORT, 1, shorts([1])],
    [262, SHORT, 1, shorts([1])], [273, LONG, 1, longs([0])], [277, SHORT, 1, shorts([1])], [278, LONG, 1, longs([o.height])],
    [279, LONG, 1, longs([pixels.length])], [284, SHORT, 1, shorts([1])], [339, SHORT, 1, shorts([o.dtype === 'u8' ? 1 : 3])],
    ...georef, [34735, SHORT, 16, shorts([1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326])],
    ...(o.metadata === undefined ? [] : [[42112, ASCII, ascii(o.metadata).length, ascii(o.metadata)] as [number, number, number, Buffer]]),
    ...(o.nodata === undefined ? [] : [[42113, ASCII, ascii(String(o.nodata)).length, ascii(String(o.nodata))] as [number, number, number, Buffer]]),
  ];
  const ifdAt = 8;
  let tail = ifdAt + 2 + 12 * tags.length + 4;
  const outOfLine: [number, Buffer][] = [];
  const placed = tags.map(([tag, type, count, value]) => {
    const fits = TYPE_SIZE[type]! * count <= 4;
    let offset = 0;
    if (!fits) {
      tail += tail % 2;
      offset = tail;
      outOfLine.push([offset, value]);
      tail += value.length;
    }
    return { tag, type, count, value, fits, offset };
  });
  const pixelsAt = tail + (tail % 8 === 0 ? 0 : 8 - (tail % 8));
  const ifd = Buffer.alloc(2 + 12 * tags.length + 4);
  ifd.writeUInt16LE(tags.length, 0);
  placed.forEach(({ tag, type, count, value, fits, offset }, k) => {
    const e = 2 + 12 * k;
    ifd.writeUInt16LE(tag, e);
    ifd.writeUInt16LE(type, e + 2);
    ifd.writeUInt32LE(count, e + 4);
    if (tag === 273) ifd.writeUInt32LE(pixelsAt, e + 8);
    else if (fits) value.copy(ifd, e + 8);
    else ifd.writeUInt32LE(offset, e + 8);
  });
  const file = Buffer.alloc(pixelsAt + pixels.length);
  file.write('II', 0, 'latin1');
  file.writeUInt16LE(42, 2);
  file.writeUInt32LE(ifdAt, 4);
  ifd.copy(file, ifdAt);
  for (const [offset, value] of outOfLine) value.copy(file, offset);
  pixels.copy(file, pixelsAt);
  return file;
}

export const COVER = { width: 3, height: 4, west: -0.015, north: 0.02, step: 0.01, nodata: 255, mask: [1, 1] as [number, number] } as const;
export const CLASSES: (number | null)[][] = [[1, 3, 2], [4, null, 1], [2, 4, 3], [3, 1, 4]];
export const UNIT = 'class';
export const CRS = 'EPSG:4326';
export const SCALE_METADATA = '<GDALMetadata><Item name="SCALE" sample="0" role="scale">0.1</Item><Item name="OFFSET" sample="0" role="offset">0</Item></GDALMetadata>';
export const coverTiff = (metadata?: string): Buffer => geotiff({
  width: COVER.width, height: COVER.height, dtype: 'u8', values: CLASSES.flat().map((v) => v ?? COVER.nodata),
  georef: { west: COVER.west, north: COVER.north, step: COVER.step }, nodata: COVER.nodata, ...(metadata === undefined ? {} : { metadata }),
});
export const cellCenter = (col: number, row: number): LonLat => [COVER.west + (col + 0.5) * COVER.step, COVER.north - (row + 0.5) * COVER.step];
export const insideCover = ([lon, lat]: LonLat): boolean =>
  lon > COVER.west && lon < COVER.west + COVER.width * COVER.step && lat < COVER.north && lat > COVER.north - COVER.height * COVER.step;
interface Import { params: JsonObject; inputs: JsonObject }
export const dataImport = (tiff: Buffer, params: JsonObject = {}, inputs: JsonObject = {}): Import => ({
  params: { from: 'geotiff', role: 'data', file: sha256(tiff), unit: UNIT, ...params },
  inputs: { file: [tiff.toString('base64')], ...inputs },
});

export function importCover(planted?: Planted): Buffer {
  const { params, inputs } = dataImport(coverTiff());
  return outputOf(runImport(params, inputs, planted), 'grid', `the 3 × 4 land-cover GeoTIFF${planted ? ` with ${planted}` : ''}`);
}

export const ROLE_HEX: Record<string, string> ={ c1: '#e69f00', c2: '#56b4e9', c3: '#009e73', c4: '#cc79a7', nodata: '#3c3c3c' };
const CLASS_ROLES = ['c1', 'c2', 'c3', 'c4'];
export const roleOf = (value: number): string => CLASS_ROLES[value - 1]!;
export const GROUND: Rgb = [255, 255, 255];
export const LOOK2D: JsonObject = { light: { ground: [...GROUND], ink: [0, 0, 0], muted: [90, 90, 90], ...Object.fromEntries(Object.entries(ROLE_HEX).map(([r, h]) => [r, hexRgb(h)])) } };
export function look3d(): JsonObject {
  const palette: JsonObject = { ...(PLAIN_LOOK['palette'] as JsonObject) };
  const roles: JsonObject = { ...(PLAIN_LOOK['roles'] as JsonObject) };
  for (const [role, h] of Object.entries({ ...INSET_ROLES, ...ROLE_HEX })) { palette[`c-${role}`] = h; roles[role] = `c-${role}`; }
  return { ...(PLAIN_LOOK as JsonObject), id: 'look-1371', description: 'The plain physical look with the #1371 class roles.', palette, roles, exposure: -Math.log2(1.2) };
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the acceptance tests at test time.' };
const GRID_ASSET = 'cover_grid';
const gridAsset = (sha: string): JsonObject => ({ [GRID_ASSET]: { sha256: sha, license: LICENSE } });
const classesScale = (at?: [number, number]): JsonObject => ({
  id: 'cls', kind: 'scale@1', name: 'Cover classes',
  params: { type: 'classes', breaks: [1.5, 2.5, 3.5], closed: 'left', roles: [...CLASS_ROLES], missing: { role: 'nodata', label: 'No data' } },
  ...(at ? { at: { pos: [...at, 0] } } : {}),
});
const gridSet = (): JsonObject => ({ id: 'cover', kind: 'marks@1', name: 'Land cover', params: { mark: 'grid', asset: GRID_ASSET, scale: 'cls' } });
const projection = (center: LonLat, uPerKm: number, at: [number, number, number], placement: JsonValue = 'plane'): JsonObject =>
  ({ id: 'map', kind: 'projection@1', name: 'Map', params: { kind: 'equirectangular', center: [...center], scale: uPerKm, placement }, at: { pos: [...at] } });

const order = (i: number): string => `a${String(i).padStart(4, '0')}`;
export function figure(id: string, title: string, size: [number, number], items: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'figure', title, description: `${title}, a fixture the acceptance tests draw and judge.`, size: [...size],
    requires: { modules: { geo: '^1' } }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, ...extra,
    items: Object.fromEntries(items.map((item, i) => [String(item['id']), { layer: 'main', order: order(i), ...item }])),
  };
}
export const without = (doc: JsonObject, id: string): JsonObject => {
  const items = { ...(doc['items'] as JsonObject) };
  delete items[id];
  return { ...doc, items };
};

const PAGE: [number, number] = [160, 120];
export const U_PER_DEGREE = 2000;
const MAP_AT: [number, number] = [50, 60];
const KEY_AT: [number, number] = [100, 20];
export const toPage = ([lon, lat]: LonLat): [number, number] => [MAP_AT[0] + U_PER_DEGREE * lon, MAP_AT[1] - U_PER_DEGREE * lat];
export const coverFigure = (sha: string): JsonObject => figure('doc-1371-cover', 'A land-cover grid with a hole', PAGE, [
  projection([0, 0], U_PER_DEGREE / KM_PER_DEGREE, [...MAP_AT, 0]), classesScale(KEY_AT), gridSet(),
], { assets: gridAsset(sha) });

export const TURNED = { width: 100, height: 80, step: 0.01, degrees: 2, west: -0.5, north: 0.4 } as const;
export function turnedAffine(): Affine {
  const t = (TURNED.degrees * Math.PI) / 180;
  return [TURNED.step * Math.cos(t), TURNED.step * Math.sin(t), TURNED.west, TURNED.step * Math.sin(t), -TURNED.step * Math.cos(t), TURNED.north];
}
export const turnedTiff = (): Buffer => geotiff({ width: TURNED.width, height: TURNED.height, dtype: 'u8', values: new Uint8Array(TURNED.width * TURNED.height).fill(1), georef: { affine: turnedAffine() } });
const OUT_CELL = 1.11;
export interface OutGrid { origin: [number, number]; cell: number; size: [number, number] }
export function turnedOutGrid(): OutGrid {
  const [a, b, c, d, e, f] = turnedAffine();
  const corners = [[0, 0], [TURNED.width, 0], [0, TURNED.height], [TURNED.width, TURNED.height]].map(([i, j]) => [(a * i! + b * j! + c) * KM_PER_DEGREE, -(d * i! + e * j! + f) * KM_PER_DEGREE]);
  const lo = [0, 1].map((k) => Math.min(...corners.map((p) => p[k]!)) - 2 * OUT_CELL);
  const hi = [0, 1].map((k) => Math.max(...corners.map((p) => p[k]!)) + 2 * OUT_CELL);
  return { origin: [lo[0]! + 0.0371, lo[1]! + 0.0529], cell: OUT_CELL, size: [Math.ceil((hi[0]! - lo[0]!) / OUT_CELL), Math.ceil((hi[1]! - lo[1]!) / OUT_CELL)] };
}
const turnedDocument = (): Buffer => Buffer.from(JSON.stringify(figure('doc-1371-turned', 'A map to reproject onto', [100, 100], [projection([0, 0], 1, [0, 0, 0])])));
export const reprojectImport = (tiff: Buffer, out: OutGrid): Import =>
  dataImport(tiff, { projection: 'map', grid: { origin: [...out.origin], cell: out.cell, size: [...out.size] } }, { document: [turnedDocument().toString('base64')] });

export const BIG = { side: 4096, step: 0.01 } as const;
export function bigTiff(): Buffer {
  const n = BIG.side;
  const values = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) values[j * n + i] = (i * 7 + j * 13) % 997 === 0 ? COVER.nodata : (((i >> 5) + (j >> 5)) % 4) + 1;
  const half = (n * BIG.step) / 2;
  return geotiff({ width: n, height: n, dtype: 'u8', values, georef: { west: -half, north: half, step: BIG.step }, nodata: COVER.nodata });
}
export const BIG_PAGE: [number, number] = [1280, 800];
export const bigFigure = (sha: string): JsonObject => figure('doc-1371-big', 'A 4,096 by 4,096 land-cover grid', BIG_PAGE, [
  projection([0, 0], 200 / KM_PER_DEGREE, [BIG_PAGE[0] / 2, BIG_PAGE[1] / 2, 0]), classesScale([1150, 20]), gridSet(),
], { assets: gridAsset(sha), budget: { class: 'data_view' } });

const M_PER_KM = 100;
export const onPlate = ([lon, lat]: LonLat): [number, number] => [lon * KM_PER_DEGREE * M_PER_KM, -lat * KM_PER_DEGREE * M_PER_KM];
export const coneHeight = (x: number, z: number): number => 0.4 * Math.max(0, 500 - Math.hypot(x, z));
const CONE: JsonObject = { kind: 'plate@1', params: { terrain: { height: '0.4 * max(0, 500 - length(position))', size: [1000, 1000], spacing: 10, tile: 500, lod_levels: 1 } } };
export const ABOVE: Cam = { kind: 'orthographic', position: [0, 450, 0.5], target: [0, 0, 0], viewWidth: 1000, size: [500, 500] };
export const ASKEW: Cam = { kind: 'perspective', position: [0, 520, 620], target: [0, 60, 0], fov: 40, size: [800, 600] };
const cameraItem = (c: Cam): JsonObject => ({
  kind: 'camera@1',
  params: c.kind === 'perspective'
    ? { projection: 'perspective', position: [...c.position], target: [...c.target], fov: c.fov, near: 0.5, far: 5000 }
    : { projection: 'orthographic', position: [...c.position], target: [...c.target], view_width: c.viewWidth, near: 0.5, far: 5000 },
});
function scene(id: string, title: string, cam: Cam, items: Record<string, JsonObject>, extra: JsonObject = {}, writer = 'agent-a'): JsonObject {
  const all: Record<string, JsonObject> = { cam: cameraItem(cam), sky: DAY_SKY, ...items };
  return {
    format: 1, id, profile: 'scene', title, description: `${title}, a fixture the acceptance tests draw and judge.`, size: [...cam.size], camera: 'cam', seed: 1371,
    transport: { span: '1s' }, requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } },
    layers: { main: { writer, title: 'Main', order: 'a0' } }, ...extra,
    items: Object.fromEntries(Object.entries(all).map(([key, item], k) => [key, { id: key, name: key, order: order(k), layer: 'main', ...item }])),
  };
}
export const drapedScene = (sha: string, o: { sun: number; cam: Cam }): JsonObject => scene(`doc-1371-draped-${o.sun}`, 'A land-cover grid draped on a plate', o.cam, {
  sun: sunItem(3, o.sun), ground: CONE, map: projection([0, 0], M_PER_KM, [0, 0, 0], { plate: { plate: 'ground', scale: M_PER_KM, exaggerate: 1 } }), cls: classesScale(),
  drape: {
    kind: 'inset@1', at: { pos: [0, 0, 0] }, params: {
      size: [800, 800], px_per_unit: 2, content: { cover: { kind: 'marks@1', order: 'a0', role: 'data', params: gridSet()['params']! } },
      project: { onto: 'ground', from: 'down', depth: 'auto', fade: { edge: 0, angle: 75 } },
    },
  },
}, { assets: gridAsset(sha) });

const f64Column = (values: number[]): JsonObject => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => bytes.writeDoubleLE(v, i * 8));
  return { dtype: 'f64', len: values.length, data: bytes.toString('base64') };
};
const strColumn = (values: string[]): JsonObject => ({ dtype: 'str', len: values.length, data: [...values] });
const placed: JsonObject = { lon: 'lon', lat: 'lat', scale: 'geo' };

interface Place { place: string; at: LonLat; people: number }
export const PLACES: Place[] = [
  { place: 'hamlet', at: [-0.02, 0.01], people: 100 }, { place: 'town', at: [0.015, -0.005], people: 1000 }, { place: 'mill', at: [0, 0.02], people: 250 },
  { place: 'ford', at: [-0.01, -0.015], people: Number.NaN }, { place: 'abbey', at: [0.02, 0.015], people: 640 }, { place: 'port', at: [-0.025, -0.02], people: 900 },
];
export const CLAMP = { max: 800, clipped: 2 } as const;
const CLAMP_TEMPLATE = '{clipped} places above {max} people are drawn at {max}';
const SPIKE_KEY = { at: [0.03, -0.025] as LonLat, values: [100, 1000] };
interface Spikes { scale: 'linear' | 'log'; clamp: boolean; key: boolean }
const spikeScale = (type: Spikes['scale']): JsonObject => ({ kind: 'scale@1', params: type === 'linear' ? { type, domain: [0, 1000], range: [0, 50], zero: true } : { type, domain: [1, 1000], range: [0, 50] } });
export function spikeScene(id: string, o: Spikes, writer = 'agent-a'): JsonObject {
  const height: JsonObject = {
    column: 'people', scale: 'spike',
    ...(o.clamp ? { clamp: { max: CLAMP.max, disclose: 'clamp_note' } } : {}),
    ...(o.key ? { key: { at: [...SPIKE_KEY.at], values: [...SPIKE_KEY.values] } } : {}),
  };
  const items: Record<string, JsonObject> = {
    sun: sunItem(3, 45), map: projection([0, 0], M_PER_KM, [0, 0, 0]), spike: spikeScale(o.scale),
    spikes: {
      kind: 'marks@1', params: {
        mark: 'box', n: PLACES.length, key: 'place',
        columns: { place: strColumn(PLACES.map((p) => p.place)), lon: f64Column(PLACES.map((p) => p.at[0])), lat: f64Column(PLACES.map((p) => p.at[1])), people: f64Column(PLACES.map((p) => p.people)) },
        encode: { x: placed, y: placed }, height, paint: { fill: { role: 'c2' } },
      },
    },
    ...(o.clamp ? { clamp_note: { kind: 'overlay.text@1', params: { anchor: 'corner', role: 'caption', template: CLAMP_TEMPLATE, show: true } } } : {}),
  };
  return scene(id, 'A spike map of people per place', ASKEW, items, {}, writer);
}

export const RELIEF = 3;
export function reliefScene(id: string, disclosed: boolean, writer = 'agent-a'): JsonObject {
  const plate: JsonObject = { plate: 'ground', scale: M_PER_KM, exaggerate: disclosed ? { factor: RELIEF, disclose: 'relief_note' } : RELIEF };
  return scene(id, 'A plate drawn three times taller than real', ASKEW, {
    sun: sunItem(3, 45), ground: CONE, map: projection([0, 0], M_PER_KM, [0, 0, 0], { plate }),
    peaks: {
      kind: 'marks@1', params: {
        mark: 'point', n: 2, key: 'peak', columns: { peak: strColumn(['summit', 'shoulder']), lon: f64Column([0, 0.01]), lat: f64Column([0, -0.01]) },
        encode: { x: placed, y: placed }, paint: { fill: { role: 'ink' } },
      },
    },
    ...(disclosed ? { relief_note: { kind: 'overlay.text@1', params: { anchor: 'corner', role: 'caption', template: 'heights drawn {factor}× real', show: true } } } : {}),
  }, {}, writer);
}
