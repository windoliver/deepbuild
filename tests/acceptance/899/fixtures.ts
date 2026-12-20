import { inflateSync } from 'node:zlib';
import { sha256, type JsonObject, type JsonValue, type PeriodFile } from './helpers.ts';
import type { LonLat } from './shapes.ts';

export const R_KM = 6371.0088;
export const KM_PER_DEGREE = (R_KM * Math.PI) / 180;
const rad = (deg: number): number => (deg * Math.PI) / 180;

const closed = (ring: LonLat[]): LonLat[] => [...ring, ring[0]!];
export const polygon = (...rings: LonLat[][]): JsonObject => ({ type: 'Polygon', coordinates: rings.map(closed) as JsonValue });
export const multiPolygon = (...polygons: LonLat[][][]): JsonObject => ({ type: 'MultiPolygon', coordinates: polygons.map((p) => p.map(closed)) as JsonValue });
export const feature = (properties: JsonObject, geometry: JsonObject): JsonObject => ({ type: 'Feature', properties, geometry });
export const geojson = (features: JsonObject[]): Buffer => Buffer.from(JSON.stringify({ type: 'FeatureCollection', features }));

export const HOLM_OUTER: LonLat[] = [[0, 0], [4, 0], [4, 4], [0, 4]];
export const HOLM_HOLE: LonLat[] = [[1, 1], [1, 3], [3, 3], [3, 1]];
export const INLY: LonLat[] = [[1, 1], [3, 1], [3, 3], [1, 3]];
export const TWAIN: LonLat[][] = [[[5, 0], [7, 0], [7, 2], [5, 2]], [[5, 3], [6, 3], [6, 4], [5, 4]]];
export const THREE = [
  { code: 'Holm', name: 'Holm Ring', founded: 1204, share: 0.25, coastal: false, geometry: polygon(HOLM_OUTER, HOLM_HOLE) },
  { code: 'Inly', name: 'Inly Isle', founded: 1350, share: 0.125, coastal: false, geometry: polygon(INLY) },
  { code: 'Twain', name: 'Twain Isles', founded: 1588, share: 0.625, coastal: true, geometry: multiPolygon([TWAIN[0]!], [TWAIN[1]!]) },
];
export const threeRegions = (): Buffer => geojson(THREE.map(({ geometry, ...p }) => feature(p, geometry)));
export const KNOT_CROSSING: LonLat = [11, 21];
export const knotted = (): Buffer => geojson([...THREE.slice(0, 1).map(({ geometry, ...p }) => feature(p, geometry)), feature({ code: 'Knot', name: 'Knot', founded: 1400, share: 0.5, coastal: false }, polygon([[10, 20], [12, 22], [12, 20], [10, 22]]))]);
export const FAR_EAST: LonLat = [181, 5.5];
export const pastTheAntimeridian = (): Buffer => geojson([feature({ code: 'Faro', name: 'Faro', founded: 1500, share: 0.75, coastal: true }, polygon([[179, 5], FAR_EAST, [180, 6], [179, 6]]))]);
export const one = (bytes: Buffer, from = 2000, to = 2010): PeriodFile[] => [{ bytes, from, to }];

