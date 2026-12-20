import type { JsonObject, Part, Point } from '../5949/helpers.ts';

export { TIMEOUT, film2d, inconclusive, live, partsOf, pixelHash, useDir, useGpu, pageWithNoneOfTheKinds, look, type Draw, type Image, type JsonObject, type Part, type Point } from '../5949/helpers.ts';

export const AC = { 1: 'AC1 #6065.9f0ef49f', 2: 'AC2 #6065.c6ffc928' } as const;

const PAGE: Point = [640, 400];
const GROWN = 2;
const WITHIN_PX = 0.5;
const WITHIN_PX_ON_SNAPPED_ROWS = 2;

type Grown = 'marks@1' | 'axis@1' | 'series@1' | 'text@1' | 'rect@1';
const ROLES: Record<Grown, string> = { 'marks@1': 'points_red', 'axis@1': 'axis_blue', 'series@1': 'series_green', 'text@1': 'text_black', 'rect@1': 'rect_yellow' };
export const ANCHORS: Record<Grown, Point> = { 'marks@1': [20, 20], 'axis@1': [340, 20], 'series@1': [20, 220], 'text@1': [340, 220.5], 'rect@1': [300, 180] };

function column(dtype: 'f64' | 'i64', values: number[]): JsonObject {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => (dtype === 'f64' ? bytes.writeDoubleLE(v, i * 8) : bytes.writeBigInt64LE(BigInt(v), i * 8)));
  return { dtype, len: values.length, data: bytes.toString('base64') };
}
const scale = (range: Point): JsonObject => ({ type: 'linear', domain: [0, 5], range, nice: false });
const fill = (kind: Grown): JsonObject => ({ fill: { role: ROLES[kind] } });
export type Scaling = 'none' | 'one' | 'two';
const SCALES: Record<Scaling, number[] | null> = { none: null, one: [1, 1, 1], two: [GROWN, GROWN, 1] };
function item(id: string, kind: string, params: JsonObject, pos: Point, scaling: Scaling): [string, JsonObject] {
  const factor = SCALES[scaling];
  return [id, { id, kind, name: id, params, at: { pos: [...pos, 0], ...(factor ? { scale: factor } : {}) } }];
}

const VALUES = [0, 1.25, 2.5, 3.75, 5];
const SERIES_AT = [0, 83, 103, 143, 163, 241];
const SERIES_VALUES = [0, 0, 1, 1, 0, 0];

export function chart(scaling: Scaling): JsonObject {
  const own = (kind: Grown): Point => ANCHORS[kind];
  const items = [
    item('across', 'scale@1', scale([10, 130]), [0, 0], 'none'),
    item('up', 'scale@1', scale([70, 10]), [0, 0], 'none'),
    item('points', 'marks@1', {
      mark: 'point', n: VALUES.length, columns: { x: column('f64', VALUES), y: column('f64', VALUES) },
      encode: { x: { column: 'x', scale: 'across' }, y: { column: 'y', scale: 'up' }, size: 12 }, paint: fill('marks@1'),
    }, own('marks@1'), scaling),
    item('axis', 'axis@1', { scale: 'across', side: 'bottom', at: 40.5, role: ROLES['axis@1'] }, own('axis@1'), scaling),
    item('line', 'series@1', {
      t: column('i64', SERIES_AT), v: column('f64', SERIES_VALUES), window: [0, 280], marks: ['line'], box: [10, 10, 70, 50], role: ROLES['series@1'],
    }, own('series@1'), scaling),
    item('words', 'text@1', { text: 'LH', size: 30, paint: fill('text@1') }, own('text@1'), scaling),
    item('box', 'rect@1', { box: [0, 0, 20, 15], paint: fill('rect@1') }, own('rect@1'), scaling),
  ];
  return {
    format: 1, id: 'scaled', profile: 'figure', title: 'scaled', description: 'scaled', size: PAGE,
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map(([key, value], i) => [key, { ...value, layer: 'main', order: `a${i}` }])),
  };
}

const px = (v: number): string => v.toFixed(2);
const onSnappedRows = (part: Part): boolean => part.kind === 'text@1' || (part.kind === 'axis@1' && part.name.startsWith('label'));
export function notTwiceAboutThePosition(seen: Part[], whole: Part[]): string[] {
  const failures: string[] = [];
  for (const one of whole) {
    const what = `${one.kind} ${one.name}`;
    const two = seen.find((p) => p.kind === one.kind && p.name === one.name);
    if (!two) { failures.push(`${what}: not in the scaled picture`); continue; }
    const anchor = ANCHORS[one.kind];
    const grown: Point = [anchor[0] + GROWN * (one.center[0] - anchor[0]), anchor[1] + GROWN * (one.center[1] - anchor[1])];
    const reach = [WITHIN_PX, onSnappedRows(one) ? WITHIN_PX_ON_SNAPPED_ROWS : WITHIN_PX];
    if (grown.some((v, c) => Math.abs(two.center[c]! - v) > reach[c]!)) {
      failures.push(`${what}: centered at (${two.center.map(px).join(', ')}) px, twice its distance from its position is (${grown.map(px).join(', ')})`);
    }
    for (const [name, size] of Object.entries(one.sizes)) {
      const reachOfSize = onSnappedRows(one) && name === 'height' ? WITHIN_PX_ON_SNAPPED_ROWS : WITHIN_PX;
      if (Math.abs(two.sizes[name]! - GROWN * size) > reachOfSize) failures.push(`${what}: ${name} ${px(two.sizes[name]!)} px, twice its size is ${px(GROWN * size)}`);
    }
  }
  const extra = seen.filter((p) => !whole.some((w) => w.kind === p.kind && w.name === p.name));
  return [...failures, ...extra.map((p) => `${p.kind} ${p.name}: in the scaled picture only`)];
}
