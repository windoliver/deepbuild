import { createHash } from 'node:crypto';

export type Obj = { [key: string]: any };
export type Vec3 = [number, number, number];
export type Action = 'kick' | 'tap_in';
type Box = [number, number, number, number];

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const ulid = (n: number): string => `01JB6003${String(n).padStart(18, '0')}`;
export const GAME = { doc: ulid(1), item: 'game', level: 'the shootout' } as const;
export const PROBE = ulid(2);
export const FRAMED = { doc: ulid(3), claim: `claim:${ulid(4)}`, requirement: `req:${ulid(5)}` } as const;
export const SIZE: [number, number] = [900, 900];
export const SEED = 6003;
export const TRANSITION = 12;
export const FLICKS = 705_600_000;

export const KICK = 420;
export const GOAL = 600;
const FLIGHT = GOAL - KICK;
const RESTART = 300;
const SPOT_MM: Vec3 = [-7300, 300, -4000];
const PER_STEP_MM: Vec3 = [28, 5, 25];
export function ballAt(levelStep: number, kicks: readonly number[] = [KICK]): Vec3 {
  const since = levelStep - Math.max(-RESTART, ...kicks.filter((k) => k <= levelStep));
  const flown = since >= RESTART ? 0 : Math.min(since, FLIGHT);
  return SPOT_MM.map((mm, i) => (mm + PER_STEP_MM[i]! * flown) / 1000) as Vec3;
}
export const BALL_IN_THE_NET = ballAt(GOAL);
const BALL_M = 0.6;
export const KEEPER = { size: [0.9, 2, 0.5] as Vec3, pos: [2.6, 1, -0.6] as Vec3 };
export const BEHIND_NET = { position: [-1.5, 2.6, 18] as Vec3, target: [-1.5, 1.2, 0] as Vec3, fov: 40 };

export const KEYS: Record<Action, string> = { kick: 'KeyK', tap_in: 'KeyT' };
const PADS: Record<Action, string> = { kick: 'west', tap_in: 'north' };
const ZONES: Record<Action, Obj> = { kick: { anchor: 'bottom_left', offset: [160, -160] }, tap_in: { anchor: 'bottom_right', offset: [-160, -160] } };
const LABELS: Record<Action, string> = { kick: 'Kick', tap_in: 'Tap in' };
const ACTIONS = Object.keys(KEYS) as Action[];
export const controlOf = (action: Action): string => `${action}_control`;
const CONTROLS: Obj = Object.fromEntries(ACTIONS.flatMap((a) => {
  const common = { class: 'document', label: LABELS[a], role: 'application' };
  return [
    [controlOf(a), { ...common, kind: 'actions', actions: { [a]: { keys: [KEYS[a]], pad: [PADS[a]] } } }],
    [`${a}_zone`, { ...common, kind: 'touch_zones', actions: controlOf(a), zones: { [a]: { ...ZONES[a], shape: { circle: { radius: 80 } }, role: { action: a } } } }],
  ];
}));

export const RULES = 'match';
export const GOAL_KIND = `${RULES}.goal`;
const READS_AT = 0;
const WRITES_AT = 16384;
const EMITS_AT = 24576;
const WRITES: Obj = Object.fromEntries(['ball_x', 'ball_y', 'ball_z', 'clock', 'noise', 'flight', 'done'].map((name) => [name, { type: 'i32', count: 1 }]));
const EMITS: Obj = { goal: { fields: {} } };

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];
const store = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const get = (local: number): number[] => [0x20, local];
const set = (local: number): number[] => [0x21, local];
const LEVEL_STEP = [0x20, 0x00, 0xa7];
const [ADD, MUL, OR, EQ, NE, GT, SELECT] = [0x6a, 0x6c, 0x72, 0x46, 0x47, 0x4a, 0x1b];

function moduleOf(step: number[]): Buffer {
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
    ...section(6, vec([constant(READS_AT), constant(WRITES_AT), constant(EMITS_AT)])),
    ...section(7, vec([
      [...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('emits_at'), 0x03, 0x02],
      [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01],
    ])),
    ...section(10, vec([body([0x00], []), body([0x01, 0x02, 0x7f], step)])),
  ]);
}