export const FOUR = { A: 'Aldmoor', B: 'Brackwater', C: 'Cindervale', D: 'Dunhollow' } as const;
export const TWO_PERIODS = [{ from: 1900, to: 1950 }, { from: 1950, to: 2000 }] as const;
const BRICKS: Record<keyof typeof FOUR, LonLat[]>[] = [
  { A: [[0, 1], [2, 1], [2, 2], [0, 2]], B: [[2, 1], [3, 1], [4, 1], [4, 2], [2, 2]], C: [[0, 0], [3, 0], [3, 1], [2, 1], [0, 1]], D: [[3, 0], [4, 0], [4, 1], [3, 1]] },
  {
    A: [[0, 1], [2, 1], [2, 2], [0, 2]], B: [[2, 1], [2.5, 0.8], [3, 1], [3.5, 1.2], [4, 1], [4, 2], [2, 2]],
    C: [[0, 0], [3, 0], [3.2, 0.5], [3, 1], [2.5, 0.8], [2, 1], [0, 1]], D: [[3, 0], [4, 0], [4, 1], [3.5, 1.2], [3, 1], [3.2, 0.5]],
  },
];
export const UNCHANGED = [{ pair: ['A', 'B'], chain: [[2, 1], [2, 2]] }, { pair: ['A', 'C'], chain: [[0, 1], [2, 1]] }] as { pair: [keyof typeof FOUR, keyof typeof FOUR]; chain: LonLat[] }[];
export const CHANGED_IN_1900: { pair: string; chain: LonLat[] }[] = [
  { pair: 'B|C', chain: [[2, 1], [3, 1]] }, { pair: 'B|D', chain: [[3, 1], [4, 1]] }, { pair: 'C|D', chain: [[3, 0], [3, 1]] },
];
export const twoPeriodFiles = (): PeriodFile[] => TWO_PERIODS.map((span, p) => ({
  ...span, bytes: geojson((Object.keys(FOUR) as (keyof typeof FOUR)[]).map((k) => feature({ id: FOUR[k], name: `${FOUR[k]} Shire` }, polygon(BRICKS[p]![k]!)))),
}));

export const TOPO_SCALE: LonLat = [0.0001, 0.0001];
export const TOPO_TRANSLATE: LonLat = [10, 40];
const TOPO_ARCS: LonLat[][] = [
  [[3000, 0], [3100, 1000], [2950, 2000], [3000, 3000]],
  [[6000, 0], [6050, 1500], [6000, 3000]],
  [[3000, 3000], [0, 3000], [0, 0], [3000, 0]],
  [[3000, 0], [6000, 0]],
  [[6000, 3000], [3000, 3000]],
  [[6000, 0], [9000, 0], [9000, 3000], [6000, 3000]],
];
const TOPO_REGIONS: { arcs: number[]; properties: JsonObject }[] = [
  { arcs: [0, 2], properties: { name: 'Westby', seat: 'Old Ford', rank: 1 } },
  { arcs: [3, 1, 4, ~0], properties: { name: 'Midby', seat: 'Kell', rank: 2 } },
  { arcs: [5, ~1], properties: { name: 'Eastby', seat: 'Harrow End', rank: 3 } },
];
export const dequantized = ([x, y]: LonLat): LonLat => [x * TOPO_SCALE[0] + TOPO_TRANSLATE[0], y * TOPO_SCALE[1] + TOPO_TRANSLATE[1]];
export const topoPositions = (): LonLat[] => TOPO_ARCS.flat().map(dequantized);
export function topojson(): Buffer {
  const deltas = (arc: LonLat[]): LonLat[] => arc.map((p, i) => (i === 0 ? p : [p[0] - arc[i - 1]![0], p[1] - arc[i - 1]![1]]));
  return Buffer.from(JSON.stringify({
    type: 'Topology', transform: { scale: TOPO_SCALE, translate: TOPO_TRANSLATE }, arcs: TOPO_ARCS.map(deltas),
    objects: { regions: { type: 'GeometryCollection', geometries: TOPO_REGIONS.map((r) => ({ type: 'Polygon', arcs: [r.arcs], properties: r.properties })) } },
  }));
}
export function topologyAsGeojson(): Buffer {
  const ring = (refs: number[]): LonLat[] => {
    const out: LonLat[] = [];
    for (const ref of refs) {
      const run = ref >= 0 ? TOPO_ARCS[ref]! : [...TOPO_ARCS[~ref]!].reverse();
      out.push(...(out.length ? run.slice(1) : run));
    }
    return out.map(dequantized);
  };
  return Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: TOPO_REGIONS.map((r) => feature(r.properties, { type: 'Polygon', coordinates: [ring(r.arcs)] as JsonValue })) }));
}

export const ELBOW: LonLat[] = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4]];
export const ELBOW_POLE: LonLat = [0.5858, 0.5858];
export const ELBOW_CENTROID: LonLat = [9.5 / 7, 9.5 / 7];
export const elbow = (): Buffer => geojson([feature({ name: 'Elbow' }, polygon(ELBOW))]);

