import { writeGrid, type Graph } from '../925/graphs.ts';
import { UNITS_HEAD, UNIT_RECORD } from './programs.ts';

export interface Need { drift: number; low: number; met: number }
export interface Temperament { weights: number[]; amplitude: number; period: number }
export interface Offer { node: number; slots: number; needs: { need: number; gain: number }[] }
export interface Block { temperament: number | 'all'; from: number; to: number; offers: number[] }
export interface Table { length: number; start: number; decay: number; reach: number; needs: Need[]; temperaments: Temperament[]; offers: Offer[]; schedule: Block[] }
export interface Unit { temperament: number; home: number; start: number[] }
export interface Level { name: string; table: Table; graph: Graph; units: Unit[] }

export const ALL = 0xffffffff;
export const TABLE_HEAD = 64, NEED_BYTES = 24, TEMPERAMENT_BYTES = 144, OFFER_BYTES = 80, BLOCK_BYTES = 280;
export const DAY = { length: 1440, start: 8 } as const;

export function tableBytes(t: Table): Buffer {
  const head = Buffer.alloc(TABLE_HEAD);
  head.write('LIFT', 0, 'latin1');
  head.writeUInt32LE(1, 4);
  [t.length, t.start, t.decay, t.reach].forEach((v, i) => head.writeDoubleLE(v, 8 + 8 * i));
  [t.needs.length, t.temperaments.length, t.offers.length, t.schedule.length].forEach((v, i) => head.writeUInt32LE(v, 40 + 4 * i));
  const needs = Buffer.alloc(NEED_BYTES * t.needs.length);
  t.needs.forEach((n, i) => [n.drift, n.low, n.met].forEach((v, j) => needs.writeDoubleLE(v, NEED_BYTES * i + 8 * j)));
  const temps = Buffer.alloc(TEMPERAMENT_BYTES * t.temperaments.length);
  t.temperaments.forEach((m, i) => {
    m.weights.forEach((w, j) => temps.writeDoubleLE(w, TEMPERAMENT_BYTES * i + 8 * j));
    temps.writeDoubleLE(m.amplitude, TEMPERAMENT_BYTES * i + 128);
    temps.writeDoubleLE(m.period, TEMPERAMENT_BYTES * i + 136);
  });
  const offers = Buffer.alloc(OFFER_BYTES * t.offers.length);
  t.offers.forEach((o, i) => {
    const at = OFFER_BYTES * i;
    offers.writeUInt32LE(o.node, at); offers.writeUInt32LE(o.slots, at + 4); offers.writeUInt32LE(o.needs.length, at + 8);
    o.needs.forEach((n, j) => { offers.writeUInt32LE(n.need, at + 16 + 16 * j); offers.writeDoubleLE(n.gain, at + 24 + 16 * j); });
  });
  const blocks = Buffer.alloc(BLOCK_BYTES * t.schedule.length);
  t.schedule.forEach((b, i) => {
    const at = BLOCK_BYTES * i;
    blocks.writeUInt32LE(b.temperament === 'all' ? ALL : b.temperament, at); blocks.writeUInt32LE(b.offers.length, at + 4);
    blocks.writeDoubleLE(b.from, at + 8); blocks.writeDoubleLE(b.to, at + 16);
    b.offers.forEach((o, j) => blocks.writeUInt32LE(o, at + 24 + 4 * j));
  });
  return Buffer.concat([head, needs, temps, offers, blocks]);
}

export function unitsBytes(us: Unit[]): Buffer {
  const b = Buffer.alloc(UNITS_HEAD + UNIT_RECORD * us.length);
  b.writeUInt32LE(us.length, 0);
  us.forEach((u, i) => {
    const at = UNITS_HEAD + UNIT_RECORD * i;
    b.writeUInt32LE(u.temperament, at); b.writeUInt32LE(u.home, at + 4);
    u.start.forEach((v, j) => b.writeDoubleLE(v, at + 16 + 8 * j));
  });
  return b;
}

export const levelAssets = (l: Level): [Buffer, Buffer, Buffer] => [tableBytes(l.table), l.graph.bytes, unitsBytes(l.units)];
export const totalSlots = (t: Table): number => t.offers.reduce((s, o) => s + o.slots, 0);

export function nodeAt(g: Graph, x: number, z: number): number {
  const i = g.nodes.findIndex((n) => n.cell !== null && n.cell[0] === x && n.cell[1] === z);
  if (i < 0) throw Error(`the graph has no cell (${x}, ${z})`);
  return i;
}
export const corridor = (n: number): Graph => writeGrid({ cell: 1, radius: 0.4, cells: Array.from({ length: n }, (_, x): [number, number] => [x, 0]) });
export const square = (n: number, extra: [number, number][] = []): Graph =>
  writeGrid({ cell: 1, radius: 0.4, cells: [...Array.from({ length: n * n }, (_, i): [number, number] => [i % n, Math.floor(i / n)]), ...extra] });
