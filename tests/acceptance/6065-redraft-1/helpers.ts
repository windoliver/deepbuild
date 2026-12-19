import { type Draw, type Image, type JsonObject, type Part, type Point, PAGE, film2d, live, partsOf, pixelHash } from '../5949/helpers.ts';

export { TIMEOUT, inconclusive, useDir, useGpu } from '../5949/helpers.ts';
export { film2d, live, partsOf, pixelHash, type Draw, type Image, type Part };

export const AC = { 1: 'AC1 #6065.9f0ef49f', 2: 'AC2 #6065.c6ffc928' } as const;

const ZOOM = 2;
const WITHIN_PX = 0.5;
export type ItemScale = [number, number, number] | undefined;
export const TWICE: ItemScale = [2, 2, 1];

const INKS = { marks: 'points_red', axis: 'axis_blue', series: 'series_green', text: 'text_black', disc: 'points_red' } as const;
const POSITIONS = { axis: [200, 20], marks: [20, 20], series: [380, 20], text: [420, 200.5] } as const satisfies Record<string, Point>;
export const POSITION_OF: Record<string, Point> = { marks: POSITIONS.marks, axis: POSITIONS.axis, series: POSITIONS.series, text: POSITIONS.text };

const VALUES = [0, 1.25, 2.5, 3.75, 5];
const SERIES_AT = [0, 83, 103, 143, 163, 241];
const SERIES_VALUES = [0, 0, 1, 1, 0, 0];

function column(dtype: 'f64' | 'i64', values: number[]): JsonObject {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => (dtype === 'f64' ? bytes.writeDoubleLE(v, i * 8) : bytes.writeBigInt64LE(BigInt(v), i * 8)));
  return { dtype, len: values.length, data: bytes.toString('base64') };
}
const scaleItem = (range: Point): JsonObject => ({ type: 'linear', domain: [0, 5], range, nice: false });
const fill = (role: string): JsonObject => ({ fill: { role } });
const item = (id: string, kind: string, params: JsonObject, pos: Point, scale: ItemScale): [string, JsonObject] => [
  id, { id, kind, name: id, params, at: { pos: [...pos, 0], ...(scale ? { scale } : {}) } },
];

function page(id: string, items: [string, JsonObject][]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: id, description: id, size: PAGE,
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map(([key, value], i) => [key, { ...value, layer: 'main', order: `a${i}` }])),
  };
}

export function chart(scale: ItemScale): JsonObject {
  return page('chart', [
    item('across', 'scale@1', scaleItem([10, 70]), [0, 0], undefined),
    item('up', 'scale@1', scaleItem([70, 10]), [0, 0], undefined),
    item('axis', 'axis@1', { scale: 'across', side: 'bottom', at: 40.875, role: INKS.axis }, POSITIONS.axis, scale),
    item('points', 'marks@1', {
      mark: 'point', n: VALUES.length, columns: { x: column('f64', VALUES), y: column('f64', VALUES) },
      encode: { x: { column: 'x', scale: 'across' }, y: { column: 'y', scale: 'up' }, size: 12 }, paint: fill(INKS.marks),
    }, POSITIONS.marks, scale),
    item('line', 'series@1', {
      t: column('i64', SERIES_AT), v: column('f64', SERIES_VALUES), window: [0, 280], marks: ['line'], box: [0, 0, 70, 50], role: INKS.series,
    }, POSITIONS.series, scale),
    item('words', 'text@1', { text: 'LH', size: 40, paint: fill(INKS.text) }, POSITIONS.text, scale),
  ]);
}

export const pageWithNoneOfTheKinds = (): JsonObject => page('control', [
  item('disc', 'circle@1', { center: [300.3, 200.7], r: 41.3, paint: fill(INKS.disc) }, [0, 0], undefined),
]);

const KIND_OF_PART: Record<string, string> = { 'marks@1': 'marks', 'axis@1': 'axis', 'series@1': 'series', 'text@1': 'text' };
export const KINDS = Object.keys(KIND_OF_PART);
export const EVERY_PART = [
  'marks@1 point 1', 'marks@1 point 2', 'marks@1 point 3', 'marks@1 point 4', 'marks@1 point 5',
  'axis@1 line and ticks', 'axis@1 label 1', 'axis@1 label 2', 'axis@1 label 3', 'axis@1 label 4', 'axis@1 label 5', 'axis@1 label 6', 'axis@1 labels on average',
  'series@1 line', 'text@1 glyphs',
];

const px = (v: number): string => v.toFixed(2);
export function offTwiceAboutItsPosition(seen: Part[], unscaled: Part[]): string[] {
  const failures: string[] = [];
  for (const one of unscaled) {
    const what = `${one.kind} ${one.name}`;
    const two = seen.find((p) => p.kind === one.kind && p.name === one.name);
    if (!two) { failures.push(`${what}: not in the scaled picture`); continue; }
    const origin = POSITION_OF[KIND_OF_PART[one.kind]!]!;
    const grown = one.center.map((v, c) => origin[c]! + ZOOM * (v - origin[c]!));
    if (grown.some((v, c) => Math.abs(two.center[c]! - v) > WITHIN_PX)) {
      failures.push(`${what}: centered at (${two.center.map(px).join(', ')}) px, twice its distance from the item's position is (${grown.map(px).join(', ')})`);
    }
    for (const [name, size] of Object.entries(one.sizes)) {
      if (Math.abs(two.sizes[name]! - ZOOM * size) > WITHIN_PX) failures.push(`${what}: ${name} ${px(two.sizes[name]!)} px, twice its size is ${px(ZOOM * size)}`);
    }
  }
  const extra = seen.filter((p) => !unscaled.some((w) => w.kind === p.kind && w.name === p.name));
  return [...failures, ...extra.map((p) => `${p.kind} ${p.name}: in the scaled picture only`)];
}
