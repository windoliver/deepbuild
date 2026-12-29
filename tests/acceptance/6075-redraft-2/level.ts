import { createHash } from 'node:crypto';

export type Obj = { [key: string]: any };
type Box = [number, number, number, number];

export const DOC_SIZE: [number, number] = [1280, 720];
export const SHELL_ID = 'game';
export const RULES = 'rules';
export const MOVES = 'moves';
export const TRANSITION = 6;
const ulid = (n: number): string => `01JB6075R2${String(n).padStart(16, '0')}`;
export const DOC = ulid(1);

export const KEYS = { right: 'KeyD', left: 'KeyA', Finish: 'KeyF' } as const;
export type ActionName = keyof typeof KEYS;
export const AS_WRITTEN: ActionName[] = ['right', 'left', 'Finish'];
export const REORDERED: ActionName[] = ['left', 'Finish', 'right'];
export const byName = (name: ActionName): number => Object.keys(KEYS).sort().indexOf(name);
export const actionOfKey = (key: string): ActionName | undefined => (Object.keys(KEYS) as ActionName[]).find((a) => KEYS[a] === key);

export const PRESSES: { action: ActionName; at: number }[] = [
  { action: 'right', at: 30 }, { action: 'left', at: 60 }, { action: 'right', at: 90 }, { action: 'Finish', at: 120 },
];
export const LEVEL_POLICY = {
  actions: Object.fromEntries((Object.keys(KEYS) as ActionName[]).map((a) => [a, PRESSES.filter((p) => p.action === a).map((p) => p.at)])),
  span: 600,
};
export const MOVES_SCRIPT = [{ activate: 'start_button' }, { play: true }];
export const pressAt = (levelStep: number): { action: ActionName; at: number } | undefined => [...PRESSES].reverse().find((p) => p.at <= levelStep);

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

const WRITES_AT = 16384;
const ENTRIES = 0;
const FIRST_TAG = 16;
const FIRST_ACTION = 20;
const DONE = WRITES_AT;
const TALLY = WRITES_AT + 4;
const CLOCK = WRITES_AT + 8;

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];
const store = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const [ADD, MUL, EQ, EQZ, AND] = [0x6a, 0x6c, 0x46, 0x45, 0x71];
const IF = [0x04, 0x40];
const END = 0x0b;

function rulesProgram(): Buffer {
  const step = [
    ...load(ENTRIES), ...load(FIRST_TAG), EQZ, AND, ...IF,
    ...store(TALLY, [...load(TALLY), ...i32(4), MUL, ...load(FIRST_ACTION), ADD, ...i32(1), ADD]),
    ...load(FIRST_ACTION), ...i32(byName('Finish')), EQ, ...IF,
    ...store(DONE, i32(1)),
    END,
    END,
    ...store(CLOCK, [0x20, 0x00, 0xa7]),
  ];
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
  const body = (code: number[]): number[] => { const b = [0x00, ...code, END]; return [...uleb(b.length), ...b]; };
  const constant = (n: number): number[] => [0x7f, 0x00, ...i32(n), END];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([constant(0), constant(WRITES_AT)])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([]), body(step)])),
  ]);
}

export const PROGRAM = rulesProgram();
export const PROGRAM_SHA = sha256(PROGRAM);

const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #6075 acceptance tests at test time.' };
const at = (x: number, y: number, w = 300, h = 64): Box => [x, y, w, h];
const press = (does: unknown): Obj => ({ kind: 'press', does });

interface Button { label: string; box: Box; control: Obj }
interface Screen { heading: string; buttons: Record<string, Button>; focus?: string[] }
const SCREENS: Record<string, Screen> = {
  title: {
    heading: 'Key Order',
    buttons: { start_button: { label: 'Start', box: at(490, 300), control: press({ start: 0 }) } },
    focus: ['start_button'],
  },
  settings: { heading: 'Settings', buttons: {} },
  levels: { heading: 'Level select', buttons: {} },
  pause: { heading: 'Paused', buttons: {} },
  game_over: { heading: 'Game over', buttons: {} },
  credits: { heading: 'Credits', buttons: {} },
};

const board = (title: string, items: Obj[], extra: Obj = {}): Obj => ({
  format: 1, profile: 'board', title, description: `${title}, part of the #6075 acceptance tests' fixture game shell.`, seed: 6075, size: DOC_SIZE,
  items: Object.fromEntries(items.map((item, i) => [String(item['id']), { ...item, order: `a${String(i).padStart(4, '0')}` }])),
  ...extra,
});
const text = (id: string, words: string, [x, y, w, h]: Box, size: number): Obj => ({
  id, kind: 'text@1', name: `Text ${id}`, at: { pos: [x, y, 0] },
  params: { text: words, font: 'body', size, box: { w, h }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const rect = (id: string, name: string, box: Box): Obj => ({ id, kind: 'rect@1', name, params: { box, radius: 12, paint: { fill: { role: 'raised' } } } });
const screenDoc = (s: Screen): Obj => board(`${s.heading} screen`, [
  text('heading', s.heading, [240, 80, 800, 60], 40),
  ...Object.entries(s.buttons).flatMap(([id, { label, box: [x, y, w, h] }]) => [rect(id, label, [x, y, w, h]), text(`${id}_label`, label, [x + 20, y + (h - 32) / 2, w - 40, 32], 24)]),
]);

function levelDoc(order: readonly ActionName[]): Obj {
  const rules: Obj = {
    id: RULES, kind: 'logic@1', name: 'Rules',
    params: { program: PROGRAM_SHA, step_rate: 60, reads: [MOVES], writes: { done: { type: 'i32', count: 1 }, tally: { type: 'i32', count: 1 }, clock: { type: 'i32', count: 1 } } },
  };
  return board('Level 1', [rect('ground', 'Level 1 ground', [0, 0, DOC_SIZE[0], DOC_SIZE[1]]), rules], {
    controls: {
      [MOVES]: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: Object.fromEntries(order.map((a) => [a, { keys: [KEYS[a]] }])), contexts: { play: [...order] },
      },
    },
    assets: { rules_program: { sha256: PROGRAM_SHA, license: LICENSE } },
  });
}

function shellOf(order: readonly ActionName[]): Obj {
  const screens = Object.fromEntries(Object.entries(SCREENS).map(([name, s]) => [name, {
    doc: screenDoc(s),
    controls: Object.fromEntries(Object.entries(s.buttons).map(([cid, b]) => [cid, { ...b.control, item: cid, text: `${cid}_label` }])),
    ...(s.focus ? { focus: s.focus } : {}),
  }]));
  return {
    ...board('Key Order', [{
      id: SHELL_ID, kind: 'shell@1', name: 'Key Order shell',
      params: { screens, levels: [{ doc: levelDoc(order), name: 'level 1', done: `${RULES}.done` }], unlocked: [0], transition: { kind: 'fade', steps: TRANSITION } },
    }]),
    id: DOC,
  };
}

export const asWrittenShell = (): Obj => shellOf(AS_WRITTEN);
export const reorderedShell = (): Obj => shellOf(REORDERED);
