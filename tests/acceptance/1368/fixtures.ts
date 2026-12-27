import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, sha256, type JsonObject, type JsonValue } from './helpers.ts';
import type { LonLat } from './shapes.ts';

export const R_KM = 6371.0088;
const RAD = Math.PI / 180;
export const NODATA = -9999;

export interface Grid { cols: number; rows: number; west: number; north: number; step: number }
export interface Heights { grid: Grid; values: Float32Array }

export const sampleAt = (g: Grid, col: number, row: number): LonLat => [g.west + (col + 0.5) * g.step, g.north - (row + 0.5) * g.step];
const valid = (v: number): boolean => Number.isFinite(v) && v !== NODATA;
export const cellText = ([c, r]: [number, number]): string => `cell (${c}, ${r})`;

export function cellsAt(g: Grid, [lon, lat]: LonLat, tolerance = 1e-6): [number, number][] {
  const fc = (lon - (g.west + g.step / 2)) / g.step;
  const fr = (g.north - g.step / 2 - lat) / g.step;
  const near = (f: number, last: number): number[] =>
    (Math.abs(f - Math.round(f)) <= tolerance ? [Math.round(f) - 1, Math.round(f)] : [Math.floor(f)]).filter((n) => n >= 0 && n <= last);
  return near(fc, g.cols - 2).flatMap((c) => near(fr, g.rows - 2).map((r): [number, number] => [c, r]));
}
export function onGridEdge(g: Grid, [lon, lat]: LonLat, tolerance = 1e-9): boolean {
  const [w, n] = sampleAt(g, 0, 0);
  const [e, s] = sampleAt(g, g.cols - 1, g.rows - 1);
  return Math.abs(lon - w) <= tolerance || Math.abs(lon - e) <= tolerance || Math.abs(lat - n) <= tolerance || Math.abs(lat - s) <= tolerance;
}
export function gapCells(h: Heights): Set<string> {
  const { grid: g, values } = h;
  const out = new Set<string>();
  for (let r = 0; r + 1 < g.rows; r++) {
    for (let c = 0; c + 1 < g.cols; c++) {
      const corners = [values[r * g.cols + c]!, values[r * g.cols + c + 1]!, values[(r + 1) * g.cols + c]!, values[(r + 1) * g.cols + c + 1]!];
      if (!corners.every(valid)) out.add(`${c},${r}`);
    }
  }
  return out;
}

export function surface(h: Heights, [lon, lat]: LonLat): number | undefined {
  const { grid: g, values } = h;
  const fc = (lon - (g.west + g.step / 2)) / g.step;
  const fr = (g.north - g.step / 2 - lat) / g.step;
  if (fc < -1e-7 || fr < -1e-7 || fc > g.cols - 1 + 1e-7 || fr > g.rows - 1 + 1e-7) return undefined;
  const c = Math.min(Math.max(Math.floor(fc), 0), g.cols - 2);
  const r = Math.min(Math.max(Math.floor(fr), 0), g.rows - 2);
  const [tx, ty] = [fc - c, fr - r];
  const at = (cc: number, rr: number): number => values[rr * g.cols + cc]!;
  const corners = [at(c, r), at(c + 1, r), at(c, r + 1), at(c + 1, r + 1)];
  if (!corners.every(valid)) return undefined;
  return corners[0]! * (1 - tx) * (1 - ty) + corners[1]! * tx * (1 - ty) + corners[2]! * (1 - tx) * ty + corners[3]! * tx * ty;
}