export const PROVINCES = { Alvor: [0, 0], Brenn: [1, 0], Calder: [0, 1], Dunmar: [1, 1] } as const;
export type Province = keyof typeof PROVINCES;
export const REALMS = ['Varnholt', 'Quessant'] as const;
export const FOUR_PERIODS = [
  { from: 1800, to: 1850, varnholt: ['Alvor', 'Calder'] },
  { from: 1850, to: 1900, varnholt: ['Alvor', 'Calder', 'Dunmar'] },
  { from: 1900, to: 1950, varnholt: ['Alvor'] },
  { from: 1950, to: 2000, varnholt: ['Alvor', 'Brenn'] },
] as const;
export const realmOf = (key: Province, period: number): string => ((FOUR_PERIODS[period]!.varnholt as readonly string[]).includes(key) ? 'Varnholt' : 'Quessant');
export const square = ([x, y]: readonly [number, number]): LonLat[] => [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
export const OVERLAP_TIP = 404e-7;
export const OVERLAP_KM2 = 0.05;
export const HOLE_DENT = 243e-7;
export const HOLE_KM2 = 0.03;
const SPIKED_ALVOR: LonLat[] = [[0, 0], [1, 0], [1, 0.4], [1 + OVERLAP_TIP, 0.5], [1, 0.6], [1, 1], [0, 1]];
const DENTED_BRENN: LonLat[] = [[1, 0], [2, 0], [2, 1], [1, 1], [1, 0.6], [1 + HOLE_DENT, 0.5], [1, 0.4]];
export type Fault = 'none' | 'overlap' | 'hole';
export function provinceFiles(fault: Fault = 'none'): PeriodFile[] {
  return FOUR_PERIODS.map(({ from, to }, p) => ({
    from, to,
    bytes: geojson((Object.keys(PROVINCES) as Province[]).map((key) => {
      const ring = fault === 'overlap' && p === 1 && key === 'Alvor' ? SPIKED_ALVOR : fault === 'hole' && p === 2 && key === 'Brenn' ? DENTED_BRENN : square(PROVINCES[key]);
      return feature({ name: key, realm: realmOf(key, p) }, polygon(ring));
    })),
  }));
}

export interface Place { name: string; lon: number; lat: number; year: number; realm: string }
export function thirtyPlaces(): Place[] {
  const keys = Object.keys(PROVINCES) as Province[];
  const counts = [8, 8, 7, 7];
  return counts.flatMap((count, p) => Array.from({ length: count }, (_, k): Place => {
    const key = keys[(k + p) % 4]!;
    const [x, y] = PROVINCES[key];
    const fx = 0.2 + 0.6 * (((k * 7 + p * 3) % 10) / 9);
    const fy = 0.2 + 0.6 * (((k * 4 + p * 5 + 2) % 10) / 9);
    return { name: `p${p + 1}k${k + 1}`, lon: x + fx, lat: y + fy, year: FOUR_PERIODS[p]!.from + 3 + 5 * (k % 9), realm: realmOf(key, p) };
  }));
}
export const placesTable = (places: Place[]): Buffer => Buffer.from(`name,lon,lat,year,realm\n${places.map((p) => [p.name, p.lon, p.lat, p.year, p.realm].join(',')).join('\n')}\n`);
export const WRONG_REALM: Place = { name: 'misnamed', lon: 1.5, lat: 0.5, year: 1810, realm: 'Varnholt' };
export const IN_THE_SEA: Place = { name: 'adrift', lon: 2.5, lat: 1.5, year: 1875, realm: 'Quessant' };
export const PLACE_ROWS: JsonObject = { lon: 'lon', lat: 'lat', period: 'year', group: 'realm' };

export interface Grid { columns: number; rows: number; west: number; south: number; steps: number }
export const COUNTRY: Grid = { columns: 10, rows: 10, west: 0, south: 40, steps: 149 };
const wiggle = (t: number, phase: number): number => 0.03 * Math.sin(Math.PI * t) * Math.sin(5 * Math.PI * t + phase);
function chain(a: LonLat, b: LonLat, steps: number, phase: number): LonLat[] {
  const along = a[1] === b[1];
  return Array.from({ length: steps + 1 }, (_, k): LonLat => {
    const t = k / steps;
    const off = k === 0 || k === steps ? 0 : wiggle(t, phase);
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    return along ? [x, y + off] : [x + off, y];
  });
}
export const countryRealm = (column: number, period: number): string => (column < 3 + period ? 'Westmark' : 'Eastmark');
export function countryFiles(g: Grid = COUNTRY): PeriodFile[] {
  return [1800, 1850, 1900, 1950].map((from, period) => {
    const at = (i: number, j: number): LonLat => [g.west + i, g.south + j];
    const flat = (i: number, j: number): LonLat[] => chain(at(i, j), at(i + 1, j), g.steps, i * 1.3 + j * 0.7);
    const tall = (i: number, j: number): LonLat[] => chain(at(i, j), at(i, j + 1), g.steps, i * 0.9 + j * 1.1 + (i === period + 3 ? 2 + period : 0));
    const features: JsonObject[] = [];
    for (let j = 0; j < g.rows; j++) {
      for (let i = 0; i < g.columns; i++) {
        const ring = [...flat(i, j), ...tall(i + 1, j).slice(1), ...flat(i, j + 1).reverse().slice(1), ...tall(i, j).reverse().slice(1, -1)];
        features.push(feature({ name: `u${i}_${j}`, realm: countryRealm(i, period) }, polygon(ring)));
      }
    }
    return { from, to: from + 50, bytes: geojson(features) };
  });
}
export function countryPlaces(g: Grid = COUNTRY): Place[] {
  return [1800, 1850, 1900, 1950].flatMap((from, period) => Array.from({ length: g.columns * g.rows }, (_, n): Place => {
    const i = n % g.columns;
    const j = Math.floor(n / g.columns);
    return { name: `c${period}_${n}`, lon: g.west + i + 0.5, lat: g.south + j + 0.5, year: from + 5, realm: countryRealm(i, period) };
  }));
}
export const countRingPositions = (files: PeriodFile[]): number => files.reduce((n, f) => {
  const fc = JSON.parse(f.bytes.toString('utf8')) as { features: { geometry: { coordinates: LonLat[][] } }[] };
  return n + fc.features.reduce((m, x) => m + x.geometry.coordinates.reduce((k, r) => k + r.length, 0), 0);
}, 0);

export const CONE = { apex: 2000, perKm: 10, cells: 401, step: 0.01, nodataCell: [230, 170] as [number, number], nodata: -9999 };
export const PLATE = { size: [300, 300] as [number, number], spacing: 1 };
const haversineKm = ([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number => {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(a)));
};
export function coneTiff(withNodata: boolean): Buffer {
  const n = CONE.cells;
  const half = ((n - 1) / 2) * CONE.step;
  const values = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const lonLat: LonLat = [-half + i * CONE.step, half - j * CONE.step];
      values[j * n + i] = Math.max(0, CONE.apex - CONE.perKm * haversineKm([0, 0], lonLat));
    }
  }
  if (withNodata) values[CONE.nodataCell[1] * n + CONE.nodataCell[0]] = CONE.nodata;
  return geotiffF32({ width: n, height: n, west: -half - CONE.step / 2, north: half + CONE.step / 2, step: CONE.step, values, nodata: CONE.nodata });
}

