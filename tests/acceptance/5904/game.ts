import { createHash } from 'node:crypto';

export type Obj = { [key: string]: any };
export type Box = [number, number, number, number];
export type Action = 'collect' | 'finish' | 'fall';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const ulid = (n: number): string => `01JB5904${String(n).padStart(18, '0')}`;
export const GAME = { doc: ulid(1), item: 'game' } as const;
export const PROBE = ulid(2);
export const DOC_SIZE: [number, number] = [1280, 720];
export const TRANSITION = 12;
export const LEVEL_NAMES = ['level 1', 'level 2'] as const;
const LEVEL_IDS = ['l1', 'l2'] as const;
const LEVEL_WORDS = ['First cave', 'Second cave'] as const;
export const DEEPEST = 8;

export const KEYS: Record<Action, string> = { collect: 'KeyC', finish: 'KeyF', fall: 'KeyX' };
export const PADS: Record<Action, string> = { collect: 'west', finish: 'north', fall: 'r1' };
const ZONES: Record<Action, { anchor: string; offset: [number, number] }> = {
  collect: { anchor: 'bottom_left', offset: [160, -160] },
  finish: { anchor: 'bottom_right', offset: [-160, -160] },
  fall: { anchor: 'top_left', offset: [160, 160] },
};
export const zoneCentre = (action: Action, [w, h]: [number, number]): [number, number] => {
  const { anchor, offset } = ZONES[action];
  return [(anchor.endsWith('right') ? w : 0) + offset[0], (anchor.startsWith('bottom') ? h : 0) + offset[1]];
};
export const pauseButton = ([w]: [number, number]): [number, number] => [w - 30, 30];

const ACTIONS = Object.keys(KEYS) as Action[];
const ACTION_LABELS: Record<Action, string> = { collect: 'Collect', finish: 'Finish', fall: 'Fall' };
const common = (action: Action): Obj => ({ class: 'document', label: ACTION_LABELS[action], role: 'application' });
const CONTROLS: Obj = Object.fromEntries(ACTIONS.flatMap((a) => [
  [`${a}_key`, { ...common(a), kind: 'actions', actions: { [a]: { keys: [KEYS[a]], pad: [PADS[a]] } } }],
  [`${a}_zone`, { ...common(a), kind: 'touch_zones', actions: `${a}_key`, zones: { [a]: { ...ZONES[a], shape: { circle: { radius: 80 } }, role: { action: a } } } }],
]));

const READS_AT = 0;
const WRITES_AT = 8192;
const LAYOUT_AT = 12288;
const LAYOUT_TEXT = Buffer.from('#5904 fixture level 1 state: score i32, collects i32; version 1', 'latin1');
const I32: Obj = { type: 'i32', count: 1 };
const WRITES: Obj = { score: I32, collects: I32, noise: I32, clock: I32, done: I32, lost: I32 };
const LEVEL_PARAMS: Obj[] = [
  { writes: { ...WRITES, carry_req: I32 }, carry: { request: 'carry_req', out: ['score', 'collects'] } },
  { writes: WRITES, carry_in: { arrays: { score: I32, collects: I32 }, accepts: [sha256(LAYOUT_TEXT)] } },
];

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];
const store = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const STEP_NUMBER = [0x20, 0x00, 0xa7, ...i32(1), 0x6a];
const IS_FIRST_STEP = [0x20, 0x00, 0x50];
const COLLECTED = [0x20, 0x01];
const [ADD, MUL, AND, OR, EQ, NE] = [0x6a, 0x6c, 0x71, 0x72, 0x46, 0x47];

function moduleOf(step: number[], layout: boolean): Buffer {
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
  const body = (locals: number[], code: number[]): number[] => { const b = [...locals, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const constant = (n: number): number[] => [0x7f, 0x00, ...i32(n), 0x0b];
  const text = Buffer.alloc(4 + LAYOUT_TEXT.length);
  text.writeUInt32LE(LAYOUT_TEXT.length);
  LAYOUT_TEXT.copy(text, 4);
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([constant(READS_AT), constant(WRITES_AT), ...(layout ? [constant(LAYOUT_AT)] : [])])),
    ...section(7, vec([
      [...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01],
      ...(layout ? [[...name('layout_at'), 0x03, 0x02]] : []), [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01],
    ])),
    ...section(10, vec([body([0x00], []), body([0x01, 0x01, 0x7f], step)])),
    ...(layout ? section(11, vec([[0x00, ...i32(LAYOUT_AT), 0x0b, ...uleb(text.length), ...text]])) : []),
  ]);
}

