import { createHash } from 'node:crypto';
import type { JsonObject } from '../190/helpers.ts';
import { CLASSES, DEFAULT_CLIMB, DEFAULT_FEEL, type Box, type Form, type Put, type Row, type SideLevel } from './rules.ts';

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
export const FLICKS = 705_600_000;
export const RATES = [30, 60, 120] as const;
export const IFACE = 'physics2d.lib@2';
export const LEVEL_LAYOUT = 'side.level@1';
export const SEED = 939;
export const HERO = 'hero';
export const PAD = 'pad';
export const FULL = 64;

export const FORM: Form = { run: 6, jump: 1.5, climb: DEFAULT_CLIMB, feel: DEFAULT_FEEL };
export const EXIT: Box = { x0: 16, y0: 4, x1: 18, y1: 5 };
export const ROWS: Row[] = [
  { x0: -4, y0: -1, x1: 30, y1: 0, class: 'solid' },
  { x0: 0, y0: 1.8, x1: 4, y1: 2, class: 'one_way' },
  { x0: 10, y0: 0, x1: 10.6, y1: 3, class: 'ladder' },
  { x0: 9.5, y0: 2.8, x1: 13, y1: 3, class: 'one_way' },
  { x0: 14, y0: 3.8, x1: 18, y1: 4, class: 'one_way' },
  { x0: -3, y0: 0, x1: -2, y1: 0.3, class: 'hazard' },
];
export const LEVEL: SideLevel = { rows: ROWS, start: [1, 2.25], half: 0.25, exit: EXIT };

export function levelBytes(rows: readonly Row[]): Buffer {
  const b = Buffer.alloc(8 + 40 * rows.length);
  b.write('SLV1', 0, 'latin1');
  b.writeUInt32LE(rows.length, 4);
  rows.forEach((r, i) => {
    const at = 8 + 40 * i;
    b.writeDoubleLE(r.x0, at);
    b.writeDoubleLE(r.y0, at + 8);
    b.writeDoubleLE(r.x1, at + 16);
    b.writeDoubleLE(r.y1, at + 24);
    b.writeUInt32LE(CLASSES.indexOf(r.class), at + 32);
  });
  return b;
}
export const LEVEL_BYTES = levelBytes(ROWS);
export const LEVEL_ID = sha256(LEVEL_BYTES);
export const OTHER_LEVEL_BYTES = levelBytes(ROWS.slice(0, 5));
export const OTHER_LEVEL_ID = sha256(OTHER_LEVEL_BYTES);

export interface Malformed { name: string; bytes: Buffer; offset: number }
export function malformedLevels(): Malformed[] {
  const edit = (name: string, offset: number, change: (b: Buffer) => Buffer | void): Malformed => {
    const b = Buffer.from(LEVEL_BYTES);
    return { name, bytes: change(b) ?? b, offset };
  };
  const row = (i: number): number => 8 + 40 * i;
  return [
    edit('another magic', 0, (b) => { b.write('SLV2', 0, 'latin1'); }),
    edit('a row cut off', 4, (b) => b.subarray(0, b.length - 8)),
    edit('a count of one row more', 4, (b) => { b.writeUInt32LE(ROWS.length + 1, 4); }),
    edit('y0 of row 1 not a number', row(1) + 8, (b) => { b.writeDoubleLE(NaN, row(1) + 8); }),
    edit('x1 of row 3 at x0', row(3) + 16, (b) => { b.writeDoubleLE(b.readDoubleLE(row(3)), row(3) + 16); }),
    edit('y1 of row 4 under y0', row(4) + 24, (b) => { b.writeDoubleLE(b.readDoubleLE(row(4) + 8) - 1, row(4) + 24); }),
    edit('class 4 on row 2', row(2) + 32, (b) => { b.writeUInt32LE(4, row(2) + 32); }),
    edit('padding set on row 5', row(5) + 36, (b) => { b.writeUInt32LE(1, row(5) + 36); }),
  ];
}

export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { jump: { keys: ['Space'], pad: ['south'] } },
    contexts: { play: ['jump'] },
    sticks: { left: { dead_zone: 0.2 } },
  },
};
export const JUMP_INDEX = 0;

export const UNITS = (id: string = HERO): JsonObject => ({ pos: `${id}.pos`, facing: `${id}.facing`, alive: `${id}.alive`, side: `${id}.side`, hp: `${id}.hp`, self: 0 });
export const ACTIONS: JsonObject = {
  move: { control: PAD, action: 'left', args: 'stick' },
  jump: { control: PAD, action: 'jump', args: 'none' },
  climb: { control: PAD, action: 'left', args: 'stick' },
};
export function sidePlay(o: { level?: string; feel?: JsonObject | null; climb?: number | null } = {}): JsonObject {
  const side: JsonObject = {
    units: UNITS(), regions: { exit: { ...EXIT } }, body: { w: 2 * LEVEL.half, h: 2 * LEVEL.half },
    run: FORM.run, jump: FORM.jump, level: o.level ?? LEVEL_ID,
  };
  if (o.climb !== null) side['climb'] = o.climb ?? FORM.climb;
  if (o.feel !== null) side['feel'] = o.feel ?? { ...FORM.feel };
  return { side, values: { won: `${HERO}.won` }, actions: ACTIONS };
}

export interface Entry { t: number; seq: number; control: string; value: JsonObject; writer: string; player: number }
export function entriesOf(puts: readonly Put[], rate: number, writer = 'bot'): Entry[] {
  const out: Entry[] = [];
  for (const p of [...puts].sort((a, b) => a.step - b.step)) {
    const t = p.step * (FLICKS / rate);
    if (p.stick) out.push({ t, seq: out.length, control: PAD, value: { stick: 'left', x: p.stick[0], y: p.stick[1] }, writer, player: 1 });
    if (p.jump) out.push({ t, seq: out.length, control: PAD, value: { action: JUMP_INDEX, repeat: 0 }, writer, player: 1 });
  }
  return out;
}

export const RUN: Put = { step: 1, stick: [FULL, 0] };
export const ROUTE_RATE = 60;
export const ROUTE_STEPS = 360;
export const ROUTE: Put[] = [RUN, { step: 95, stick: [0, 0] }, { step: 102, stick: [0, FULL] }, { step: 200, stick: [FULL, 0] }, { step: 216, jump: true }];
export function routePolicy(): JsonObject {
  const keys = ROUTE.map((p) => [p.step / ROUTE_RATE, p.stick ? { stick: 'left', x: p.stick[0], y: p.stick[1] } : 'jump']);
  return { policy: { keys: { [PAD]: keys } } };
}
