import type { JsonObject } from './helpers.ts';

export type V3 = [number, number, number];
export type P2 = [number, number];

const orderOf = (k: number): string => `a${String(k).padStart(4, '0')}`;
function withOrder(items: Record<string, JsonObject>): JsonObject {
  return Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: orderOf(k), ...item }]));
}

export function figure(title: string, size: P2, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'figure', title, description: `${title}, for the acceptance tests of issue 1372.`, size: [...size],
    requires: { modules: { marks2d: '^1', geo: '^1' } }, ...extra, items: withOrder(items),
  };
}
export function scene(title: string, size: P2, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'scene', title, description: `${title}, for the acceptance tests of issue 1372.`, size: [...size], camera: 'cam', seed: 1372,
    transport: { span: '1s' }, requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1' } }, ...extra, items: withOrder(items),
  };
}

export interface PageSetup { size: string | P2; landscape: boolean; margin: number; dpi: number }
export const pageFrame = (box: [number, number, number, number], page: PageSetup, fill: string | null): JsonObject =>
  ({ kind: 'frame@1', params: { box: [...box], page: { size: Array.isArray(page.size) ? [...page.size] : page.size, landscape: page.landscape, margin: page.margin, dpi: page.dpi }, ...(fill ? { paint: { fill: { role: fill } } } : {}) } });
const child = (parent: string, kind: string, params: JsonObject, extra: JsonObject = {}): JsonObject => ({ kind, parent, params, ...extra });
const text = (parent: string, words: JsonObject, size: string, at: [number | string, number | string], box: [string, string], halo = false): JsonObject =>
  child(parent, 'text@1', { ...words, font: 'body', size, box: { w: box[0], h: box[1] }, align: 'start', ...(halo ? { halo: [{ width: HALO_PT, role: 'ground' }] } : {}) }, { at: { pos: [at[0], at[1], 0] } });

export const HALO_PT = '0.5pt';
export const HALO_STROKE_MM = (2 * 0.5 * 25.4) / 72;
export const A4_LANDSCAPE_MM: P2 = [297, 210];
export const A3_LANDSCAPE_MM: P2 = [420, 297];
export const U_PER_MM = 4;

export const SHEET = { page: 'page', title: 'title', rule: 'rule', label: 'label', band: 'band', dot: 'dot', tick: 'tick', photo: 'photo' } as const;
export const SHEET_LABELS = [SHEET.title, SHEET.label] as const;
export const SHEET_MARKS = [SHEET.rule, SHEET.band, SHEET.dot, SHEET.tick] as const;
export const SHEET_ITEMS = Object.values(SHEET);
export const RULE_MM = 100;
export const RULE_AT_MM: P2 = [20, 40];
export const RULE_THICK_MM = 0.5;
export const LABEL_PT = 9;
export const PHOTO_MM: P2 = [40, 30];
export const photoPixels = (dpi: number): P2 => [Math.ceil((PHOTO_MM[0] / 25.4) * dpi), Math.ceil((PHOTO_MM[1] / 25.4) * dpi)];

export function sheetDoc(dpi: number, photo: string): JsonObject {
  const [w, h] = A4_LANDSCAPE_MM.map((v) => v * U_PER_MM) as P2;
  return figure(`An A4 landscape sheet at ${dpi} dpi`, [w, h], {
    [SHEET.page]: pageFrame([0, 0, w, h], { size: 'a4', landscape: true, margin: 10, dpi }, 'ground'),
    [SHEET.title]: text(SHEET.page, { text: 'Sheet at real size' }, '14pt', ['15mm', '12mm'], ['150mm', '10mm'], true),
    [SHEET.rule]: child(SHEET.page, 'rect@1', { box: [`${RULE_AT_MM[0]}mm`, `${RULE_AT_MM[1]}mm`, `${RULE_MM}mm`, `${RULE_THICK_MM}mm`], paint: { fill: { role: 'ink' } } }),
    [SHEET.label]: text(SHEET.page, { text: 'HHHH' }, `${LABEL_PT}pt`, ['20mm', '50mm'], ['40mm', '6mm'], true),
    [SHEET.band]: child(SHEET.page, 'rect@1', { box: [80, 280, 400, 120], paint: { fill: { role: 'accent' } } }),
    [SHEET.dot]: child(SHEET.page, 'circle@1', { center: [0, 0], r: 40, paint: { fill: { role: 'muted' } } }, { at: { pos: [700, 340, 0] } }),
    [SHEET.tick]: child(SHEET.page, 'path@1', { d: 'M 600 500 L 900 500 L 900 600', paint: { stroke: { role: 'ink', width: '0.35mm' } } }),
    [SHEET.photo]: child(SHEET.page, 'image@1', { asset: photo, box: ['150mm', '120mm', `${PHOTO_MM[0]}mm`, `${PHOTO_MM[1]}mm`], fit: 'fill', alt: 'A striped test picture' }),
  });
}