export type Offsets = (region: 'reads' | 'writes', name: string) => number;
function levelProgram(level: number, at: Offsets): Buffer {
  const read = (name: string): number => READS_AT + at('reads', name);
  const write = (name: string): number => WRITES_AT + at('writes', name);
  const carried = level === 1 ? [
    ...IS_FIRST_STEP, ...load(read('carry_in')), ...i32(1), EQ, AND, 0x04, 0x40,
    ...store(write('score'), load(read('carry_in') + 4)), ...store(write('collects'), load(read('carry_in') + 8)), 0x0b,
  ] : [];
  const latched = (array: string, control: string): number[] => store(write(array), [...load(write(array)), ...load(read(control)), ...i32(0), NE, OR]);
  return moduleOf([
    ...carried,
    ...load(read('collect_key')), 0x21, 0x01,
    ...store(write('collects'), [...load(write('collects')), ...COLLECTED, ADD]),
    ...store(write('score'), [...load(write('score')), ...COLLECTED, ...STEP_NUMBER, MUL, ADD]),
    ...store(write('noise'), [...load(write('noise')), ...i32(1664525), MUL, ...i32(1013904223), ADD, ...COLLECTED, ADD]),
    ...store(write('clock'), STEP_NUMBER),
    ...latched('done', 'finish_key'),
    ...latched('lost', 'fall_key'),
  ], level === 0);
}