const SHORT = 3, LONG = 4, DOUBLE = 12, ASCII = 2;
const SIZE: Record<number, number> = { [SHORT]: 2, [LONG]: 4, [DOUBLE]: 8, [ASCII]: 1 };
export function geotiffF32(o: { width: number; height: number; west: number; north: number; step: number; values: Float32Array; nodata: number }): Buffer {
  const shorts = (v: number[]): Buffer => { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeUInt16LE(x, 2 * i)); return b; };
  const longs = (v: number[]): Buffer => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32LE(x, 4 * i)); return b; };
  const doubles = (v: number[]): Buffer => { const b = Buffer.alloc(8 * v.length); v.forEach((x, i) => b.writeDoubleLE(x, 8 * i)); return b; };
  const pixels = Buffer.alloc(4 * o.values.length);
  o.values.forEach((v, i) => pixels.writeFloatLE(v, 4 * i));
  const nodata = Buffer.from(`${o.nodata}\0`, 'latin1');
  const tags: [number, number, number, Buffer][] = [
    [256, LONG, 1, longs([o.width])], [257, LONG, 1, longs([o.height])], [258, SHORT, 1, shorts([32])], [259, SHORT, 1, shorts([1])],
    [262, SHORT, 1, shorts([1])], [273, LONG, 1, longs([0])], [277, SHORT, 1, shorts([1])], [278, LONG, 1, longs([o.height])],
    [279, LONG, 1, longs([pixels.length])], [284, SHORT, 1, shorts([1])], [339, SHORT, 1, shorts([3])],
    [33550, DOUBLE, 3, doubles([o.step, o.step, 0])], [33922, DOUBLE, 6, doubles([0, 0, 0, o.west, o.north, 0])],
    [34735, SHORT, 16, shorts([1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326])], [42113, ASCII, nodata.length, nodata],
  ];
  const ifdAt = 8;
  let tail = ifdAt + 2 + 12 * tags.length + 4;
  const outOfLine: [number, Buffer][] = [];
  const ifd = Buffer.alloc(2 + 12 * tags.length + 4);
  ifd.writeUInt16LE(tags.length, 0);
  const placed = tags.map(([tag, type, count, value]) => {
    const fits = SIZE[type]! * count <= 4;
    let offset = 0;
    if (!fits) {
      tail += tail % 2;
      offset = tail;
      outOfLine.push([offset, value]);
      tail += value.length;
    }
    return { tag, type, count, value, fits, offset };
  });
  const pixelsAt = tail + (tail % 4 === 0 ? 0 : 4 - (tail % 4));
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

