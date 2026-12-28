import type { JsonObject, JsonValue } from './judges.ts';

export type V3 = [number, number, number];
const SIZE: [number, number] = [1920, 1080];
const secs = (s: number): string => `${s}s`;

function film(title: string, span: number, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const all: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
    ...items,
  };
  const out: JsonObject = {};
  Object.entries(all).forEach(([id, item], k) => { out[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'film', title, description: `${title}: a #3266 acceptance fixture.`, size: SIZE, safe: 24,
    transport: { frame_rate: '24/1', span: secs(span) }, requires: { modules: { motion: '^1' } }, camera: 'cam',
    shots: { whole: { start: '0s', end: secs(span), camera: 'cam', move: 'hold', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
    ...extra, items: out,
  };
}

export const square = (x: number, y: number): JsonObject =>
  ({ kind: 'rect@1', params: { box: [-20, -20, 40, 40], paint: { fill: { role: 'ink' } } }, at: { pos: [x, y, 0] } });
const circle = (x: number, y: number): JsonObject =>
  ({ kind: 'circle@1', params: { center: [0, 0], r: 20, paint: { fill: { role: 'accent' } } }, at: { pos: [x, y, 0] } });

export function linear(target: string, type: string, keys: [number, JsonValue][]): JsonObject {
  return {
    target, type,
    keys: Object.fromEntries(keys.map(([t, value], i) => [`k${i}`, { t: secs(t), value, interp: i === keys.length - 1 ? 'hold' : 'linear' }])),
  };
}

export const CARRY = { from: 200, to: 600, y: 540, by: 400, span: 2 } as const;
const carried = (x: number): V3 => [x, CARRY.y, 0];
export const carryByCue = (): JsonObject => film('A square carried by a cue', CARRY.span, {
  sq: square(CARRY.from, CARRY.y),
  list: { kind: 'cues@1', params: { cues: [{ id: 'carry', targets: ['sq'], span: '1s', ease: 'linear', set: { 'at/pos': carried(CARRY.to) } }] } },
});
export const carryByChannel = (): JsonObject => film('A square carried by a channel', CARRY.span, { sq: square(CARRY.from, CARRY.y) }, {
  channels: { carry: linear('items/sq/at/pos', 'vec3', [[0, carried(CARRY.from)], [1, carried(CARRY.to)]]) },
});
export const carryByDriver = (): JsonObject => film('A square carried by a driver', CARRY.span, { sq: square(CARRY.from, CARRY.y) }, {
  drivers: { carry: { target: 'items/sq/at/pos/0', expr: `${CARRY.from} + ${CARRY.by} * min(max(t, 0), 1)`, vars: { t: 'time' } } },
});

export const TURN = { deg: 90, scale: 1.5, span: 2 } as const;
export const turnDoc = (deg: number): JsonObject => film(`A square turned ${deg}°`, TURN.span, { sq: square(960, 540) }, {
  channels: { turn: linear('items/sq/at/rot/2', 'angle', [[0, 0], [1, deg]]) },
});
export const growDoc = (): JsonObject => film('A square grown to 1.5', TURN.span, { sq: square(960, 540) }, {
  channels: { grow: linear('items/sq/at/scale', 'vec3', [[0, [1, 1, 1]], [1, [TURN.scale, TURN.scale, 1]]]) },
});

export const ORDER = { circle: [0, 1], square: 1, early: 0.8, overlap: 0.2, span: 3 } as const;
export const ordersDoc = (squareStart: number): JsonObject => film(`A circle then a square from ${squareStart} s`, ORDER.span, {
  ci: circle(200, 300), sq: square(200, 700),
}, {
  channels: {
    circle: linear('items/ci/at/pos', 'vec3', [[ORDER.circle[0], [200, 300, 0]], [ORDER.circle[1], [400, 300, 0]]]),
    square: linear('items/sq/at/pos', 'vec3', [[squareStart, [200, 700, 0]], [squareStart + 1, [400, 700, 0]]]),
  },
});

export const BACK = { from: 200, to: 600, peak: 400, span: 3 } as const;
export const thereAndBackDoc = (): JsonObject => film('A square there and back', BACK.span, { sq: square(BACK.from, 540) }, {
  channels: { trip: linear('items/sq/at/pos', 'vec3', [[0, [BACK.from, 540, 0]], [1, [BACK.to, 540, 0]], [2, [BACK.from, 540, 0]]]) },
});

export const CAR = { shot: 'far_side', from: -3, to: 3, span: 2 } as const;
export function carDoc(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, -10], target: [0, 0, 0], fov: 40 } },
    car: { kind: 'mark.box@1', params: { size: [2, 1, 1] }, at: { pos: [CAR.from, 0, 0] } },
  };
  const out: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { out[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'film', title: 'A car seen from the far side', description: 'A car seen from the far side: a #3266 acceptance fixture.',
    size: SIZE, safe: 24, transport: { frame_rate: '24/1', span: secs(CAR.span) }, requires: { modules: { scene3d: '^1', motion: '^1' } }, camera: 'cam',
    shots: { [CAR.shot]: { start: '0s', end: secs(CAR.span), camera: 'cam', move: 'hold', keyed: true } },
    channels: { drive: linear('items/car/at/pos', 'vec3', [[0, [CAR.from, 0, 0]], [1, [CAR.to, 0, 0]]]) },
    items: out,
  };
}

