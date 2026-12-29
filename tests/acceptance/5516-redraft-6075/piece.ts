import type { JsonObject } from '../172/helpers.ts';

export const DOCUMENT_ID = '01JB5516000000000000000001';
export const RULES = 'rules';
export const ACTIONS = ['fire', 'guard', 'walk'] as const;
export const FLICKS_PER_STEP = 11_760_000;
export const LEVELS = ['held', 'tilt_x', 'tilt_y'] as const;

const FIRE = 0;
const LEFT = 0;
const TAG = { action: 0, stick: 1, release: 3 } as const;
const READS_AT = 0;
const WRITES_AT = 16_384;
const LEVEL_AT = { held: WRITES_AT, tilt_x: WRITES_AT + 8, tilt_y: WRITES_AT + 16 } as const;
const FIRST_VALUE_AT = 16;
const ENTRY_BYTES = 24;

const unsigned = (n: number): number[] => {
  const out: number[] = [];
  let left = n;
  do {
    const low = left & 0x7f;
    left >>>= 7;
    out.push(left ? low | 0x80 : low);
  } while (left);
  return out;
};
const signed = (n: number): number[] => {
  const out: number[] = [];
  let left = n;
  for (;;) {
    const low = left & 0x7f;
    left >>= 7;
    if ((left === 0 && !(low & 0x40)) || (left === -1 && (low & 0x40))) return [...out, low];
    out.push(low | 0x80);
  }
};
const section = (id: number, body: number[]): number[] => [id, ...unsigned(body.length), ...body];
const list = (items: number[][]): number[] => [...unsigned(items.length), ...items.flat()];
const named = (name: string): number[] => [...unsigned(name.length), ...Buffer.from(name, 'latin1')];
const sized = (body: number[]): number[] => [...unsigned(body.length), ...body];

const COUNT = 1;
const ENTRY = 2;
const AT = 3;
const ADD = 0x6a;
const MULTIPLY = 0x6c;
const EQUAL = 0x46;
const AT_LEAST = 0x4f;
const AND = 0x71;
const END = 0x0b;
const BLOCK = [0x02, 0x40];
const LOOP = [0x03, 0x40];
const IF = [0x04, 0x40];
const constant = (n: number): number[] => [0x41, ...signed(n)];
const get = (local: number): number[] => [0x20, local];
const set = (local: number): number[] => [0x21, local];
const branch = (depth: number): number[] => [0x0c, depth];
const branchIf = (depth: number): number[] => [0x0d, depth];
const load = (offset: number): number[] => [0x28, 0x02, ...unsigned(offset)];
const store = (address: number, value: number[]): number[] => [...constant(address), ...value, 0x36, 0x02, 0x00];
const onEntry = (tag: number, index: number, then: number[]): number[] => [
  ...get(AT), ...load(0), ...constant(tag), EQUAL, ...get(AT), ...load(4), ...constant(index), EQUAL, AND, ...IF, ...then, END,
];

function levelsProgram(): Buffer {
  const step = [
    ...constant(READS_AT), ...load(0), ...set(COUNT),
    ...BLOCK, ...LOOP,
    ...get(ENTRY), ...get(COUNT), AT_LEAST, ...branchIf(1),
    ...get(ENTRY), ...constant(ENTRY_BYTES), MULTIPLY, ...constant(READS_AT + FIRST_VALUE_AT), ADD, ...set(AT),
    ...onEntry(TAG.action, FIRE, store(LEVEL_AT.held, constant(1))),
    ...onEntry(TAG.release, FIRE, store(LEVEL_AT.held, constant(0))),
    ...onEntry(TAG.stick, LEFT, [...store(LEVEL_AT.tilt_x, [...get(AT), ...load(8)]), ...store(LEVEL_AT.tilt_y, [...get(AT), ...load(12)])]),
    ...get(ENTRY), ...constant(1), ADD, ...set(ENTRY),
    ...branch(0),
    END, END,
  ];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, list([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, list([[0x00], [0x00]])),
    ...section(5, list([[0x01, 0x01, 0x01]])),
    ...section(6, list([[0x7f, 0x00, ...constant(READS_AT), END], [0x7f, 0x00, ...constant(WRITES_AT), END]])),
    ...section(7, list([
      [...named('memory'), 0x02, 0x00], [...named('reads_at'), 0x03, 0x00], [...named('writes_at'), 0x03, 0x01],
      [...named('init'), 0x00, 0x00], [...named('step'), 0x00, 0x01],
    ])),
    ...section(10, list([sized([0x00, END]), sized([0x01, 0x03, 0x7f, ...step, END])])),
  ]);
}

const rect = (id: string, order: string, role: string, box: number[], fill: string): JsonObject =>
  ({ id, kind: 'rect@1', name: id, order, role, params: { box, paint: { fill: { role: fill } } }, at: { pos: [0, 0, 0] } });

export function heldPiece(keep: (bytes: Buffer) => string): JsonObject {
  const program = keep(levelsProgram());
  return {
    format: 1, id: DOCUMENT_ID, profile: 'film', title: 'Two pads and a key', description: 'A piece the #5516 acceptance tests play with pads that come and go.',
    size: [320, 180], camera: 'cam', seed: 5516, transport: { span: '2s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
      back: rect('back', 'a0001', 'decoration', [0, 0, 320, 180], 'ground'),
      band: rect('band', 'a0002', 'decoration', [0, 120, 320, 60], 'ink'),
      [RULES]: {
        id: RULES, kind: 'logic@1', name: 'Held levels', order: 'a0003',
        params: { program, step_rate: 60, reads: ['moves'], writes: Object.fromEntries(LEVELS.map((level) => [level, { type: 'i32', count: 1 }])) },
      },
    },
    controls: {
      moves: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: {
          fire: { pad: ['south'], release: true, key_repeat: { delay: 0.4, rate: 10 } },
          guard: { pad: ['east'], release: true },
          walk: { keys: ['KeyW'], release: true },
        },
        contexts: { play: [...ACTIONS] },
        sticks: { left: { dead_zone: 0.2 } },
        triggers: { r2: { dead_zone: 0.05 } },
      },
    },
    assets: { levels_program: { sha256: program, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #5516 acceptance tests at test time.' } } },
  };
}
