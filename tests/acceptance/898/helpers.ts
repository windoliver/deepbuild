import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { readPng, sha256, type Image, type JsonObject, type JsonValue } from '../1374/helpers.ts';
import type { LonLat, Xy } from './closed-forms.ts';

export { REPO, TIMEOUT, accepted, answers, arr, inconclusive, num, obj, readPng, sha256, show, str, useDir, useRender, type Image, type JsonObject, type JsonValue } from '../1374/helpers.ts';

export const AC = {
  1: 'AC1 #898.d3f4bc7c', 2: 'AC2 #898.93647072', 3: 'AC3 #898.3dabfb69', 4: 'AC4 #898.922fb243', 5: 'AC5 #898.53687de8', 6: 'AC6 #898.9dfec4bd',
  7: 'AC7 #898.b36ea5c6', 8: 'AC8 #898.e16afb36', 9: 'AC9 #898.51c0394e', 10: 'AC10 #898.893b7b46', 11: 'AC11 #898.c73eeb4c',
} as const;
export const FLICKS = 705_600_000;
export const FRAME = FLICKS / 60;
export const ZOOM_BUCKETS = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16];

export type Rgb = [number, number, number];
export const COLORS = {
  ground: [255, 255, 255], ink: [0, 0, 0], muted: [120, 120, 120], term_blue: [40, 90, 200], term_yellow: [240, 200, 60], term_red: [220, 30, 30],
} as const satisfies Record<string, Rgb>;
export const LOOK: JsonObject = { light: Object.fromEntries(Object.entries(COLORS).map(([role, rgb]) => [role, [...rgb]])) };
export const REALM_COLOR = { A: COLORS.term_blue, B: COLORS.term_yellow } as const;

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #898 acceptance tests.' };
export const shapesAsset = (sha: string): JsonObject => ({ assets: { land_shapes: { sha256: sha, license: LICENSE } } });

const f64Column = (values: number[]): JsonObject => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => bytes.writeDoubleLE(v, i * 8));
  return { dtype: 'f64', len: values.length, data: bytes.toString('base64') };
};
const strColumn = (values: string[]): JsonObject => ({ dtype: 'str', len: values.length, data: [...values] });

export interface Projection { kind: string; center: LonLat; parallels?: [number, number]; scale: number; at: Xy; placement?: JsonValue }
export const projection = ({ at, ...params }: Projection): JsonObject => ({ id: 'map', kind: 'projection@1', name: 'Map', params: { ...params }, at: { pos: [...at, 0] } });
const placed = (lon: string, lat: string): JsonObject => ({ lon, lat, scale: 'geo' });

export function route(id: string, points: LonLat[]): JsonObject {
  return {
    id, kind: 'marks@1', name: id, params: {
      mark: 'path', n: points.length, key: 'stop',
      columns: { stop: strColumn(points.map((_, i) => `stop-${i + 1}`)), lon: f64Column(points.map((p) => p[0])), lat: f64Column(points.map((p) => p[1])) },
      encode: { x: placed('lon', 'lat'), y: placed('lon', 'lat') }, paint: { stroke: { role: 'ink', width: 1 } },
    },
  };
}
export function legs(id: string, pairs: [LonLat, LonLat][]): JsonObject {
  const column = (end: 0 | 1, axis: 0 | 1): JsonObject => f64Column(pairs.map((p) => p[end][axis]));
  return {
    id, kind: 'marks@1', name: id, params: {
      mark: 'rule', n: pairs.length, key: 'leg',
      columns: { leg: strColumn(pairs.map((_, i) => `leg-${i + 1}`)), lon: column(0, 0), lat: column(0, 1), lon2: column(1, 0), lat2: column(1, 1) },
      encode: { x: placed('lon', 'lat'), y: placed('lon', 'lat'), x2: placed('lon2', 'lat2'), y2: placed('lon2', 'lat2') },
      paint: { stroke: { role: 'ink', width: 1 } },
    },
  };
}
export function places(id: string, at: Record<string, LonLat>): JsonObject {
  const points = Object.values(at);
  return {
    id, kind: 'marks@1', name: id, params: {
      mark: 'point', n: points.length, key: 'place',
      columns: { place: strColumn(Object.keys(at)), lon: f64Column(points.map((p) => p[0])), lat: f64Column(points.map((p) => p[1])) },
      encode: { x: placed('lon', 'lat'), y: placed('lon', 'lat') }, paint: { fill: { role: 'ink' } },
    },
  };
}