export function haversineKm([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const a = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const CONE = { apex: 2000, perKm: 10, apexAt: [0, 0] as LonLat, interval: 500 };
export const CONE_GRID: Grid = { cols: 400, rows: 400, west: -2, north: 2, step: 0.01 };
export const CELL_KM = CONE_GRID.step * RAD * R_KM;
export const HOLE_NODATA = { cols: [288, 291] as const, rows: [197, 202] as const, level: 1000 };
export const HOLE_NAN = { cols: [197, 202] as const, rows: [153, 156] as const, level: 1500 };
export function cone(holes: boolean): Heights {
  const g = CONE_GRID;
  const values = new Float32Array(g.cols * g.rows);
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) values[r * g.cols + c] = CONE.apex - CONE.perKm * haversineKm(CONE.apexAt, sampleAt(g, c, r));
  if (holes) {
    for (const [hole, value] of [[HOLE_NODATA, NODATA], [HOLE_NAN, Number.NaN]] as const) {
      for (let r = hole.rows[0]; r <= hole.rows[1]; r++) for (let c = hole.cols[0]; c <= hole.cols[1]; c++) values[r * g.cols + c] = value;
    }
  }
  return { grid: g, values };
}

export const SADDLE_GRID: Grid = { cols: 40, rows: 30, west: 30, north: 10, step: 0.01 };
export const SADDLE_INTERVAL = 10;
export function saddles(): Heights {
  const g = SADDLE_GRID;
  const values = new Float32Array(g.cols * g.rows);
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) values[r * g.cols + c] = ((c + r) % 2 === 0 ? 50 : -50) + 25 * Math.sin(c / 5) * Math.cos(r / 7) + 0.37;
  }
  return { grid: g, values };
}
export function fourCrossingCells(h: Heights, level: number): [number, number][] {
  const { grid: g, values } = h;
  const out: [number, number][] = [];
  for (let r = 0; r + 1 < g.rows; r++) {
    for (let c = 0; c + 1 < g.cols; c++) {
      const up = [values[r * g.cols + c]!, values[r * g.cols + c + 1]!, values[(r + 1) * g.cols + c + 1]!, values[(r + 1) * g.cols + c]!].map((v) => v > level);
      if (up[0] === up[2] && up[1] === up[3] && up[0] !== up[1]) out.push([c, r]);
    }
  }
  return out;
}

export interface PerLevel { level: number; lines: number; closed: number; open: number; length_deg: number }
export interface Reading {
  tool: string; version: string; numpy: string; license: string; call: string;
  generator: { grid: Grid; plane: { base: number; per_col: number; per_row: number }; bumps: [number, number, number, number][] };
  heights_sha256: string; range: [number, number]; interval: number; levels: number[]; per_level: PerLevel[];
  total: { lines: number; closed: number; length_deg: number };
}
export const REFERENCE = join(REPO, 'tests', 'acceptance', '1368', 'reference.json');
export const reading = (): Reading => JSON.parse(readFileSync(REFERENCE, 'utf8')) as Reading;
export function bumps(r: Reading = reading()): Heights {
  const { grid: g, plane, bumps: list } = r.generator;
  const values = new Float32Array(g.cols * g.rows);
  for (let row = 0; row < g.rows; row++) {
    for (let col = 0; col < g.cols; col++) {
      let h = plane.base + plane.per_col * col + plane.per_row * row;
      for (const [a, cx, cy, rr] of list) {
        const dx = col - cx;
        const dy = row - cy;
        h = h + a / (1 + (dx * dx + dy * dy) / (rr * rr));
      }
      values[row * g.cols + col] = h;
    }
  }
  return { grid: g, values };
}
export function valuesSha(h: Heights): string {
  const b = Buffer.alloc(4 * h.values.length);
  h.values.forEach((v, i) => b.writeFloatLE(v, 4 * i));
  return sha256(b);
}

