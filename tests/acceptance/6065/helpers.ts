import type { JsonObject, JsonValue, Point } from '../1374/helpers.ts';
import type { Part } from '../5949/helpers.ts';

export { TIMEOUT, inconclusive, useDir, type Image, type JsonObject, type Point } from '../1374/helpers.ts';
export { film2d, live, pageWithNoneOfTheKinds, partsOf, pixelHash, useGpu, type Draw, type Part } from '../5949/helpers.ts';

export const AC = { 1: 'AC1 #6065.9f0ef49f', 2: 'AC2 #6065.c6ffc928' } as const;

export const PAGE: Point = [640, 400];
const CENTER: Point = [320, 200];
export const POS: Point = [40, 10];
const TWICE = 2;
const WITHIN_PX = 0.5;

export const KINDS = ['marks@1', 'axis@1', 'series@1', 'text@1'] as const;
const ROLES = { points: 'points_red', axis: 'axis_blue', series: 'series_green', text: 'text_black', rect: 'rect_yellow' } as const;

function column(dtype: 'f64' | 'i64', values: number[]): JsonObject {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => (dtype === 'f64' ? bytes.writeDoubleLE(v, i * 8) : bytes.writeBigInt64LE(BigInt(v), i * 8)));
  return { dtype, len: values.length, data: bytes.toString('base64') };
}
const scale = (range: Point): JsonObject => ({ type: 'linear', domain: [0, 5], range, nice: false });
const fill = (role: string): JsonObject => ({ fill: { role } });

const VALUES = [0, 1.25, 2.5, 3.75, 5];
const SERIES_AT = [0, 83, 103, 143, 163, 241];
const SERIES_VALUES = [0, 0, 1, 1, 0, 0];
const AXIS_AT = 166.875;

export type ItemScale = [number, number, number] | null;
export interface Variant { scale: ItemScale; textSize?: number; camera?: boolean }

const at = (itemScale: ItemScale): JsonObject => ({ pos: [...POS, 0], ...(itemScale ? { scale: itemScale } : {}) });
export function items(variant: Variant): JsonObject {
  const grown = (id: string, kind: string, params: JsonObject): [string, JsonObject] => [id, { id, kind, name: id, params, at: at(variant.scale) }];
  const still = (id: string, kind: string, params: JsonObject): [string, JsonObject] => [id, { id, kind, name: id, params, at: { pos: [0, 0, 0] } }];
  const camera: [string, JsonObject][] = variant.camera
    ? [still('cam', 'camera@1', { projection: 'orthographic', target: [(POS[0] + CENTER[0]) / TWICE, (POS[1] + CENTER[1]) / TWICE, 0], view_width: PAGE[0] / TWICE })]
    : [];
  const listed: [string, JsonObject][] = [
    still('across', 'scale@1', scale([10, 90])),
    still('up', 'scale@1', scale([170, 90])),
    still('along', 'scale@1', scale([120, 260])),
    grown('axis', 'axis@1', { scale: 'along', side: 'bottom', at: AXIS_AT, role: ROLES.axis }),
    grown('points', 'marks@1', {
      mark: 'point', n: VALUES.length, columns: { x: column('f64', VALUES), y: column('f64', VALUES) },
      encode: { x: { column: 'x', scale: 'across' }, y: { column: 'y', scale: 'up' }, size: 12 }, paint: fill(ROLES.points),
    }),
    grown('line', 'series@1', { t: column('i64', SERIES_AT), v: column('f64', SERIES_VALUES), window: [0, 280], marks: ['line'], box: [150, 10, 70, 50], role: ROLES.series }),
    grown('words', 'text@1', { text: 'LH', size: variant.textSize ?? 60, paint: fill(ROLES.text) }),
    grown('box', 'rect@1', { box: [250, 90, 40, 30], paint: fill(ROLES.rect) }),
    ...camera,
  ];
  return {
    format: 1, id: 'scaled', profile: 'figure', title: 'scaled', description: 'scaled', size: PAGE, ...(variant.camera ? { camera: 'cam' } : {}),
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(listed.map(([key, value], i) => [key, { ...value, layer: 'main', order: `a${i}` } as JsonValue])),
  };
}

export const EVERY_PART = [
  'marks@1 point 1', 'marks@1 point 2', 'marks@1 point 3', 'marks@1 point 4', 'marks@1 point 5',
  'axis@1 line and ticks', 'axis@1 label 1', 'axis@1 label 2', 'axis@1 label 3', 'axis@1 label 4', 'axis@1 label 5', 'axis@1 label 6', 'axis@1 labels on average',
  'series@1 line', 'text@1 glyphs', 'rect@1 box',
];

export const landedAboutThePosition = (p: Point): Point => [POS[0] + TWICE * (p[0] - POS[0]), POS[1] + TWICE * (p[1] - POS[1])];
const px = (v: number): string => v.toFixed(2);
export function offTwiceAboutThePosition(seen: Part[], atScaleOne: Part[]): string[] {
  const failures: string[] = [];
  for (const one of atScaleOne) {
    const what = `${one.kind} ${one.name}`;
    const two = seen.find((p) => p.kind === one.kind && p.name === one.name);
    if (!two) { failures.push(`${what}: not in the scaled picture`); continue; }
    const landed = landedAboutThePosition(one.center);
    if (landed.some((v, c) => Math.abs(two.center[c]! - v) > WITHIN_PX)) {
      failures.push(`${what}: centered at (${two.center.map(px).join(', ')}) px, twice its distance from the item's position is (${landed.map(px).join(', ')})`);
    }
    for (const [name, size] of Object.entries(one.sizes)) {
      if (Math.abs(two.sizes[name]! - TWICE * size) > WITHIN_PX) failures.push(`${what}: ${name} ${px(two.sizes[name]!)} px, twice its size is ${px(TWICE * size)}`);
    }
  }
  const extra = seen.filter((p) => !atScaleOne.some((w) => w.kind === p.kind && w.name === p.name));
  return [...failures, ...extra.map((p) => `${p.kind} ${p.name}: in the scaled picture only`)];
}

export const partNames = (parts: Part[]): string[] => parts.map((p) => `${p.kind} ${p.name}`);