export const PROOF_PX: P2 = [3000, 2100];
export const PROOF_MM: P2 = [254, 177.8];
export function proofDoc(photo: string): JsonObject {
  const [w, h] = PROOF_PX;
  return figure('A 10 × 7 inch proof page at 300 dpi', [w, h], {
    page: pageFrame([0, 0, w, h], { size: [...PROOF_MM], landscape: false, margin: 0, dpi: 300 }, 'ground'),
    band: child('page', 'rect@1', { box: [300, 600, 1200, 300], paint: { fill: { role: 'accent' } } }),
    rule: child('page', 'rect@1', { box: [240, 240, 1181, 6], paint: { fill: { role: 'ink' } } }),
    label: text('page', { text: 'Proof page' }, '9pt', [240, 400], ['80mm', '6mm'], true),
    dot: child('page', 'circle@1', { center: [0, 0], r: 120, paint: { fill: { role: 'muted' } } }, { at: { pos: [2200, 700, 0] } }),
    photo: child('page', 'image@1', { asset: photo, box: [1800, 1200, 473, 355], fit: 'fill', alt: 'A striped test picture' }),
  });
}

export const MAP = { box: 'mapbox', projection: 'map', ratio: 'ratio' } as const;
export const MAP_WIDTH_MM = 200;
export const MAP_GROUND_KM = 50;
export const MAP_RATIO_PATH = `items/${MAP.projection}#map_ratio`;
export function mapRatioDoc(bound: boolean): JsonObject {
  const [w, h] = A4_LANDSCAPE_MM.map((v) => v * U_PER_MM) as P2;
  const boxU = MAP_WIDTH_MM * U_PER_MM;
  return figure(`A 200 mm map of 50 km, its ratio ${bound ? 'bound' : 'typed'}`, [w, h], {
    page: pageFrame([0, 0, w, h], { size: 'a4', landscape: true, margin: 10, dpi: 300 }, 'ground'),
    [MAP.box]: child('page', 'frame@1', { box: [40, 40, boxU, 400], paint: { stroke: { role: 'ink', width: '0.3mm' } } }),
    [MAP.projection]: child(MAP.box, 'projection@1', { kind: 'equirectangular', center: [0, 0], scale: boxU / MAP_GROUND_KM }, { at: { pos: [40 + boxU / 2, 240, 0] } }),
    [MAP.ratio]: text('page', bound ? { template: `Scale 1:{${MAP_RATIO_PATH}:.0}` } : { text: 'Scale 1:250000' }, '9pt', [40, 480], ['80mm', '6mm']),
  }, { checks: [{ kind: 'honest_numbers', names: ['1:'] }] });
}

export const ATLAS = { page: 'page', title: 'title', mapbox: 'mapbox', projection: 'map-proj', cells: 'cells', classes: 'classes', scale: 'scale', overview: 'overview', overviewProjection: 'overview-proj', locator: 'locator', photo: 'photo', caption: 'caption' } as const;
export const ELEMENT_KINDS = ['source', 'classes', 'map', 'legend', 'caption', 'locator', 'scale'] as const;
export const BREAKS = [100, 200];
export const CHANGED_BREAKS = [100, 250];
export const CELL_VALUES = [40, 120, 220, 330, 80, 180];
export const TABLE = 'sheets';
export const SOURCE = { name: 'Survey of example regions', year: 2024, edition: 'second' } as const;
export interface Row { name: string; lon: number; lat: number; photo: string }
export const PHOTO_COLORS: [number, number, number][] = [[200, 80, 40], [60, 140, 200], [90, 170, 60]];
export const seriesRows = (photos: readonly string[], middleLat = 45): Row[] => [
  { name: 'North', lon: 10, lat: 50, photo: photos[0]! }, { name: 'Middle', lon: 10, lat: middleLat, photo: photos[1]! }, { name: 'South', lon: 10, lat: 40, photo: photos[2]! },
];
export const tableCsv = (rows: readonly Row[]): Buffer => Buffer.from(`name,lon,lat,photo\n${rows.map((r) => `${r.name},${r.lon},${r.lat},${r.photo}`).join('\n')}\n`, 'utf8');
export const SERIES_SET: JsonObject[] = [
  { path: `items/${ATLAS.title}/params/text`, from: 'name' },
  { path: `items/${ATLAS.projection}/params/center/0`, from: 'lon' },
  { path: `items/${ATLAS.projection}/params/center/1`, from: 'lat' },
  { path: `items/${ATLAS.photo}/params/asset`, from: 'photo' },
];
export const series = (): JsonObject => ({ by: { rows: TABLE }, set: SERIES_SET });
const f32 = (values: number[]): JsonObject => { const b = Buffer.alloc(values.length * 4); values.forEach((v, i) => b.writeFloatLE(v, i * 4)); return { dtype: 'f32', len: values.length, data: b.toString('base64') }; };
const f64 = (values: number[], unitOf: string): JsonObject => { const b = Buffer.alloc(values.length * 8); values.forEach((v, i) => b.writeDoubleLE(v, i * 8)); return { dtype: 'f64', len: values.length, data: b.toString('base64'), unit: unitOf }; };