const stroke = (role: string, width: number, opacity = 1): JsonObject => ({ stroke: { role, width, ...(opacity === 1 ? {} : { opacity }) } });
export const REALM_BORDERS: JsonObject[] = [{ by: 'realm', paint: stroke('ink', 4) }];
export const REALM_OVER_KEY_BORDERS: JsonObject[] = [...REALM_BORDERS, { by: 'key', paint: stroke('muted', 1) }];
export const TRANSLUCENT_KEY_BORDERS: JsonObject[] = [{ by: 'key', paint: stroke('ink', 4, 0.5) }];
export const GHOST: JsonObject = { paint: stroke('term_red', 2) };
export interface Regions { period?: number; borders?: JsonObject[]; ghost?: JsonObject }
export const regionsParams = (o: Regions = {}): JsonObject => ({
  mark: 'regions', shapes: 'land_shapes', columns: { realm: { from: 'land_shapes', column: 'realm' } },
  transforms: [{ periods: { by: 'period', at: o.period ?? 1, mix: 'hold' } }], encode: { role: { column: 'realm', scale: 'realms' } },
  borders: o.borders ?? [], ...(o.ghost ? { ghost: o.ghost } : {}),
});
export const realms = (a = 'term_blue', b = 'term_yellow'): JsonObject => ({ id: 'realms', kind: 'scale@1', name: 'Realms', params: { type: 'ordinal', domain: ['A', 'B'], range: [a, b] } });
export const land = (o: Regions = {}): JsonObject => ({ id: 'land', kind: 'marks@1', name: 'Land', params: regionsParams(o) });

export function figure(title: string, size: Xy, items: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'figure', title, description: `${title}, for the #898 acceptance tests.`, size: [...size], requires: { modules: { geo: '^1' } }, ...extra,
    items: Object.fromEntries(items.map((item, i) => [String(item['id']), { order: `a${String(i).padStart(3, '0')}`, ...item }])),
  };
}
export function withId(id: string, document: JsonObject): JsonObject {
  const items = document['items'] as JsonObject;
  return {
    ...document, id, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { layer: 'main', ...(v as JsonObject) }])),
  };
}
export const pageCamera = ([width, height]: Xy): JsonObject => ({ id: 'cam', kind: 'camera@1', name: 'Camera', params: { projection: 'orthographic', target: [width / 2, height / 2, 0], view_width: width } });

export function putShapes(store: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(store, { recursive: true });
  writeFileSync(join(store, sha), bytes);
  return sha;
}
export const pixel = (im: Image, x: number, y: number): Rgb => { const o = (y * im.width + x) * 4; return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!]; };
export const apart = (a: readonly number[], b: readonly number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
export const pixelAt = (im: Image, [x, y]: Xy): Rgb => pixel(im, Math.floor(x), Math.floor(y));
export const picture = (path: string): Image => readPng(path);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function plantedFails(failures: readonly string[], names: string, planted: string): void {
  expect(failures.length, `the planted ${planted} fails the check`).toBeGreaterThan(0);
  expect(failures.join('\n'), `the planted ${planted}'s failure names ${names}`).toContain(names);
}

export interface Stroke { arc: number; by: string; ghost: boolean }
export function strokesOf(answer: JsonObject, what: string): Stroke[] {
  const listed = answer['strokes'];
  expect(Array.isArray(listed), `${what}: the geometry answer lists its strokes: ${JSON.stringify(answer).slice(0, 800)}`).toBe(true);
  return (listed as JsonObject[]).map((s) => ({ arc: Number(s['arc']), by: String(s['by']), ghost: s['ghost'] === true }));
}
export const arcsOf = (strokes: Stroke[], ghost: boolean): number[] => strokes.filter((s) => s.ghost === ghost).map((s) => s.arc).sort((a, b) => a - b);
