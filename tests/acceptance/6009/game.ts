import { createHash } from 'node:crypto';

export type Obj = { [key: string]: any };
type Box = [number, number, number, number];
export type Action = 'hit' | 'finish' | 'fall';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const SEED = 6009;
export const GAME = { doc: `01JB6009${'1'.padStart(18, '0')}`, item: 'game' } as const;
export const DOC_SIZE: [number, number] = [1280, 720];
export const TRANSITION = 2;
export const RULES = 'rules';
export const SCORE = `${RULES}.score`;
export const ROLL = `${RULES}.roll`;
export const ARRAYS = ['score', 'roll', 'noise', 'clock', 'done', 'lost'].map((name) => `${RULES}.${name}`);
export const KEYS: Record<Action, string> = { hit: 'KeyH', finish: 'KeyF', fall: 'KeyX' };
export const DAILY: Obj = { level: 0, score: SCORE };

const PADS: Record<Action, string> = { hit: 'west', finish: 'north', fall: 'r1' };
const LABELS: Record<Action, string> = { hit: 'Hit', finish: 'Finish', fall: 'Fall' };
const ZONES: Record<Action, { anchor: string; offset: [number, number] }> = {
  hit: { anchor: 'bottom_left', offset: [160, -160] },
  finish: { anchor: 'bottom_right', offset: [-160, -160] },
  fall: { anchor: 'top_left', offset: [160, 160] },
};
const ACTIONS = Object.keys(KEYS) as Action[];
const common = (action: Action): Obj => ({ class: 'document', label: LABELS[action], role: 'application' });
const CONTROLS: Obj = Object.fromEntries(ACTIONS.flatMap((a) => [
  [`${a}_key`, { ...common(a), kind: 'actions', actions: { [a]: { keys: [KEYS[a]], pad: [PADS[a]] } } }],
  [`${a}_zone`, { ...common(a), kind: 'touch_zones', actions: `${a}_key`, zones: { [a]: { ...ZONES[a], shape: { circle: { radius: 80 } }, role: { action: a } } } }],
]));

const READS_AT = 0;
const WRITES_AT = 8192;
const SEED_AT = 12288;
const I32: Obj = { type: 'i32', count: 1 };
export const LEVEL_READS = ACTIONS.map((a) => `${a}_key`);
const LEVEL_PARAMS: Obj = { step_rate: 60, reads: LEVEL_READS, writes: { score: { type: 'f64', count: 1 }, roll: I32, noise: I32, clock: I32, done: I32, lost: I32 } };

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];
const store = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const loadF64 = (at: number): number[] => [...i32(at), 0x2b, 0x03, 0x00];
const storeF64 = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x39, 0x03, 0x00];
const ARGUMENT_AS_I32 = [0x20, 0x00, 0xa7];
const HITS = [0x20, 0x01];
const [ADD, MUL, OR, NE, F64_FROM_U32, F64_ADD] = [0x6a, 0x6c, 0x72, 0x47, 0xb8, 0xa0];

function moduleOf(init: number[], step: number[]): Buffer {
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
    ...section(10, vec([body([0x00], init), body([0x01, 0x01, 0x7f], step)])),
  ]);
}

export type Offsets = (region: 'reads' | 'writes', name: string) => number;
export function levelProgram(at: Offsets): Buffer {
  const read = (name: string): number => READS_AT + at('reads', name);
  const write = (name: string): number => WRITES_AT + at('writes', name);
  const latched = (array: string, control: string): number[] => store(write(array), [...load(write(array)), ...load(read(control)), ...i32(0), NE, OR]);
  return moduleOf(store(SEED_AT, ARGUMENT_AS_I32), [
    ...load(read('hit_key')), 0x21, 0x01,
    ...storeF64(write('score'), [...loadF64(write('score')), ...HITS, F64_FROM_U32, F64_ADD]),
    ...store(write('roll'), load(SEED_AT)),
    ...store(write('noise'), [...load(write('noise')), ...i32(1664525), MUL, ...i32(1013904223), ADD, ...HITS, ADD, ...load(SEED_AT), ADD]),
    ...store(write('clock'), [...ARGUMENT_AS_I32, ...i32(1), ADD]),
    ...latched('done', 'finish_key'),
    ...latched('lost', 'fall_key'),
  ]);
}

export function layoutProbe(): Obj {
  const program = moduleOf([], []);
  const sha = sha256(program);
  return { seed: SEED, controls: CONTROLS, items: { [RULES]: { kind: 'logic@1', params: { program: sha, ...LEVEL_PARAMS } } }, assets: { [sha]: program.toString('base64') } };
}