const calm = (weights: number[]): Temperament => ({ weights, amplitude: 0, period: 6 });
const day = (t: Omit<Table, 'length' | 'start'>): Table => ({ length: DAY.length, start: DAY.start, ...t });

export const HUNGER = { drift: 25, low: 40, met: 90, start: 100, at: 40, hour: 2.4 } as const;
export const HUNGER_OFFERS = { toy: 0, farFood: 1, nearFood: 2 } as const;
export function hungerLevel(): Level {
  const g = corridor(11);
  return {
    name: 'hunger', graph: g,
    table: day({
      decay: 4, reach: 2,
      needs: [{ drift: HUNGER.drift, low: HUNGER.low, met: HUNGER.met }, { drift: 0, low: 10, met: 100 }],
      temperaments: [calm([1, 1])],
      offers: [
        { node: nodeAt(g, 6, 0), slots: 1, needs: [{ need: 1, gain: 1 }] },
        { node: nodeAt(g, 10, 0), slots: 1, needs: [{ need: 0, gain: 1 }] },
        { node: nodeAt(g, 2, 0), slots: 1, needs: [{ need: 0, gain: 1 }] },
      ],
      schedule: [],
    }),
    units: [{ temperament: 0, home: nodeAt(g, 5, 0), start: [HUNGER.start, 30] }],
  };
}

export const WEIGHTS = { bed: 0, toy: 1, rest: 0, play: 1, amplitude: 0.2 } as const;
export function weightsLevel(): Level {
  const g = corridor(11);
  const home = nodeAt(g, 5, 0);
  return {
    name: 'weights', graph: g,
    table: day({
      decay: 4, reach: 2,
      needs: [{ drift: 5, low: 10, met: 100 }, { drift: 5, low: 10, met: 100 }],
      temperaments: [{ weights: [2, 1], amplitude: WEIGHTS.amplitude, period: 6 }, { weights: [1, 2], amplitude: WEIGHTS.amplitude, period: 6 }],
      offers: [
        { node: nodeAt(g, 3, 0), slots: 2, needs: [{ need: WEIGHTS.rest, gain: 10 }] },
        { node: nodeAt(g, 7, 0), slots: 2, needs: [{ need: WEIGHTS.play, gain: 10 }] },
      ],
      schedule: [],
    }),
    units: [{ temperament: 0, home, start: [50, 50] }, { temperament: 1, home, start: [50, 50] }],
  };
}

export const AFFINITY = { decay: 4, add: 8, five: 5, twenty: 20 } as const;
export function pairLevel(): Level {
  const g = corridor(3);
  return {
    name: 'pairs', graph: g,
    table: day({
      decay: AFFINITY.decay, reach: 2,
      needs: [{ drift: 0, low: 10, met: 100 }],
      temperaments: [calm([1])],
      offers: [{ node: nodeAt(g, 1, 0), slots: 3, needs: [{ need: 0, gain: 1 }] }],
      schedule: [],
    }),
    units: [0, 1, 2].map((x) => ({ temperament: 0, home: nodeAt(g, x, 0), start: [100] })),
  };
}

export const SOFAS = { lower: 0, higher: 1, liked: 1, disliked: 2, held: 40 } as const;
export function sofaLevel(): Level {
  const g = corridor(11);
  return {
    name: 'sofas', graph: g,
    table: day({
      decay: 0, reach: 2,
      needs: [{ drift: 0, low: 10, met: 100 }],
      temperaments: [calm([1]), calm([1])],
      offers: [
        { node: nodeAt(g, 1, 0), slots: 1, needs: [{ need: 0, gain: 10 }] },
        { node: nodeAt(g, 9, 0), slots: 1, needs: [{ need: 0, gain: 10 }] },
      ],
      schedule: [{ temperament: 1, from: 0, to: 24, offers: [] }],
    }),
    units: [
      { temperament: 0, home: nodeAt(g, 5, 0), start: [50] },
      { temperament: 1, home: nodeAt(g, 10, 0), start: [100] },
      { temperament: 1, home: nodeAt(g, 0, 0), start: [100] },
    ],
  };
}

export const BED = { toy: 0, bed: 1, from: 22, to: 6, hour: 22 } as const;
export function bedLevel(): Level {
  const g = corridor(11);
  return {
    name: 'bed', graph: g,
    table: day({
      decay: 4, reach: 2,
      needs: [{ drift: 0, low: 10, met: 100 }, { drift: 0, low: 10, met: 100 }],
      temperaments: [calm([1, 1])],
      offers: [
        { node: nodeAt(g, 7, 0), slots: 1, needs: [{ need: 1, gain: 1 }] },
        { node: nodeAt(g, 3, 0), slots: 1, needs: [{ need: 0, gain: 10 }] },
      ],
      schedule: [{ temperament: 'all', from: BED.from, to: BED.to, offers: [BED.bed] }],
    }),
    units: [{ temperament: 0, home: nodeAt(g, 5, 0), start: [100, 50] }],
  };
}