export function coneDocument(): Buffer {
  const item = (id: string, order: string, body: JsonObject): JsonObject => ({ id, name: id, layer: 'main', order, ...body });
  return Buffer.from(JSON.stringify({
    format: 1, id: 'doc-899-cone', profile: 'scene', title: 'A cone on a plate', description: 'A plate the #899 acceptance tests import a cone onto.', size: [640, 360],
    requires: { modules: { scene3d: '^1', geo: '^1' } }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: {
      map: item('map', 'a0', { kind: 'projection@1', params: { kind: 'equirectangular', center: [0, 0], scale: 1, placement: { plate: { plate: 'ground', scale: 1, exaggerate: 1 } } }, at: { pos: [0, 0, 0] } }),
      ground: item('ground', 'a1', { kind: 'plate@1', params: { terrain: { height: '0', size: PLATE.size, spacing: PLATE.spacing } } }),
    },
  }));
}
export const geotiffImport = (tiff: Buffer, nodata?: 'sea_level'): { params: JsonObject; inputs: JsonObject } => ({
  params: { from: 'geotiff', file: sha256(tiff), projection: 'map', plate: { size: PLATE.size, spacing: PLATE.spacing }, ...(nodata ? { nodata } : {}) },
  inputs: { file: [tiff.toString('base64')], document: coneDocument().toString('base64') },
});

export interface Gray16 { width: number; height: number; samples: Uint16Array }
export function readGray16(file: Buffer): Gray16 {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('the heightmap is no PNG');
  let at = 8, width = 0, height = 0, head = '';
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); head = [...body.subarray(8, 13)].join(','); }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (head !== '16,0,0,0,0') throw Error(`the heightmap is no 16-bit gray PNG: depth, color, compression, filter, interlace ${head}`);
  const stride = width * 2;
  const raw = inflateSync(Buffer.concat(data));
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= 2 ? out[y * stride + i - 2]! : 0;
      const b = y > 0 ? out[(y - 1) * stride + i]! : 0;
      const c = i >= 2 && y > 0 ? out[(y - 1) * stride + i - 2]! : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      out[y * stride + i] = (filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth) & 255;
    }
  }
  return { width, height, samples: Uint16Array.from({ length: width * height }, (_, k) => out.readUInt16BE(2 * k)) };
}