export const DOOR = { x: 1500, near: 200, far: 500, y: 540, span: 2 } as const;
export const doorDoc = (toward: boolean): JsonObject => {
  const [a, b] = toward ? [DOOR.x - DOOR.far, DOOR.x - DOOR.near] : [DOOR.x - DOOR.near, DOOR.x - DOOR.far];
  return film(toward ? 'A square walking to the door' : 'A square walking from the door', DOOR.span, {
    door: { kind: 'rect@1', params: { box: [-40, -100, 80, 200], paint: { fill: { role: 'accent' } } }, at: { pos: [DOOR.x, DOOR.y, 0] } },
    sq: square(a, DOOR.y),
  }, { channels: { walk: linear('items/sq/at/pos', 'vec3', [[0, [a, DOOR.y, 0]], [1, [b, DOOR.y, 0]]]) } });
};

export const BUDGET = { readings: 64, span: 60, step: 0.875, by: 100, ms: 20 } as const;
export const budgetIds = (): string[] => Array.from({ length: BUDGET.readings }, (_, k) => `sq_${String(k).padStart(2, '0')}`);
export function budgetDoc(): JsonObject {
  const ids = budgetIds();
  const items: Record<string, JsonObject> = {};
  const channels: JsonObject = {};
  ids.forEach((id, k) => {
    const x = 100 + 200 * (k % 8);
    const y = 100 + 110 * Math.floor(k / 8);
    items[id] = square(x, y);
    channels[`move_${id}`] = linear(`items/${id}/at/pos`, 'vec3', [[k * BUDGET.step, [x, y, 0]], [k * BUDGET.step + BUDGET.step, [x + BUDGET.by, y, 0]]]);
  });
  return film('Sixty-four squares over a minute', BUDGET.span, items, { channels });
}

export const band = (x: number, within: number): [number, number] => [x - within, x + within];
export const moves = (dir: string, by: [number, number]): JsonObject => ({ moves: { dir, by } });
export const toward = (id: string): JsonObject => ({ moves: { toward: id } });
export const turns = (dir: string, by: [number, number]): JsonObject => ({ turns: { dir, by } });
export const grows = (by: [number, number]): JsonObject => ({ grows: { by } });
export const of = (id: string, reading: JsonObject): JsonObject => ({ of: id, ...reading });
export const order = (a: JsonObject, b: JsonObject, rel: string): JsonObject => ({ order: { a, b, rel } });