const SHORT = 3, LONG = 4, DOUBLE = 12, ASCII = 2;
const SIZE: Record<number, number> = { [SHORT]: 2, [LONG]: 4, [DOUBLE]: 8, [ASCII]: 1 };
export function geotiff(h: Heights): Buffer {
  const { grid: g, values } = h;
  const shorts = (v: number[]): Buffer => { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeUInt16LE(x, 2 * i)); return b; };
  const longs = (v: number[]): Buffer => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32LE(x, 4 * i)); return b; };
  const doubles = (v: number[]): Buffer => { const b = Buffer.alloc(8 * v.length); v.forEach((x, i) => b.writeDoubleLE(x, 8 * i)); return b; };
  const pixels = Buffer.alloc(4 * values.length);
  values.forEach((v, i) => pixels.writeFloatLE(v, 4 * i));
  const nodata = Buffer.from(`${NODATA}\0`, 'latin1');
  const tags: [number, number, number, Buffer][] = [
    [256, LONG, 1, longs([g.cols])], [257, LONG, 1, longs([g.rows])], [258, SHORT, 1, shorts([32])], [259, SHORT, 1, shorts([1])],
    [262, SHORT, 1, shorts([1])], [273, LONG, 1, longs([0])], [277, SHORT, 1, shorts([1])], [278, LONG, 1, longs([g.rows])],
    [279, LONG, 1, longs([pixels.length])], [284, SHORT, 1, shorts([1])], [339, SHORT, 1, shorts([3])],
    [33550, DOUBLE, 3, doubles([g.step, g.step, 0])], [33922, DOUBLE, 6, doubles([0, 0, 0, g.west, g.north, 0])],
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

export interface Drawn { points: LonLat[]; index: boolean }
export const LOOK: JsonObject = { light: { ground: [255, 255, 255], ink: [0, 0, 0], muted: [120, 120, 120] } };
const f64Column = (values: number[]): JsonObject => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => bytes.writeDoubleLE(v, i * 8));
  return { dtype: 'f64', len: values.length, data: bytes.toString('base64') };
};
const placed: JsonObject = { lon: 'lon', lat: 'lat', scale: 'geo' };
function pathItem(id: string, line: Drawn, role: string): JsonObject {
  const { points } = line;
  return {
    id, kind: 'marks@1', name: id, params: {
      mark: 'path', n: points.length, key: 'stop',
      columns: { stop: { dtype: 'str', len: points.length, data: points.map((_, i) => `stop-${i + 1}`) }, lon: f64Column(points.map((p) => p[0])), lat: f64Column(points.map((p) => p[1])) },
      encode: { x: placed, y: placed }, paint: { stroke: { role, width: line.index ? 2.5 : 1 } },
    },
  };
}
const ordered = (items: JsonObject[]): JsonObject => Object.fromEntries(items.map((item, i) => [String(item['id']), { layer: 'main', order: `a${String(i).padStart(4, '0')}`, ...item }]));
const centerOf = (g: Grid): LonLat => [g.west + (g.cols * g.step) / 2, g.north - (g.rows * g.step) / 2];

export function sheetDoc(id: string, g: Grid, lines: Drawn[], size: [number, number], scale: number): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: id, description: `${id}, a contour acceptance fixture.`, size: [...size],
    requires: { modules: { geo: '^1' } }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: ordered([
      { id: 'map', kind: 'projection@1', name: 'Map', params: { kind: 'equirectangular', center: centerOf(g), scale }, at: { pos: [size[0] / 2, size[1] / 2, 0] } },
      ...lines.map((line, i) => pathItem(`contour-${i + 1}`, line, 'ink')),
    ]),
  };
}

export const PLATE = { size: 1000, spacing: 5, uPerKm: 2, uPerM: 0.04 };
export const PLATE_HEIGHT = `${PLATE.uPerM} * (${CONE.apex} - ${CONE.perKm / PLATE.uPerKm} * length(position))`;
export const PLATE_LOOK: JsonObject = {
  id: 'look-1368-plate', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The look the #1368 draped contours draw with.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};
export const PLATE_VIEW: [number, number] = [960, 720];
export function plateDoc(lines: Drawn[]): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'cam', params: { projection: 'perspective', position: [620, 720, 940], target: [0, 0, 0], fov: 45, near: 1, far: 6000 } },
    { id: 'sky', kind: 'sky@1', name: 'sky', params: { top: [0.15, 0.3, 0.75, 1], low: [0.45, 0.6, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    { id: 'sun', kind: 'light.sun@1', name: 'sun', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
    { id: 'ground', kind: 'plate@1', name: 'ground', params: { terrain: { height: PLATE_HEIGHT, size: [PLATE.size, PLATE.size], spacing: PLATE.spacing, tile: PLATE.size / 2, lod_levels: 1 } } },
    { id: 'map', kind: 'projection@1', name: 'map', params: { kind: 'equirectangular', center: CONE.apexAt, scale: 1, placement: { plate: { plate: 'ground', scale: PLATE.uPerKm, exaggerate: 1 } } }, at: { pos: [0, 0, 0] } },
    ...lines.map((line, i) => pathItem(`contour-${i + 1}`, line, 'ink')),
  ];
  return {
    format: 1, id: 'doc-1368-cone-plate', profile: 'scene', title: 'Contours draped on a cone', description: 'The holed cone\'s contours draped on a terrain plate of the same cone.',
    size: [...PLATE_VIEW], camera: 'cam', seed: 1368, transport: { span: '1s' }, requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } },
    budget: { class: 'showpiece' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, items: ordered(items),
  } as JsonValue as JsonObject;
}