export const LOOK: JsonObject = {
  light: { ground: [255, 255, 255], ink: [0, 0, 0], muted: [120, 120, 120], term_blue: [40, 90, 200], term_yellow: [240, 200, 60], term_green: [60, 160, 90], term_cyan: [70, 180, 200], term_red: [220, 30, 30] },
};
export const FILLS = ['term_blue', 'term_yellow', 'term_green', 'term_cyan'];
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #899 acceptance tests.' };
export interface MapView { id: string; page: [number, number]; center: LonLat; unitsPerDegree: number }
export function mapDoc(view: MapView, sha: string, items: JsonObject[]): JsonObject {
  const projection: JsonObject = { id: 'map', kind: 'projection@1', name: 'Map', params: { kind: 'equirectangular', center: view.center, scale: view.unitsPerDegree / KM_PER_DEGREE }, at: { pos: [view.page[0] / 2, view.page[1] / 2, 0] } };
  return {
    format: 1, id: view.id, profile: 'figure', title: view.id, description: `${view.id}, for the #899 acceptance tests.`, size: view.page,
    requires: { modules: { geo: '^1' } }, assets: { land_shapes: { sha256: sha, license: LICENSE } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries([projection, ...items].map((item, i) => [String(item['id']), { layer: 'main', order: `a${String(i).padStart(3, '0')}`, ...item }])),
  };
}
export const fillScale = (domain: string[]): JsonObject => ({ id: 'fills', kind: 'scale@1', name: 'Fills', params: { type: 'ordinal', domain, range: FILLS.slice(0, domain.length) } });
export const stroke = (role: string, width: number): JsonObject => ({ stroke: { role, width } });
export function regionsSet(o: { at: number; column: string; borders: JsonObject[]; ghost?: JsonObject }): JsonObject {
  return {
    id: 'land', kind: 'marks@1', name: 'Land', params: {
      mark: 'regions', shapes: 'land_shapes', columns: { [o.column]: { from: 'land_shapes', column: o.column } },
      transforms: [{ periods: { by: 'period', at: o.at, mix: 'hold' } }], encode: { role: { column: o.column, scale: 'fills' } },
      borders: o.borders, ...(o.ghost ? { ghost: o.ghost } : {}),
    },
  };
}

export const BORDERS_VIEW: MapView = { id: 'doc-899-borders', page: [360, 220], center: [2, 1], unitsPerDegree: 80 };
export const bordersDoc = (sha: string, at: number): JsonObject => mapDoc(BORDERS_VIEW, sha, [
  fillScale(Object.values(FOUR).map((k) => `${k} Shire`)),
  regionsSet({ at, column: 'name', borders: [{ by: 'name', paint: stroke('ink', 2) }], ghost: { paint: stroke('term_red', 2) } }),
]);
export const THREE_VIEW: MapView = { id: 'doc-899-three', page: [420, 260], center: [3.5, 2], unitsPerDegree: 50 };
export const threeDoc = (sha: string): JsonObject => mapDoc(THREE_VIEW, sha, [
  fillScale(THREE.map((r) => r.name)),
  regionsSet({ at: 2000, column: 'name', borders: [{ by: 'name', paint: stroke('ink', 2) }] }),
]);
export const ELBOW_VIEW: MapView = { id: 'doc-899-elbow', page: [300, 300], center: [2, 2], unitsPerDegree: 60 };
export const elbowDoc = (sha: string): JsonObject => mapDoc(ELBOW_VIEW, sha, [
  fillScale(['Elbow']),
  regionsSet({ at: 2000, column: 'name', borders: [{ by: 'name', paint: stroke('ink', 2) }] }),
  { id: 'elbow_label', kind: 'label@1', name: 'Elbow label', params: { target: 'land#Elbow', text: 'Elbow', anchors: ['middle'] } },
]);