const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #6009 acceptance tests at test time.' };
const board = (title: string, items: Obj[], more: Obj = {}): Obj => ({
  format: 1, profile: 'board', title, description: `${title}, part of the #6009 acceptance tests' fixture game.`, seed: SEED, size: DOC_SIZE,
  items: Object.fromEntries(items.map((item, i) => [String(item['id']), { ...item, order: `a${String(i).padStart(4, '0')}` }])), ...more,
});
const text = (id: string, words: string, [x, y, w, h]: Box, size: number): Obj => ({
  id, kind: 'text@1', name: `Text ${id}`, at: { pos: [x, y, 0] },
  params: { text: words, font: 'body', size, box: { w, h }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const rect = (id: string, name: string, box: Box): Obj => ({ id, kind: 'rect@1', name, params: { box, radius: 12, paint: { fill: { role: 'raised' } } } });

const row = (n: number): Box => [490, 220 + 84 * n, 300, 64];
interface Screen { heading: string; buttons: Record<string, { label: string; does: unknown }>; more?: Obj }
const SCREENS: Record<string, Screen> = {
  title: {
    heading: 'Pitch of the Day',
    buttons: {
      daily_button: { label: 'Play today', does: { start: 'daily' } },
      levels_button: { label: 'Level select', does: { go: 'levels' } },
      settings_button: { label: 'Settings', does: { go: 'settings' } },
      credits_button: { label: 'Credits', does: { go: 'credits' } },
    },
  },
  settings: { heading: 'Settings', buttons: { settings_back: { label: 'Back', does: 'back' } } },
  levels: { heading: 'Level select', buttons: { daily_again: { label: 'Play today', does: { start: 'daily' } }, levels_back: { label: 'Back', does: 'back' } } },
  pause: { heading: 'Paused', buttons: { resume_button: { label: 'Resume', does: 'resume' }, leave_button: { label: 'Leave', does: 'back' } } },
  game_over: { heading: 'Game over', more: { back: 'title' }, buttons: { daily_retry: { label: 'Play today', does: { start: 'daily' } }, game_over_back: { label: 'Back', does: 'back' } } },
  credits: { heading: 'Credits', more: { ends: 600 }, buttons: { credits_back: { label: 'Back', does: 'back' } } },
};
const screenDoc = (name: string, s: Screen): Obj => board(`${s.heading} screen`, [
  text(`${name}_heading`, s.heading, [240, 80, 800, 60], 40),
  ...Object.entries(s.buttons).flatMap(([id, { label }], i) => {
    const [x, y, w, h] = row(i);
    return [rect(id, label, [x, y, w, h]), text(`${id}_label`, label, [x + 20, y + 16, w - 40, 32], 24)];
  }),
]);
const levelDoc = (program: string): Obj => board('The pitch', [
  text('pitch_heading', 'Hit, then finish', [240, 80, 800, 60], 40),
  { id: RULES, kind: 'logic@1', name: 'Pitch rules', params: { program, ...LEVEL_PARAMS } },
], { controls: CONTROLS, assets: { pitch_rules: { sha256: program, license: LICENSE } } });

export interface Game { document: Obj; files: Map<string, Buffer> }
export function gameOf(offsets: Offsets, daily: Obj): Game {
  const files = new Map<string, Buffer>();
  const keep = (bytes: Buffer): string => { const sha = sha256(bytes); files.set(sha, bytes); return sha; };
  const kept = (doc: Obj): string => keep(Buffer.from(JSON.stringify(doc)));
  const params: Obj = {
    screens: Object.fromEntries(Object.entries(SCREENS).map(([name, s]) => [name, {
      doc: kept(screenDoc(name, s)),
      controls: Object.fromEntries(Object.entries(s.buttons).map(([id, b]) => [id, { kind: 'press', item: id, text: `${id}_label`, does: b.does }])),
      ...s.more,
    }])),
    levels: [{ doc: kept(levelDoc(keep(levelProgram(offsets)))), name: 'the pitch', done: `${RULES}.done`, lost: `${RULES}.lost` }],
    unlocked: [0],
    transition: { kind: 'cut', steps: TRANSITION },
    pause: { keys: ['Escape'], pad: ['start'], button: { corner: 'top_right', size: 48 } },
    daily,
  };
  return { document: { ...board('Pitch of the Day', [{ id: GAME.item, kind: 'shell@1', name: 'Pitch of the Day shell', params }]), id: GAME.doc }, files };
}