export function atlasDoc(table: string, photo: string, breaks: readonly number[]): JsonObject {
  const [w, h] = A3_LANDSCAPE_MM.map((v) => v * U_PER_MM) as P2;
  const xs = CELL_VALUES.map((_, i) => 160 + i * 130);
  return figure('A sheet of the regions atlas', [w, h], {
    [ATLAS.page]: pageFrame([0, 0, w, h], { size: 'a3', landscape: true, margin: 10, dpi: 300 }, 'ground'),
    [ATLAS.title]: text(ATLAS.page, { text: 'Sheet' }, '18pt', [60, 48], ['200mm', '10mm']),
    [ATLAS.mapbox]: child(ATLAS.page, 'frame@1', { box: [60, 120, 1000, 800], paint: { stroke: { role: 'ink', width: '0.3mm' } } }),
    [ATLAS.projection]: child(ATLAS.mapbox, 'projection@1', { kind: 'mercator', center: [10, 50], scale: 4 }, { at: { pos: [560, 520, 0] } }),
    [ATLAS.cells]: child(ATLAS.mapbox, 'marks@1', {
      mark: 'rect', n: CELL_VALUES.length, key: 'key',
      columns: { key: { dtype: 'str', len: CELL_VALUES.length, data: CELL_VALUES.map((_, i) => `c${i + 1}`) }, x: f32(xs), x2: f32(xs.map((x) => x + 100)), v: f64(CELL_VALUES, 'people') },
      encode: { x: { column: 'x' }, x2: { column: 'x2' }, y: 720, y2: 820, role: { column: 'v', scale: ATLAS.classes } },
    }),
    [ATLAS.classes]: child(ATLAS.page, 'scale@1', { type: 'classes', breaks: [...breaks], closed: 'left', roles: ['muted', 'accent', 'ink'], missing: { role: 'ground', label: 'No data' } }, { at: { pos: [1120, 700, 0] } }),
    [ATLAS.scale]: child(ATLAS.mapbox, 'marks@1', { mark: 'scale_bar', at: [120, 880], max: 100, unit: 'km', divisions: 4 }),
    [ATLAS.overview]: child(ATLAS.page, 'frame@1', { box: [1120, 120, 480, 360], paint: { stroke: { role: 'ink', width: '0.3mm' } } }),
    [ATLAS.overviewProjection]: child(ATLAS.overview, 'projection@1', { kind: 'mercator', center: [10, 45], scale: 0.15 }, { at: { pos: [1360, 300, 0] } }),
    [ATLAS.locator]: child(ATLAS.overview, 'marks@1', { mark: 'locator', main: ATLAS.mapbox }),
    [ATLAS.photo]: child(ATLAS.page, 'image@1', { asset: photo, box: [1120, 520, PHOTO_MM[0] * U_PER_MM, PHOTO_MM[1] * U_PER_MM], fit: 'fill', alt: 'A picture of the sheet' }),
    [ATLAS.caption]: text(ATLAS.page, { template: `Source: {assets/${TABLE}/source/name}, {assets/${TABLE}/source/year}, {assets/${TABLE}/source/edition} edition` }, '8pt', [60, 1120], ['250mm', '6mm']),
  }, { assets: { [TABLE]: { sha256: table, kind: 'table', source: { ...SOURCE } } } });
}

