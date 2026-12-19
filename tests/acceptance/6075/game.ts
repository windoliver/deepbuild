import { createHash } from 'node:crypto';

export type Obj = { [key: string]: any };
type Box = [number, number, number, number];
export type Action = 'alpha' | 'bravo' | 'charlie';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const ulid = (n: number): string => `01JB6075${String(n).padStart(18, '0')}`;
export const DOC = ulid(1);
const PROBE = ulid(2);
export const DOC_SIZE: [number, number] = [1280, 720];
export const TRANSITION = 6;
export const LOGIC = 'l1';
export const CONTROL = 'moves';

export const ACTIONS: Action[] = ['alpha', 'bravo', 'charlie'];
export const KEYS: Record<Action, string> = { alpha: 'KeyA', bravo: 'KeyB', charlie: 'KeyC' };
export const PRESSES: [Action, number][] = [['alpha', 10], ['charlie', 25], ['alpha', 40]];
export const LAST_LEVEL_STEP = 60;
export type Move = { activate: string } | { play: number };
export const MOVES: Move[] = [{ activate: 'start_button' }, { play: LAST_LEVEL_STEP }];
export const LEVEL_POLICY: Obj = {
  actions: Object.fromEntries(ACTIONS.map((a) => [a, PRESSES.filter(([b]) => b === a).map(([, k]) => k)]).filter(([, ks]) => (ks as number[]).length > 0)),
  span: 600,
};
export const FIRST_PRESSED: Action = PRESSES[0]![0];

const READS_AT = 0;
const WRITES_AT = 8192;
const I32: Obj = { type: 'i32', count: 1 };
const WRITES: Obj = { last: I32, presses: I32, done: I32 };
const INDEX_IN_ENTRY = 20;

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];
const store = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const [ADD, LOCAL_GET, LOCAL_SET, IF_EMPTY, END] = [0x6a, 0x20, 0x21, [0x04, 0x40], 0x0b];

function moduleOf(step: number[]): Buffer {
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
  const body = (locals: number[], code: number[]): number[] => { const b = [...locals, ...code, END]; return [...uleb(b.length), ...b]; };
  const constant = (n: number): number[] => [0x7f, 0x00, ...i32(n), END];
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
    ...section(10, vec([body([0x00], []), body([0x01, 0x01, 0x7f], step)])),
  ]);
}

export type Offsets = (region: 'reads' | 'writes', name: string) => number;
function programWritingTheActionRead(at: Offsets): Buffer {
  const read = READS_AT + at('reads', CONTROL);
  const write = (name: string): number => WRITES_AT + at('writes', name);
  return moduleOf([
    ...load(read), LOCAL_SET, 0x01,
    ...store(write('presses'), [...load(write('presses')), LOCAL_GET, 0x01, ADD]),
    LOCAL_GET, 0x01, ...IF_EMPTY,
    ...store(write('last'), [...load(read + INDEX_IN_ENTRY), ...i32(1), ADD]),
    END,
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
const logic = (program: string): Obj => ({
  id: LOGIC, kind: 'logic@1', name: 'Level rules', params: { program, step_rate: 60, reads: [CONTROL], writes: WRITES },
});
const actionsControl = (order: readonly Action[]): Obj => ({
  [CONTROL]: {
    class: 'document', label: 'Moves', role: 'application', kind: 'actions',
    actions: Object.fromEntries(order.map((a) => [a, { keys: [KEYS[a]] }])),
  },
});
const levelDoc = (program: string, order: readonly Action[]): Obj => board('Level 1', [
  text('level_heading', 'Press A, B or C', [240, 80, 800, 60], 40),
  logic(program),
], { controls: actionsControl(order), assets: { level_rules: { sha256: program, license: LICENSE } } });

const at = (x: number, y: number, w = 300, h = 64): Box => [x, y, w, h];
interface Screen { heading: string; buttons: Record<string, { label: string; box: Box; does: unknown }> }
const SCREENS: Record<string, Screen> = {
  title: { heading: 'Number Quest', buttons: { start_button: { label: 'Start', box: at(490, 300), does: { start: 0 } } } },
  settings: { heading: 'Settings', buttons: {} },
  levels: { heading: 'Level select', buttons: {} },
  pause: { heading: 'Paused', buttons: {} },
  game_over: { heading: 'Game over', buttons: {} },
  credits: { heading: 'Credits', buttons: {} },
};
const screenDoc = (s: Screen): Obj => board(`${s.heading} screen`, [
  text('heading', s.heading, [240, 80, 800, 60], 40),
  ...Object.entries(s.buttons).flatMap(([id, { label, box: [x, y, w, h] }]) => [rect(id, label, [x, y, w, h]), text(`${id}_label`, label, [x + 20, y + (h - 32) / 2, w - 40, 32], 24)]),
]);

export const AS_WRITTEN: readonly Action[] = ACTIONS;
export const REORDERED: readonly Action[] = [...ACTIONS].reverse();

export interface Game { document: Obj; files: Map<string, Buffer> }
function gameOf(program: Buffer, order: readonly Action[]): Game {
  const sha = sha256(program);
  const screens = Object.fromEntries(Object.entries(SCREENS).map(([name, s]) => [name, {
    doc: screenDoc(s),
    controls: Object.fromEntries(Object.entries(s.buttons).map(([id, b]) => [id, { kind: 'press', item: id, text: `${id}_label`, does: b.does }])),
  }]));
  const params: Obj = {
    screens,
    levels: [{ doc: levelDoc(sha, order), name: 'level 1', done: `${LOGIC}.done` }],
    unlocked: [0],
    transition: { kind: 'fade', steps: TRANSITION },
  };
  const document = { ...board('Number Quest', [{ id: 'game', kind: 'shell@1', name: 'Number Quest shell', params }]), id: DOC };
  return { document, files: new Map([[sha, program]]) };
}

export function layoutProbe(): { document: Obj; files: Map<string, Buffer>; doc: string } {
  const program = moduleOf([]);
  const sha = sha256(program);
  const document = board('Layout probe', [logic(sha)], { controls: actionsControl(AS_WRITTEN), assets: { probe_rules: { sha256: sha, license: LICENSE } } });
  return { document: { ...document, id: PROBE }, files: new Map([[sha, program]]), doc: PROBE };
}

export function gamesOf(at: Offsets): { asWritten: Game; reordered: Game } {
  const program = programWritingTheActionRead(at);
  return { asWritten: gameOf(program, AS_WRITTEN), reordered: gameOf(program, REORDERED) };
}