export type Offsets = (region: 'reads' | 'writes' | 'emits', name: string) => number;
function rulesProgram(at: Offsets): Buffer {
  const pressed = (action: Action): number[] => load(READS_AT + at('reads', controlOf(action)));
  const array = (name: string): number => WRITES_AT + at('writes', name);
  const [flight, flown] = [1, 2];
  return moduleOf([
    ...load(array('flight')), ...i32(1), ADD, ...pressed('kick'), ...i32(0), NE, ...load(array('flight')), SELECT, ...set(flight),
    ...i32(0), ...get(flight), ...get(flight), ...i32(RESTART), GT, SELECT, ...set(flight),
    ...store(array('flight'), get(flight)),
    ...i32(FLIGHT), ...get(flight), ...i32(-1), ADD, ...get(flight), ...i32(FLIGHT + 1), GT, SELECT, ...i32(0), ...get(flight), SELECT, ...set(flown),
    ...(['ball_x', 'ball_y', 'ball_z'] as const).flatMap((axis, i) => store(array(axis), [...get(flown), ...i32(PER_STEP_MM[i]!), MUL, ...i32(SPOT_MM[i]!), ADD])),
    ...store(array('clock'), LEVEL_STEP),
    ...store(array('noise'), [...load(array('noise')), ...i32(1664525), MUL, ...i32(1013904223), ADD, ...pressed('kick'), ADD, ...pressed('tap_in'), ...i32(2), MUL, ADD]),
    ...store(EMITS_AT + at('emits', 'goal'), [...get(flight), ...i32(FLIGHT + 1), EQ, ...pressed('tap_in'), ...i32(0), NE, OR]),
  ]);
}

const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #6003 acceptance tests at test time.' };
const document = (profile: string, title: string, items: Obj[], more: Obj = {}): Obj => ({
  format: 1, profile, title, description: `${title}, part of the #6003 acceptance tests' fixture game.`, seed: SEED, size: SIZE,
  items: Object.fromEntries(items.map((item, i) => [item['id'], { name: `Part ${String(item['id'])}`, ...item, order: `a${String(i).padStart(4, '0')}` }])), ...more,
});
const logic = (program: string): Obj => ({ id: RULES, kind: 'logic@1', name: 'Shootout rules', params: { program, step_rate: 60, reads: ACTIONS.map(controlOf), writes: WRITES, emits: EMITS } });

const paint = (id: string, color: Vec3): Obj => ({ id, kind: 'material@1', params: { base_color: [...color, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } });
const solid = (id: string, kind: 'box' | 'sphere', size: Vec3, pos: Vec3, material: string): Obj => ({ id, kind: `mark.${kind}@1`, params: { size }, at: { pos }, material });
const camera = (id: string, { position, target, fov }: { position: Vec3; target: Vec3; fov: number }): Obj => ({ id, kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 500 } });
const SKY: Obj = { id: 'sky', kind: 'sky@1', params: { top: [0.16, 0.36, 0.72, 1], low: [0.7, 0.82, 0.92, 1], ambient_top: [0.4, 0.4, 0.4], ambient_low: [0.2, 0.2, 0.2] } };
const PAINTS: Obj[] = [paint('ball_paint', [0.95, 0.75, 0.05]), paint('keeper_paint', [0.85, 0.2, 0.08])];
const ball = (pos: Vec3): Obj => solid('ball', 'sphere', [BALL_M, BALL_M, BALL_M], pos, 'ball_paint');
const KEEPER_BODY: Obj = solid('keeper', 'box', KEEPER.size, KEEPER.pos, 'keeper_paint');