export const VIEW_PX: P2 = [1200, 1200];
export const VIEW_MM: P2 = [50.8, 50.8];
export const MM_PER_VIEW_PX = VIEW_MM[0] / VIEW_PX[0];
export interface Ortho { position: V3; target: V3; viewWidth: number }
export const CUBE_CAM: Ortho = { position: [3, 2.2, 4], target: [0, 0, 0], viewWidth: 3.2 };
export const PLATES_CAM: Ortho = { position: [0, 1.2, 4], target: [0, 0, 0], viewWidth: 2.6 };
export const CUBE_AT: V3 = [-0.5, 0, 0.5];
export const BALL_AT: V3 = [0.8, 0, -0.6];
export const PLATE_SIZE: V3 = [1.8, 1.2, 0.02];
export const PLATE_TILT = 35;
const RED: V3 = [0.8, 0.05, 0.05];
const BLUE: V3 = [0.05, 0.1, 0.8];
const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
const unlit = (c: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...c, 1], unlit: true, double_sided: true } });
const lit = (c: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...c, 1], roughness: 0.5 } });
const orthoCamera = (c: Ortho): JsonObject => ({ kind: 'camera@1', params: { projection: 'orthographic', position: [...c.position], target: [...c.target], view_width: c.viewWidth } });
const sun: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } };
const viewPage = (px: P2, dpi: number): JsonObject => pageFrame([0, 0, px[0], px[1]], { size: [...VIEW_MM], landscape: false, margin: 0, dpi }, null);

export function cubeDoc(): JsonObject {
  return scene('A 1 m cube from a corner beside a lit ball', VIEW_PX, {
    cam: orthoCamera(CUBE_CAM), sky: DARK_SKY, sun, 'red-unlit': unlit(RED), 'blue-lit': lit(BLUE),
    cube: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [...CUBE_AT] }, material: 'red-unlit' },
    ball: { kind: 'mark.sphere@1', params: { size: [0.8, 0.8, 0.8] }, at: { pos: [...BALL_AT] }, material: 'blue-lit' },
    page: viewPage(VIEW_PX, 600),
  });
}
export function platesDoc(): JsonObject {
  return scene('Two plates that pass through each other', VIEW_PX, {
    cam: orthoCamera(PLATES_CAM), sky: DARK_SKY, 'red-unlit': unlit(RED), 'blue-unlit': unlit(BLUE),
    'plate-a': { kind: 'mark.box@1', params: { size: [...PLATE_SIZE] }, at: { pos: [0, 0, 0], rot: [PLATE_TILT, 0, 0] }, material: 'red-unlit' },
    'plate-b': { kind: 'mark.box@1', params: { size: [...PLATE_SIZE] }, at: { pos: [0, 0, 0], rot: [-PLATE_TILT, 0, 0] }, material: 'blue-unlit' },
    page: viewPage(VIEW_PX, 600),
  });
}

export const INSET = 'inset3d';
export const insetDpi = (px: number): number => px / (VIEW_MM[0] / 25.4);
export function insetDoc(px: number): JsonObject {
  return scene(`A page whose 3D inset draws ${px} px across 2 in`, [px, px], {
    cam: orthoCamera(CUBE_CAM), sky: DARK_SKY, sun, 'red-unlit': unlit(RED), 'blue-lit': lit(BLUE),
    cube: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [...CUBE_AT] }, material: 'red-unlit' },
    ball: { kind: 'mark.sphere@1', params: { size: [0.8, 0.8, 0.8] }, at: { pos: [20, 0, 0] }, material: 'blue-lit' },
    cam2: { kind: 'camera@1', params: { projection: 'perspective', position: [20, 1, 3], target: [20, 0, 0], fov: 40 } },
    [INSET]: { kind: 'overlay.view@1', params: { camera: 'cam2', include: ['inset-scene'], size: [0.4, 0.4], border: 'ink' } },
    page: viewPage([px, px], 300),
  }, { collections: { 'inset-scene': { members: ['ball', 'sun', 'sky'] } } });
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
export interface Basis { right: V3; up: V3; forward: V3 }
export function basisOf(c: Ortho): Basis {
  const forward = unit(sub(c.target, c.position));
  const right = unit(cross(forward, [0, 1, 0]));
  return { right, up: cross(right, forward), forward };
}
export function projectMm(c: Ortho, p: V3): P2 {
  const { right, up } = basisOf(c);
  const scale = VIEW_PX[0] / c.viewWidth;
  const d = sub(p, c.target);
  return [(VIEW_PX[0] / 2 + scale * dot(d, right)) * MM_PER_VIEW_PX, (VIEW_PX[1] / 2 - scale * dot(d, up)) * MM_PER_VIEW_PX];
}
export function visibleCubeFaces(c: Ortho, at: V3): P2[][] {
  const { forward } = basisOf(c);
  const faces: { n: V3; corners: V3[] }[] = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
    const n: V3 = [0, 0, 0];
    n[axis] = s;
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => { const p: V3 = [...at]; p[axis] = p[axis]! + s * 0.5; p[u] = p[u]! + a * 0.5; p[v] = p[v]! + b * 0.5; return p; });
    faces.push({ n, corners });
  }
  return faces.filter((f) => dot(f.n, forward) < 0).map((f) => f.corners.map((p) => projectMm(c, p)));
}

