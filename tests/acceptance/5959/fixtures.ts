import { createHash } from 'node:crypto';
import { join } from 'node:path';

export type Obj = { [key: string]: any };
export interface Piece { name: string; document: Obj; files: Map<string, Buffer> }
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

const DOC = (n: number): string => `01JB5959D${String(n).padStart(17, '0')}`;
export const SIZE: [number, number] = [1280, 720];
export const RULES = 'rules';
export const MOVES = 'moves';
export const ACTIONS = { left: 'KeyA', right: 'KeyD' } as const;
export type Action = keyof typeof ACTIONS;
export const actionIndex = (action: Action): number => Object.keys(ACTIONS).indexOf(action);

const WRITES_AT = 16384;
const ENTRIES = 0;
const FIRST_ACTION = 16 + 4;
const STATE = ['ship', 'star', 'presses', 'clock', 'noise'] as const;
const SHIP_STEP = 80;
const STAR_FALL = 4;
const STAR_TRAVEL = 512;

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];
const store = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const at = (name: typeof STATE[number]): number => WRITES_AT + 4 * STATE.indexOf(name);
const [ADD, SUB, MUL, REM] = [0x6a, 0x6b, 0x6c, 0x70];
const STEP_NUMBER = [0x20, 0x00, 0xa7, ...i32(1), ADD];
const IF = [0x04, 0x40];
const END = 0x0b;

function rulesProgram(): Buffer {
  const step = [
    ...load(ENTRIES), ...IF,
    ...store(at('ship'), [...load(at('ship')), ...load(FIRST_ACTION), ...i32(2), MUL, ...i32(1), SUB, ...i32(SHIP_STEP), MUL, ADD]),
    ...store(at('presses'), [...load(at('presses')), ...load(ENTRIES), ADD]),
    END,
    ...store(at('clock'), STEP_NUMBER),
    ...store(at('star'), [...load(at('clock')), ...i32(STAR_FALL), MUL, ...i32(STAR_TRAVEL), REM]),
    ...store(at('noise'), [...load(at('noise')), ...i32(1664525), MUL, ...i32(1013904223), ADD, ...load(at('ship')), ADD, ...load(at('presses')), ADD]),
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

const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #5959 acceptance tests at test time.' };
type Box = [number, number, number, number];
const rect = (id: string, name: string, box: Box, role: string, radius = 0): Obj => ({ id, kind: 'rect@1', name, at: { pos: [0, 0, 0] }, params: { box, radius, paint: { fill: { role } } } });
const words = (id: string, text: string, [x, y, w, h]: Box, size: number): Obj => ({
  id, kind: 'text@1', name: `Text ${id}`, at: { pos: [x, y, 0] },
  params: { text, font: 'body', size, box: { w, h }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const ordered = (items: Obj[]): Obj => Object.fromEntries(items.map((item, k) => [item['id'], { ...item, order: `a${String(k).padStart(4, '0')}` }]));
const base = (n: number, profile: string, title: string, items: Obj[]): Obj => ({
  format: 1, id: DOC(n), profile, title, description: `${title}, a piece the #5959 acceptance tests export to the web.`, size: SIZE, seed: 5959,
  transport: { span: '30s', frame_rate: [60, 1] }, items: ordered(items),
});
const SCENE = [
  words('heading', 'Star Catcher', [240, 40, 800, 60], 40),
  words('hint', 'A and D steer the ship', [240, 104, 800, 32], 20),
  rect('star', 'Star', [620, 140, 40, 40], 'accent', 20),
  rect('ship', 'Ship', [580, 620, 120, 40], 'ink', 12),
];
const CONTROLS: Obj = {
  [MOVES]: {
    kind: 'actions', class: 'document', label: 'Moves', role: 'application',
    actions: Object.fromEntries(Object.entries(ACTIONS).map(([name, key]) => [name, { keys: [key] }])), contexts: { play: Object.keys(ACTIONS) },
  },
};

export function logicGame(): Piece {
  const program = rulesProgram();
  const sha = sha256(program);
  const rules: Obj = { id: RULES, kind: 'logic@1', name: 'Rules', params: { program: sha, step_rate: 60, reads: [MOVES], writes: { state: { type: 'i32', count: STATE.length } } } };
  return {
    name: 'the logic game', files: new Map([[sha, program]]),
    document: {
      ...base(1, 'board', 'Star Catcher', [...SCENE, rules]), controls: CONTROLS, assets: { rules_program: { sha256: sha, license: LICENSE } },
      drivers: {
        ship_x: { target: 'items/ship/at/pos/0', expr: 'x', vars: { x: `${RULES}.state[${STATE.indexOf('ship')}]` } },
        star_y: { target: 'items/star/at/pos/1', expr: '0.5 * y', vars: { y: `${RULES}.state[${STATE.indexOf('star')}]` } },
      },
    },
  };
}

const falling: Obj = { star_y: { target: 'items/star/at/pos/1', expr: '40 * t', vars: { t: 'time' } } };
export const actionsOnly = (): Piece => ({
  name: 'the piece with an actions control and no logic item', files: new Map(),
  document: { ...base(2, 'board', 'Star Field', SCENE), controls: CONTROLS, drivers: falling },
});
export const figure = (): Piece => ({
  name: 'the figure', files: new Map(),
  document: { ...base(3, 'figure', 'Falling star', SCENE.slice(0, 1).concat(SCENE.slice(2, 3))), drivers: falling },
});

export const RATE = 48_000;
export const THEME = 'theme';
const THEME_SECONDS = 24;
const FLICKS = 705_600_000;
export const flicksOfFrame = (frame: number): number => frame * (FLICKS / RATE);

function sweep(): Int16Array {
  const samples = new Int16Array(THEME_SECONDS * RATE);
  for (let i = 0; i < samples.length; i++) {
    const t = i / RATE;
    samples[i] = Math.round(32768 * 0.15 * Math.sin(2 * Math.PI * (200 + 35 * t) * t));
  }
  return samples;
}

export async function soundGame(repo: string): Promise<Piece> {
  const { encode } = await import(join(repo, 'packages', 'jobs', 'score', 'tool', 'flac.mjs')) as { encode(channels: readonly Int16Array[], rate: number, bits: number): Uint8Array };
  const samples = sweep();
  const theme = Buffer.from(encode([samples, samples], RATE, 16));
  const sha = sha256(theme);
  const { document, files } = logicGame();
  return {
    name: 'the logic game with sound', files: new Map([...files, [sha, theme]]),
    document: {
      ...document, id: DOC(4), title: 'Star Catcher with sound', transport: { ...document['transport'], sample_rate: RATE },
      strips: { [THEME]: { track: 1, src: { asset: sha }, start: 0, in: 0, out: THEME_SECONDS * FLICKS } },
      assets: { ...document['assets'], [THEME]: { sha256: sha, license: LICENSE } },
    },
  };
}