const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #5904 acceptance tests at test time.' };
const board = (title: string, items: Obj[], more: Obj = {}): Obj => ({
  format: 1, profile: 'board', title, description: `${title}, part of the #5904 acceptance tests' fixture game.`, seed: 5904, size: DOC_SIZE,
  items: Object.fromEntries(items.map((item, i) => [item['id'], { ...item, order: `a${String(i).padStart(4, '0')}` }])), ...more,
});
const text = (id: string, words: string, [x, y, w, h]: Box, size: number): Obj => ({
  id, kind: 'text@1', name: `Text ${id}`, at: { pos: [x, y, 0] },
  params: { text: words, font: 'body', size, box: { w, h }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const rect = (id: string, name: string, box: Box): Obj => ({ id, kind: 'rect@1', name, params: { box, radius: 12, paint: { fill: { role: 'raised' } } } });
const logic = (level: number, program: string): Obj => ({
  id: LEVEL_IDS[level], kind: 'logic@1', name: `Level ${level + 1} rules`, params: { program, step_rate: 60, reads: ACTIONS.map((a) => `${a}_key`), ...LEVEL_PARAMS[level] },
});

const at = (x: number, y: number, w = 300, h = 64): Box => [x, y, w, h];
interface Button { label: string; box: Box; does: unknown; enabled?: string }
interface Screen { heading: string; buttons: Record<string, Button>; prompts?: Record<string, string>; more?: Obj }
const SCREENS: Record<string, Screen> = {
  title: {
    heading: 'Cave Quest', prompts: { title_prompt: 'confirm' },
    buttons: {
      levels_button: { label: 'Level select', box: at(490, 220), does: { go: 'levels' } },
      settings_button: { label: 'Settings', box: at(490, 304), does: { go: 'settings' } },
      credits_button: { label: 'Credits', box: at(490, 388), does: { go: 'credits' } },
      deep_button: { label: 'Go deep', box: at(490, 472), does: { go: 'deep' } },
    },
  },
  settings: { heading: 'Settings', buttons: { settings_back: { label: 'Back', box: at(490, 300), does: 'back' } } },
  levels: {
    heading: 'Level select', prompts: { levels_prompt: 'confirm' },
    buttons: {
      level_1_button: { label: LEVEL_WORDS[0], box: at(280, 220, 300, 120), does: { start: 0 } },
      level_2_button: { label: LEVEL_WORDS[1], box: at(700, 220, 300, 120), does: { start: 1 }, enabled: `${GAME.item}.unlocked[1]` },
      pick_1_button: { label: 'Pick the first cave', box: at(490, 400), does: { select: 0 } },
      levels_back: { label: 'Back', box: at(490, 484), does: 'back' },
    },
  },
  pause: {
    heading: 'Paused', prompts: { pause_prompt: 'pause' },
    buttons: { resume_button: { label: 'Resume', box: at(490, 260), does: 'resume' }, leave_button: { label: 'Leave level', box: at(490, 344), does: 'back' } },
  },
  game_over: { heading: 'Game over', more: { back: 'title' }, buttons: { game_over_levels_button: { label: 'Level select', box: at(490, 300), does: { go: 'levels' } } } },
  credits: { heading: 'Credits', more: { ends: 3600 }, buttons: { credits_back: { label: 'Back', box: at(490, 500), does: 'back' } } },
  deep: {
    heading: 'Deeper', more: { modal: true },
    buttons: { deeper: { label: 'Deeper', box: at(490, 300), does: { go: 'deep' } }, deep_close: { label: 'Close', box: at(490, 384), does: 'back' } },
  },
};
export const controlBox = (id: string): Box => Object.values(SCREENS).find((s) => id in s.buttons)!.buttons[id]!.box;

const screenDoc = (name: string, s: Screen): Obj => board(`${s.heading} screen`, [
  text(`${name}_heading`, s.heading, [240, 80, 800, 60], 40),
  ...Object.entries(s.buttons).flatMap(([id, { label, box: [x, y, w, h] }]) => [rect(id, label, [x, y, w, h]), text(`${id}_label`, label, [x + 20, y + (h - 32) / 2, w - 40, 32], 24)]),
  ...Object.keys(s.prompts ?? {}).map((id) => text(id, 'Choose', [490, 620, 300, 28], 18)),
]);
const levelDoc = (level: number, program: string): Obj => board(`Level ${level + 1}`, [
  text(`level_${level + 1}_heading`, `${LEVEL_WORDS[level]}: collect, then finish`, [240, 80, 800, 60], 40),
  logic(level, program),
], { controls: CONTROLS, assets: { [`level_${level + 1}_rules`]: { sha256: program, license: LICENSE } } });

export interface Game { document: Obj; files: Map<string, Buffer>; screens: Record<string, string>; levels: string[] }

export function layoutProbe(): { document: Obj; files: Map<string, Buffer>; items: string[] } {
  const program = moduleOf([], false);
  const sha = sha256(program);
  const document = board('Layout probe', LEVEL_IDS.map((_, level) => logic(level, sha)), { controls: CONTROLS, assets: { probe_rules: { sha256: sha, license: LICENSE } } });
  return { document: { ...document, id: PROBE }, files: new Map([[sha, program]]), items: [...LEVEL_IDS] };
}

export function gameOf(offsets: Record<string, Offsets>): Game {
  const files = new Map<string, Buffer>();
  const keep = (bytes: Buffer): string => { const sha = sha256(bytes); files.set(sha, bytes); return sha; };
  const kept = (doc: Obj): string => keep(Buffer.from(JSON.stringify(doc)));
  const screens = Object.fromEntries(Object.entries(SCREENS).map(([name, s]) => [name, kept(screenDoc(name, s))]));
  const levels = LEVEL_IDS.map((id, level) => kept(levelDoc(level, keep(levelProgram(level, offsets[id]!)))));
  const params: Obj = {
    screens: Object.fromEntries(Object.entries(SCREENS).map(([name, s]) => [name, {
      doc: screens[name],
      controls: Object.fromEntries(Object.entries(s.buttons).map(([id, b]) => [id, { kind: 'press', item: id, text: `${id}_label`, does: b.does, ...(b.enabled ? { enabled: b.enabled } : {}) }])),
      ...(s.prompts ? { prompts: Object.fromEntries(Object.entries(s.prompts).map(([id, action]) => [id, { action }])) } : {}), ...s.more,
    }])),
    levels: LEVEL_IDS.map((id, level) => ({ doc: levels[level], name: LEVEL_NAMES[level], done: `${id}.done`, lost: `${id}.lost` })),
    unlocked: [0],
    transition: { kind: 'fade', steps: TRANSITION },
    pause: { keys: ['Escape'], pad: ['start'], button: { corner: 'top_right', size: 48 } },
  };
  const document = { ...board('Cave Quest', [{ id: GAME.item, kind: 'shell@1', name: 'Cave Quest shell', params }]), id: GAME.doc };
  return { document, files, screens, levels };
}
