import { createHash } from 'node:crypto';

export type Obj = { [key: string]: any };
export interface Piece { name: string; document: Obj; files: Map<string, Buffer> }
export interface File { name: string; bytes: Buffer }
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

const DOC = (n: number): string => `01JB5969D${String(n).padStart(17, '0')}`;
export const SIZE: [number, number] = [1280, 720];
export const RULES = 'rules';
export const MOVES = 'moves';
export const ACTIONS = { left: 'KeyA', right: 'KeyD' } as const;
export type Action = keyof typeof ACTIONS;
export const actionIndex = (action: Action): number => Object.keys(ACTIONS).indexOf(action);
export const SAVE_STEP = 60;
export const SLOT = 1;

const WRITES_AT = 16384;
const ENTRIES = 0;
const FIRST_ACTION = 16 + 4;
const STATE = ['ship', 'star', 'presses', 'clock', 'noise'] as const;
const SHIP_STEP = 80;
const STAR_FALL = 4;
const STAR_TRAVEL = 512;
const I32 = (count: number): Obj => ({ type: 'i32', count });

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];
const store = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const [ADD, SUB, MUL, REM, EQ] = [0x6a, 0x6b, 0x6c, 0x70, 0x46];
const STEP_NUMBER = [0x20, 0x00, 0xa7, ...i32(1), ADD];
const IF = [0x04, 0x40];
const END = 0x0b;

function rulesProgram(writes: Obj, saveRequest: string | null): Buffer {
  const offsets = new Map<string, number>();
  let next = 0;
  for (const [name, { count }] of Object.entries(writes)) { offsets.set(name, next); next = Math.ceil((next + 4 * count) / 8) * 8; }
  const at = (name: typeof STATE[number]): number => WRITES_AT + offsets.get('state')! + 4 * STATE.indexOf(name);
  const step = [
    ...load(ENTRIES), ...IF,
    ...store(at('ship'), [...load(at('ship')), ...load(FIRST_ACTION), ...i32(2), MUL, ...i32(1), SUB, ...i32(SHIP_STEP), MUL, ADD]),
    ...store(at('presses'), [...load(at('presses')), ...load(ENTRIES), ADD]),
    END,
    ...store(at('clock'), STEP_NUMBER),
    ...store(at('star'), [...load(at('clock')), ...i32(STAR_FALL), MUL, ...i32(STAR_TRAVEL), REM]),
    ...store(at('noise'), [...load(at('noise')), ...i32(1664525), MUL, ...i32(1013904223), ADD, ...load(at('ship')), ADD, ...load(at('presses')), ADD]),
    ...(saveRequest ? store(WRITES_AT + offsets.get(saveRequest)!, [...load(at('clock')), ...i32(SAVE_STEP), EQ]) : []),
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

const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #5969 acceptance tests at test time.' };
type Box = [number, number, number, number];
const rect = (id: string, name: string, box: Box, role: string, radius = 0): Obj => ({ id, kind: 'rect@1', name, at: { pos: [0, 0, 0] }, params: { box, radius, paint: { fill: { role } } } });
const words = (id: string, text: string, [x, y, w, h]: Box, size: number): Obj => ({
  id, kind: 'text@1', name: `Text ${id}`, at: { pos: [x, y, 0] },
  params: { text, font: 'body', size, box: { w, h }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const ordered = (items: Obj[]): Obj => Object.fromEntries(items.map((item, k) => [item['id'], { ...item, order: `a${String(k).padStart(4, '0')}` }]));
const CONTROLS: Obj = {
  [MOVES]: {
    kind: 'actions', class: 'document', label: 'Moves', role: 'application',
    actions: Object.fromEntries(Object.entries(ACTIONS).map(([name, key]) => [name, { keys: [key] }])), contexts: { play: Object.keys(ACTIONS) },
  },
};

function starCatcher(n: number, title: string, writes: Obj, more: Obj, saveRequest: string | null): Piece {
  const program = rulesProgram(writes, saveRequest);
  const sha = sha256(program);
  const rules: Obj = { id: RULES, kind: 'logic@1', name: 'Rules', params: { program: sha, step_rate: 60, reads: [MOVES], writes, ...more } };
  const items = [
    words('heading', title, [240, 40, 800, 60], 40),
    words('hint', 'A and D steer the ship', [240, 104, 800, 32], 20),
    rect('star', 'Star', [620, 140, 40, 40], 'accent', 20),
    rect('ship', 'Ship', [580, 620, 120, 40], 'ink', 12),
    rules,
  ];
  return {
    name: title, files: new Map([[sha, program]]),
    document: {
      format: 1, id: DOC(n), profile: 'board', title, description: `${title}, a game the #5969 acceptance tests export to the web.`, size: SIZE, seed: 5969,
      transport: { span: '120s', frame_rate: [60, 1] }, items: ordered(items), controls: CONTROLS, assets: { rules_program: { sha256: sha, license: LICENSE } },
      drivers: {
        ship_x: { target: 'items/ship/at/pos/0', expr: 'x', vars: { x: `${RULES}.state[${STATE.indexOf('ship')}]` } },
        star_y: { target: 'items/star/at/pos/1', expr: '0.5 * y', vars: { y: `${RULES}.state[${STATE.indexOf('star')}]` } },
      },
    },
  };
}

export const saveGame = (): Piece => starCatcher(1, 'Star Catcher with a save slot', { save: I32(1), state: I32(STATE.length) }, { saves: { slots: SLOT, request: 'save' } }, 'save');

export const profileGame = (): Piece => starCatcher(2, 'Star Catcher with a profile', { best: I32(1), keep: I32(1), state: I32(STATE.length) }, { profile: { arrays: { best: I32(1) }, request: 'keep' } }, null);

export function profileRecord(): File {
  const bytes = Buffer.from(JSON.stringify({ arrays: { best: [7] }, shape: { best: I32(1) }, step: 0 }));
  return { name: `${sha256(bytes)}.profile`, bytes };
}

const LEVEL_ONE_LAYOUT = Buffer.from('#5904 fixture level 1 state: score i32, collects i32; version 1', 'latin1');
export function carryRecord(levelOne: Obj, levelOneDoc: string): File {
  const program = String(levelOne['assets']['level_1_rules']['sha256']);
  const bytes = Buffer.from(JSON.stringify({ arrays: { collects: [1], score: [7] }, from: { document: levelOneDoc, layout: sha256(LEVEL_ONE_LAYOUT), program }, step: 40 }));
  return { name: `${sha256(bytes)}.carry`, bytes };
}
