import { createHash } from 'node:crypto';

export type Obj = { [key: string]: any };
type Box = [number, number, number, number];
export type ActionName = 'crouch' | 'jump';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const ulid = (n: number): string => `01JB6075${String(n).padStart(18, '0')}`;
export const DOC = ulid(1);
export const DOC_SIZE: [number, number] = [1280, 720];
export const SHELL_ID = 'game';
export const LEVEL_ITEM = 'l1';
export const TRANSITION = 6;
export const START = 'play_button';

export const KEYS: Record<ActionName, string> = { crouch: 'KeyC', jump: 'KeyJ' };
const PADS: Record<ActionName, string> = { crouch: 'south', jump: 'north' };
export const INDEX_BY_NAME: Record<ActionName, number> = { crouch: 0, jump: 1 };
export const AS_WRITTEN: ActionName[] = ['jump', 'crouch'];
export const REORDERED: ActionName[] = ['crouch', 'jump'];

export const PRESSES: [ActionName, number][] = [['jump', 4], ['crouch', 10], ['jump', 16], ['jump', 22]];
export const PLAY_SPAN = 30;
export const EXPECTED = { jumps: 3, crouches: 1, presses: 4, last: INDEX_BY_NAME.jump + 1 };
export const actionOfKey = (key: string): ActionName | undefined => (Object.keys(KEYS) as ActionName[]).find((a) => KEYS[a] === key);

const READS_AT = 0;
const WRITES_AT = 8192;
const SLOT_COUNT = READS_AT;
const FIRST_TAG = READS_AT + 16;
const FIRST_INDEX = READS_AT + 20;
const WRITE_NAMES = ['crouches', 'done', 'jumps', 'last', 'presses'] as const;
const write = (name: (typeof WRITE_NAMES)[number]): number => WRITES_AT + 8 * WRITE_NAMES.indexOf(name);

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];
const store = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const [EQZ, EQ, NE, ADD, AND] = [0x45, 0x46, 0x47, 0x6a, 0x71];
const INDEX = [0x20, 0x01];

const STEP = [
  ...load(SLOT_COUNT), ...i32(0), NE, ...load(FIRST_TAG), EQZ, AND, 0x04, 0x40,
  ...load(FIRST_INDEX), 0x21, 0x01,
  ...store(write('presses'), [...load(write('presses')), ...i32(1), ADD]),
  ...store(write('last'), [...INDEX, ...i32(1), ADD]),
  ...store(write('crouches'), [...load(write('crouches')), ...INDEX, ...i32(INDEX_BY_NAME.crouch), EQ, ADD]),
  ...store(write('jumps'), [...load(write('jumps')), ...INDEX, ...i32(INDEX_BY_NAME.jump), EQ, ADD]),
  0x0b,
];

export function program(): Buffer {
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
  const body = (locals: number[], code: number[]): number[] => { const b = [...locals, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const constant = (n: number): number[] => [0x7f, 0x00, ...i32(n), 0x0b];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([constant(READS_AT), constant(WRITES_AT)])),
    ...section(7, vec([
      [...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01],
      [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01],
    ])),
    ...section(10, vec([body([0x00], []), body([0x01, 0x01, 0x7f], STEP)])),
  ]);
}

const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #6075 acceptance tests at test time.' };
const board = (title: string, items: Obj[], more: Obj = {}): Obj => ({
  format: 1, profile: 'board', title, description: `${title}, part of the #6075 acceptance tests' fixture game.`, seed: 6075, size: DOC_SIZE,
  items: Object.fromEntries(items.map((item, i) => [String(item['id']), { ...item, order: `a${String(i).padStart(4, '0')}` }])), ...more,
});
const text = (id: string, words: string, [x, y, w, h]: Box, size: number): Obj => ({
  id, kind: 'text@1', name: `Text ${id}`, at: { pos: [x, y, 0] },
  params: { text: words, font: 'body', size, box: { w, h }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const rect = (id: string, name: string, box: Box): Obj => ({ id, kind: 'rect@1', name, params: { box, radius: 12, paint: { fill: { role: 'raised' } } } });

interface Button { label: string; box: Box; does: unknown }
const SCREENS: Record<string, { heading: string; buttons: Record<string, Button> }> = {
  title: { heading: 'Hop Quest', buttons: { [START]: { label: 'Play', box: [490, 300, 300, 64], does: { start: 0 } } } },
  settings: { heading: 'Settings', buttons: {} },
  levels: { heading: 'Level select', buttons: {} },
  pause: { heading: 'Paused', buttons: {} },
  game_over: { heading: 'Game over', buttons: {} },
  credits: { heading: 'Credits', buttons: {} },
};
const screenDoc = (name: string, heading: string, buttons: Record<string, Button>): Obj => board(`${heading} screen`, [
  text(`${name}_heading`, heading, [240, 80, 800, 60], 40),
  ...Object.entries(buttons).flatMap(([id, { label, box: [x, y, w, h] }]) => [rect(id, label, [x, y, w, h]), text(`${id}_label`, label, [x + 20, y + (h - 32) / 2, w - 40, 32], 24)]),
]);

function levelDoc(order: readonly ActionName[], programSha: string): Obj {
  const actions = Object.fromEntries(order.map((a) => [a, { keys: [KEYS[a]], pad: [PADS[a]] }]));
  const I32: Obj = { type: 'i32', count: 1 };
  return board('Level 1', [
    text('level_heading', 'Jump and crouch', [240, 80, 800, 60], 40),
    {
      id: LEVEL_ITEM, kind: 'logic@1', name: 'Level 1 rules',
      params: { program: programSha, step_rate: 60, reads: ['moves'], writes: Object.fromEntries(WRITE_NAMES.map((n) => [n, I32])) },
    },
  ], {
    controls: { moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions } },
    assets: { level_rules: { sha256: programSha, license: LICENSE } },
  });
}

export interface Game { document: Obj; files: Map<string, Buffer> }
export function gameOf(order: readonly ActionName[]): Game {
  const bytes = program();
  const programSha = sha256(bytes);
  const screens = Object.fromEntries(Object.entries(SCREENS).map(([name, s]) => [name, {
    doc: screenDoc(name, s.heading, s.buttons),
    controls: Object.fromEntries(Object.entries(s.buttons).map(([id, b]) => [id, { kind: 'press', item: id, text: `${id}_label`, does: b.does }])),
    ...(Object.keys(s.buttons).length ? { focus: Object.keys(s.buttons) } : {}),
  }]));
  const params: Obj = {
    screens,
    levels: [{ doc: levelDoc(order, programSha), name: 'level 1', done: `${LEVEL_ITEM}.done` }],
    unlocked: [0],
    transition: { kind: 'fade', steps: TRANSITION },
  };
  return {
    document: { ...board('Hop Quest', [{ id: SHELL_ID, kind: 'shell@1', name: 'Hop Quest shell', params }]), id: DOC },
    files: new Map([[programSha, bytes]]),
  };
}

export const asWritten = (): Game => gameOf(AS_WRITTEN);
export const reordered = (): Game => gameOf(REORDERED);

const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as Obj).sort().map((k) => [k, sorted((v as Obj)[k])])) : v;
export const canonical = (v: unknown): string => JSON.stringify(sorted(v));