export const BOWL = { bowl: 0, food: 1, slots: 2, units: 8 } as const;
export function bowlLevel(): Level {
  const g = corridor(6);
  return {
    name: 'bowl', graph: g,
    table: day({
      decay: 4, reach: 2,
      needs: [{ drift: 10, low: 40, met: 90 }],
      temperaments: [calm([1])],
      offers: [
        { node: nodeAt(g, 1, 0), slots: BOWL.slots, needs: [{ need: 0, gain: 60 }] },
        { node: nodeAt(g, 4, 0), slots: BOWL.units, needs: [{ need: 0, gain: 60 }] },
      ],
      schedule: [],
    }),
    units: Array.from({ length: BOWL.units }, () => ({ temperament: 0, home: nodeAt(g, 0, 0), start: [30] })),
  };
}

export const LEDGE = { food: 0, water: 1, hunger: 0, thirst: 1, cell: [8, 2] as [number, number], ramp: [[6, 2], [7, 2]] as [number, number][] } as const;
export function ledgeLevel(ramp: boolean): Level {
  const g = square(6, [LEDGE.cell, ...(ramp ? LEDGE.ramp : [])]);
  const need = { drift: 10, low: 40, met: 90 };
  return {
    name: ramp ? 'ledge with a ramp' : 'ledge', graph: g,
    table: day({
      decay: 4, reach: 2,
      needs: [need, need],
      temperaments: [calm([1, 1])],
      offers: [
        { node: nodeAt(g, 1, 1), slots: 4, needs: [{ need: LEDGE.hunger, gain: 60 }] },
        { node: nodeAt(g, LEDGE.cell[0], LEDGE.cell[1]), slots: 4, needs: [{ need: LEDGE.thirst, gain: 60 }] },
      ],
      schedule: [],
    }),
    units: [[0, 0], [2, 3], [5, 5]].map(([x, z]) => ({ temperament: 0, home: nodeAt(g, x!, z!), start: [100, 100] })),
  };
}

export const HOME = { units: 16, temperaments: 4, needs: 4, below: 20, for: 1, runs: 20, seed: 6005 } as const;
const NEEDS4: Need[] = Array.from({ length: 4 }, () => ({ drift: 10, low: 40, met: 90 }));
const TEMPERS4: Temperament[] = Array.from({ length: 4 }, (_, t) => ({ weights: [0, 1, 2, 3].map((n) => (n === t ? 3 : 1)), amplitude: 0.2, period: 6 }));
const single = (node: number, need: number, slots: number): Offer => ({ node, slots, needs: [{ need, gain: 60 }] });
const pair = (node: number, need: number, slots: number): Offer => ({ node, slots, needs: [{ need, gain: 35 }, { need: (need + 1) % 4, gain: 35 }] });

export function homeLevel(oneSlot: boolean): Level {
  const g = square(8);
  const at = (x: number, z: number): number => nodeAt(g, x, z);
  const offers = oneSlot
    ? [single(at(0, 0), 0, 1), single(at(7, 0), 1, 16), single(at(7, 7), 2, 16), single(at(0, 7), 3, 16), pair(at(7, 3), 1, 16), pair(at(4, 7), 2, 16)]
    : [single(at(0, 0), 0, 16), single(at(7, 0), 1, 16), single(at(7, 7), 2, 16), single(at(0, 7), 3, 16),
      pair(at(3, 0), 0, 16), pair(at(7, 3), 1, 16), pair(at(4, 7), 2, 16), pair(at(0, 4), 3, 16)];
  return {
    name: oneSlot ? 'one food slot' : 'home', graph: g,
    table: day({ decay: 4, reach: 2, needs: NEEDS4, temperaments: TEMPERS4, offers, schedule: [] }),
    units: Array.from({ length: HOME.units }, (_, u) => ({ temperament: u % 4, home: at(4, 4), start: [100 - 2 * u, 90, 80, 70] })),
  };
}

export const CROWD = { units: 256, side: 16 } as const;
export function crowdLevel(): Level {
  const g = square(CROWD.side);
  const at = (x: number, z: number): number => nodeAt(g, x, z);
  const offers = [single(at(0, 0), 0, 16), single(at(15, 0), 1, 16), single(at(15, 15), 2, 16), single(at(0, 15), 3, 16),
    pair(at(7, 0), 0, 16), pair(at(15, 7), 1, 16), pair(at(8, 15), 2, 16), pair(at(0, 8), 3, 16)];
  return {
    name: 'crowd', graph: g,
    table: day({ decay: 4, reach: 2, needs: NEEDS4, temperaments: TEMPERS4, offers, schedule: [] }),
    units: Array.from({ length: CROWD.units }, (_, u) => ({ temperament: u % 4, home: at(u % CROWD.side, Math.floor(u / CROWD.side)), start: [100, 90, 80, 70] })),
  };
}

export const gameHourStep = (hour: number, rate: number): number => Math.round((hour * rate * DAY.length) / 24);