const GOAL_M = { half: 3.66, high: 2.44, deep: 1.6 };
const spread = (from: number, to: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
function stadium(): Obj[] {
  const { half, high, deep } = GOAL_M;
  const stripes = spread(-30, 6, 7).map((z, i) => solid(`stripe_${i}`, 'box', [44, 0.02, 3], [0, 0.01, z], 'stripe_paint'));
  const lines: [string, Vec3, Vec3][] = [
    ['goal_line', [32, 0.02, 0.14], [0, 0.03, 0]], ['box_line', [18, 0.02, 0.14], [0, 0.03, -7]],
    ['box_left', [0.14, 0.02, 7], [-9, 0.03, -3.5]], ['box_right', [0.14, 0.02, 7], [9, 0.03, -3.5]],
  ];
  const cord = (id: string, size: Vec3, pos: Vec3): Obj => solid(id, 'box', size, pos, 'cord_paint');
  return [
    solid('pitch', 'box', [44, 0.2, 48], [0, -0.1, -8], 'pitch_paint'), ...stripes,
    ...lines.map(([id, size, pos]) => solid(id, 'box', size, pos, 'frame_paint')),
    ...[-half, half].map((x, i) => solid(`post_${i}`, 'box', [0.14, high, 0.14], [x, high / 2, 0], 'frame_paint')),
    solid('bar', 'box', [2 * half + 0.14, 0.14, 0.14], [0, high, 0], 'frame_paint'),
    ...spread(-half, half, 13).map((x, i) => cord(`cord_up_${i}`, [0.03, high, 0.03], [x, high / 2, deep])),
    ...spread(0, high, 5).map((y, i) => cord(`cord_across_${i}`, [2 * half, 0.03, 0.03], [0, y, deep])),
    ...spread(-half, half, 5).map((x, i) => cord(`cord_roof_${i}`, [0.03, 0.03, deep], [x, high, deep / 2])),
    solid('keeper_head', 'sphere', [0.5, 0.5, 0.5], [KEEPER.pos[0], 2.25, KEEPER.pos[2]], 'skin_paint'),
  ];
}
const LEVEL_PAINTS: Obj[] = [
  ...PAINTS, paint('pitch_paint', [0.05, 0.3, 0.08]), paint('stripe_paint', [0.07, 0.38, 0.1]), paint('frame_paint', [0.92, 0.92, 0.92]), paint('cord_paint', [0.72, 0.74, 0.78]), paint('skin_paint', [0.75, 0.5, 0.35]),
];
const levelDoc = (program: string): Obj => document('scene', 'The shootout', [
  camera('main_cam', { position: [-2, 5.5, -22], target: [-1.2, 1, 0], fov: 40 }), camera('behind_net', BEHIND_NET),
  SKY, ...LEVEL_PAINTS, ...stadium(), KEEPER_BODY, ball(ballAt(0)), logic(program),
  { id: 'fixture_name', kind: 'overlay.text@1', params: { anchor: 'corner', role: 'caption', template: 'Cup final', show: true } },
], {
  camera: 'main_cam', safe: 24, requires: { modules: { input: '^1', logic: '^1', scene3d: '^1' } }, transport: { span: '120s', frame_rate: [60, 1] }, controls: CONTROLS,
  drivers: Object.fromEntries((['x', 'y', 'z'] as const).map((axis, i) => [`ball_${axis}`, { target: `items/ball/at/pos/${i}`, expr: 'mm / 1000', vars: { mm: `${RULES}.ball_${axis}[0]` } }])),
  assets: { rules: { sha256: program, license: LICENSE } },
});

const text = (id: string, words: string, [x, y, w, h]: Box, size: number): Obj => ({
  id, kind: 'text@1', at: { pos: [x, y, 0] }, params: { text: words, font: 'body', size, box: { w, h }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const plate = (id: string, box: Box): Obj => ({ id, kind: 'rect@1', params: { box, radius: 12, paint: { fill: { role: 'raised' } } } });
interface Button { label: string; box: Box; does: unknown }
interface Screen { heading: string; at?: Box; buttons: Record<string, Button>; prompts?: Record<string, string>; more?: Obj }
const button = (label: string, does: unknown, box: Box = [300, 380, 300, 64]): Button => ({ label, box, does });
export const SKIP = 'skip';
const SCREENS: Record<string, Screen> = {
  title: {
    heading: 'Shootout', prompts: { title_prompt: 'confirm' },
    buttons: { levels_button: button('Level select', { go: 'levels' }, [300, 300, 300, 64]), settings_button: button('Settings', { go: 'settings' }, [300, 384, 300, 64]), credits_button: button('Credits', { go: 'credits' }, [300, 468, 300, 64]) },
  },
  settings: { heading: 'Settings', buttons: { settings_back: button('Back', 'back') } },
  levels: { heading: 'Level select', buttons: { level_button: button('The shootout', { start: 0 }, [300, 300, 300, 64]), levels_back: button('Back', 'back', [300, 384, 300, 64]) } },
  pause: { heading: 'Paused', buttons: { resume_button: button('Resume', 'resume', [300, 300, 300, 64]), leave_button: button('Leave level', 'back', [300, 384, 300, 64]) } },
  game_over: { heading: 'Game over', more: { back: 'title' }, buttons: { game_over_levels_button: button('Level select', { go: 'levels' }) } },
  credits: { heading: 'Credits', more: { ends: 3600 }, buttons: { credits_back: button('Back', 'back') } },
  replay: { heading: 'Replay', at: [40, 40, 200, 60], prompts: { skip_prompt: 'confirm' }, more: { modal: true }, buttons: { [SKIP]: button('Skip', 'back', [350, 796, 200, 56]) } },
};
export const controlBox = (id: string): Box => Object.values(SCREENS).find((s) => id in s.buttons)!.buttons[id]!.box;
const screenDoc = (name: string, s: Screen): Obj => document('board', `${s.heading} screen`, [
  ...(s.at ? [plate(`${name}_plate`, s.at)] : []), text(`${name}_heading`, s.heading, s.at ?? [150, 120, 600, 60], 40),
  ...Object.entries(s.buttons).flatMap(([id, { label, box: [x, y, w, h] }]) => [plate(id, [x, y, w, h]), text(`${id}_label`, label, [x + 20, y + (h - 32) / 2, w - 40, 32], 24)]),
  ...Object.keys(s.prompts ?? {}).map((id) => text(id, 'Choose', s.at ? [580, 806, 120, 36] : [300, 700, 300, 36], 22)),
]);

export const REPLAY: Obj = { on: { kind: GOAL_KIND }, before: 3, after: 1, rate: [1, 2], camera: 'behind_net', screen: 'replay' };
export const replayOf = (more: Obj): Obj => ({ ...REPLAY, ...more });
export interface Game { document: Obj; files: Map<string, Buffer> }

export function layoutProbe(): Game {
  const program = moduleOf([]);
  const sha = sha256(program);
  return { document: { ...document('board', 'Layout probe', [logic(sha)], { controls: CONTROLS, assets: { rules: { sha256: sha, license: LICENSE } } }), id: PROBE }, files: new Map([[sha, program]]) };
}

export function sceneFramed(view: { position: Vec3; target: Vec3; fov: number }, flight: readonly { t: number; at: Vec3 }[], writer: { thread: string; name: string }): Obj {
  const doc = document('scene', 'The replay, framed', [camera('replay_cam', view), SKY, ...PAINTS, ball(flight[0]!.at), KEEPER_BODY], {
    camera: 'replay_cam', safe: 24, requires: { modules: { scene3d: '^1' } }, transport: { span: '12s', frame_rate: [60, 1] },
    layers: { main: { writer: `agent:${writer.thread}`, title: writer.name, order: 'a0' } },
    channels: { flight: { target: 'items/ball/at/pos', type: 'vec3', keys: Object.fromEntries(flight.map(({ t, at }, i) => [`k${String(i).padStart(3, '0')}`, { t, value: at, interp: 'hold' }])) } },
  });
  for (const item of Object.values(doc['items'] as Obj)) (item as Obj)['layer'] = 'main';
  return doc;
}

export function gameOf(at: Offsets, replays: Obj[]): Game {
  const files = new Map<string, Buffer>();
  const keep = (bytes: Buffer): string => { const sha = sha256(bytes); files.set(sha, bytes); return sha; };
  const kept = (doc: Obj): string => keep(Buffer.from(JSON.stringify(doc)));
  const params: Obj = {
    screens: Object.fromEntries(Object.entries(SCREENS).map(([name, s]) => [name, {
      doc: kept(screenDoc(name, s)),
      controls: Object.fromEntries(Object.entries(s.buttons).map(([id, b]) => [id, { kind: 'press', item: id, text: `${id}_label`, does: b.does }])),
      ...(s.prompts ? { prompts: Object.fromEntries(Object.entries(s.prompts).map(([id, action]) => [id, { action }])) } : {}), ...s.more,
    }])),
    levels: [{ doc: kept(levelDoc(keep(rulesProgram(at)))), name: GAME.level, done: `${RULES}.done` }],
    unlocked: [0], transition: { kind: 'fade', steps: TRANSITION }, pause: { keys: ['Escape'], pad: ['start'], button: { corner: 'top_right', size: 48 } }, replays,
  };
  return { document: { ...document('board', 'Shootout', [{ id: GAME.item, kind: 'shell@1', name: 'Shootout shell', params }]), id: GAME.doc }, files };
}
