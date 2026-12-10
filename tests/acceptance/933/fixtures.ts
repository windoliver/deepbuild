import { createHash } from 'node:crypto';
import { layoutOf, putDoc, type Obj } from './helpers.ts';

export interface Program { name: string; bytes: Buffer; sha: string }

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && !(b & 0x40)) || (v === -1n && (b & 0x40))) { o.push(b); return o; }
    o.push(b | 0x80);
  }
};
const f64bytes = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [...b]; };
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const I = {
  get: (l: number): number[] => [0x20, ...uleb(l)],
  set: (l: number): number[] => [0x21, ...uleb(l)],
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  i64: (n: number): number[] => [0x42, ...sleb(n)],
  f64: (x: number): number[] => [0x44, ...f64bytes(x)],
  load: (offset = 0): number[] => [0x28, 0x02, ...uleb(offset)],
  store: (offset = 0): number[] => [0x36, 0x02, ...uleb(offset)],
  f64load: (offset = 0): number[] => [0x2b, 0x03, ...uleb(offset)],
  f64store: (offset = 0): number[] => [0x39, 0x03, ...uleb(offset)],
  block: [0x02, 0x40], loop: [0x03, 0x40], if: [0x04, 0x40], end: [0x0b],
  br: (d: number): number[] => [0x0c, ...uleb(d)],
  brIf: (d: number): number[] => [0x0d, ...uleb(d)],
  add: [0x6a], mul: [0x6c], eq: [0x46], ltU: [0x49], geU: [0x4f], gtU: [0x4b],
  eqz: [0x45], and: [0x71], or: [0x72], i64eq: [0x51], i64ltS: [0x53], i64geS: [0x59], fne: [0x62],
} as const;
const code = (...parts: (readonly number[])[]): number[] => parts.flatMap((p) => [...p]);

export const READS_AT = 0;
export const WRITES_AT = 16384;
export const EMITS_AT = 24576;
const STATE = 28672;

export interface Region { region: string; name: string; offset: number; size: number }
export interface Plan { alarm: number[]; steps_behind: number[]; hit: number[]; flashSteps: number; flashIgnoresMotion: boolean }

function module(step: number[], locals: number[] = [0x00]): Buffer {
  const body = (locals: number[], b: number[]): number[] => { const f = [...locals, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...I.i32(READS_AT), 0x0b], [0x7f, 0x00, ...I.i32(WRITES_AT), 0x0b], [0x7f, 0x00, ...I.i32(EMITS_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('emits_at'), 0x03, 0x02], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([0x00], []), body(locals, step)])),
  ]);
}
const programOf = (label: string, bytes: Buffer): Program => ({ name: label, bytes, sha: createHash('sha256').update(bytes).digest('hex') });

export const probeProgram = (): Program => programOf('probe', module([]));

const at = (map: Region[], region: string, n: string): number => {
  const e = map.find((x) => x.region === region && x.name === n);
  if (!e) throw Error(`the logic layout has no ${region} entry ${n}: ${JSON.stringify(map)}`);
  return e.offset;
};
const anyStep = (steps: number[]): number[] => steps.length
  ? code(...steps.map((s, i) => code(I.get(0), I.i64(s), I.i64eq, ...(i ? [I.or] : []))))
  : I.i32(0);
const within = (from: number, length: number): number[] => code(I.get(0), I.i64(from), I.i64geS, I.get(0), I.i64(from + length), I.i64ltS, I.and);

export function rulesProgram(map: Region[], plan: Plan, pose: { position: number[]; target: number[] }): Program {
  const rm = READS_AT + at(map, 'reads', 'settings.reduced_motion');
  const w = (n: string): number => WRITES_AT + at(map, 'writes', n);
  const e = (n: string): number => EMITS_AT + at(map, 'emits', n);
  const flashing = plan.hit.length ? code(...plan.hit.map((h, i) => code(within(h, plan.flashSteps), ...(i ? [I.or] : [])))) : I.i32(0);
  const step = code(
    I.i32(rm), I.load(0), I.if, I.i32(STATE), I.i32(rm), I.f64load(16), I.f64(0), I.fne, I.store(0), I.end,
    ...pose.position.map((x, i) => code(I.i32(w('position') + 8 * i), I.f64(x), I.f64store(0))),
    ...pose.target.map((x, i) => code(I.i32(w('target') + 8 * i), I.f64(x), I.f64store(0))),
    ...(['alarm', 'steps_behind', 'hit'] as const).map((k) => code(I.i32(e(k)), anyStep(plan[k]), I.store(0))),
    I.i32(w('flash')), flashing, ...(plan.flashIgnoresMotion ? [] : [code(I.i32(STATE), I.load(0), I.eqz, I.and)]), I.store(0),
  );
  const label = `rules_${plan.alarm.join('-')}_${plan.steps_behind.join('-')}_${plan.hit.join('-')}_${plan.flashSteps}_${plan.flashIgnoresMotion ? 'ignores' : 'keeps'}`;
  return programOf(label, module(step));
}

export const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #933 acceptance tests at test time.' };
export const SIZE: [number, number] = [1920, 1080];
export const MOVES = ['left', 'right', 'jump', 'sprint'] as const;
export const BUTTONS = ['fire', 'use'] as const;
const KEYS: Record<string, string> = { left: 'ArrowLeft', right: 'ArrowRight', jump: 'Space', sprint: 'ShiftLeft', fire: 'KeyF', use: 'KeyE' };
export const SHELL_ID = 'game';
export const TEXT_SIZES = [100, 125, 150];
export const ALARM_STEPS = [120, 480];
export const BEHIND_STEPS = [300];
export const HIT_STEPS = [60, 75, 90, 105];
export const FLASH_STEPS = 4;
export const RATE = 48_000;

export interface Variant {
  noToggle?: boolean;
  fireUnbound?: boolean;
  sounds?: boolean;
  caption?: { alarm: number | null; steps_behind: number };
  hud?: { w: number; h: number };
  look?: Record<string, string>;
  motion?: { flashIgnoresMotion: boolean };
  classes?: Record<string, string[]>;
  pickup?: { size: number; distance: number };
}

const order = (k: number): string => `a${String(k).padStart(4, '0')}`;
const ordered = (items: Record<string, Obj>): Obj => Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: order(k), ...item }]));

export function controls(v: Variant): Obj {
  const actions = (list: readonly string[]): Obj => Object.fromEntries(list.map((a) => [a, { keys: [KEYS[a]!], ...(a === 'sprint' ? { release: true } : {}) }]));
  return {
    moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: actions(MOVES), contexts: { play: [...MOVES] }, bindings: 'rules.bindings', ...(v.noToggle ? {} : { toggle: 'rules.toggle' }) },
    buttons: { kind: 'actions', class: 'document', label: 'Buttons', role: 'application', actions: actions(BUTTONS), contexts: { play: [...BUTTONS] }, bindings: v.fireUnbound ? 'none' : 'rules.bindings_b' },
  };
}
export const WRITES: Obj = {
  bindings: { type: 'i32', count: 4 * MOVES.length }, bindings_b: { type: 'i32', count: 4 * BUTTONS.length }, toggle: { type: 'i32', count: MOVES.length },
  flash: { type: 'i32', count: 1 }, position: { type: 'vec3', count: 1 }, target: { type: 'vec3', count: 1 },
};
export const EMITS: Obj = { alarm: { fields: {} }, steps_behind: { fields: {} }, hit: { fields: {}, max_per_step: 4 } };
export const logicParams = (sha: string): Obj => ({ program: sha, step_rate: 60, reads: ['moves', 'buttons'], settings: { reduced_motion: 0 }, writes: WRITES, emits: EMITS });
export const probePiece = (p: Program, v: Variant = {}): Obj => ({
  seed: 933, controls: controls(v), items: { rules: { kind: 'logic@1', params: logicParams(p.sha) } }, assets: { [p.sha]: p.bytes.toString('base64') },
});
export const planOf = (v: Variant): Plan => ({ alarm: ALARM_STEPS, steps_behind: BEHIND_STEPS, hit: v.motion ? HIT_STEPS : [], flashSteps: FLASH_STEPS, flashIgnoresMotion: v.motion?.flashIgnoresMotion ?? false });
export const POSE = { position: [960, 540, 1000], target: [960, 540, 0] };
export const TIERS = ['tier_1', 'tier_2', 'tier_3'] as const;

function settingsScreen(v: Variant): Obj {
  const all = [...MOVES, ...(v.fireUnbound ? BUTTONS.filter((a) => a !== 'fire') : BUTTONS)];
  const rows: Obj[] = [
    ...all.map((a) => ({ id: `bind_${a}`, control: { kind: 'choice', does: { set: `bindings.${a}` } } })),
    ...(v.noToggle ? [] : [{ id: 'toggle_sprint', control: { kind: 'toggle', does: { set: 'toggle.sprint' } } }]),
    { id: 'text_size_choice', control: { kind: 'choice', does: { set: 'text_size' } } },
    { id: 'motion_toggle', control: { kind: 'toggle', does: { set: 'reduced_motion' } } },
    { id: 'settings_back', control: { kind: 'press', does: 'back' } },
  ];
  const items: Obj = { settings_ground: { kind: 'rect@1', params: { box: [0, 0, SIZE[0], SIZE[1]], paint: { fill: { role: 'ground' } } } } };
  rows.forEach((r, i) => {
    items[r.id] = { kind: 'rect@1', params: { box: [660, 40 + i * 80, 600, 64], radius: 12, paint: { fill: { role: 'accent' } } } };
    items[`${r.id}_label`] = { kind: 'text@1', params: { text: r.id.replace(/_/g, ' '), font: 'body', size: 24, box: { w: 560, h: 32 }, autosize: 'none', paint: { fill: { role: 'ink' } } }, at: { pos: [680, 56 + i * 80, 0] } };
  });
  return {
    doc: { format: 1, profile: 'board', title: 'Settings', description: 'The #933 fixture game\'s settings screen.', seed: 933, size: SIZE, items: ordered(items) },
    controls: Object.fromEntries(rows.map((r) => [r.id, { ...r.control, item: r.id, text: `${r.id}_label` }])),
  };
}
export function shellItem(v: Variant): Obj {
  const all = [...MOVES, ...BUTTONS].filter((a) => !(v.fireUnbound && a === 'fire'));
  return {
    kind: 'shell@1',
    params: {
      screens: { settings: settingsScreen(v) }, levels: [],
      settings: { text_size: TEXT_SIZES, reduced_motion: false, volume: { master: 0 }, bindings: Object.fromEntries(all.map((a) => [a, [KEYS[a]!]])), toggle: v.noToggle ? [] : ['sprint'] },
    },
  };
}

export const LOOK_ROLES: Record<string, string> = { ground: '#6b6b6b', hazard: '#a0a0a0', pickup: '#ffffff', team_a: '#e69f00', team_b: '#0072b2', tier_1: '#555555', tier_2: '#3b7dd8', tier_3: '#ff8800' };
export function lookOf(id: string, roles: Record<string, string>): { id: string; sha: string; bytes: Buffer } {
  const def = {
    id, format: 1, basis: 'drawing', license: 'CC0-1.0', description: `The #933 acceptance look ${id}: flat roles whose colors the tests know.`,
    palette: { ...roles, ink: '#1b1d22', paper: '#f4f4f4', accent: '#2c3e7b', raised: '#e3e4e6', white: '#ffffff' },
    roles: { ...Object.fromEntries(Object.keys(roles).map((r) => [r, r])), ink: 'ink', paper: 'paper', accent: 'accent', raised: 'raised', white: 'white' },
    themes: { light: {} }, data_distance: 0.06,
    fonts: { body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false } },
  };
  const bytes = Buffer.from(`${JSON.stringify(def, null, 1)}\n`);
  return { id, sha: createHash('sha256').update(bytes).digest('hex'), bytes };
}

export const SCORE_TEXT = 'Score 000000';
export const HUD_FONT = 24;
export const HUD_FITS = { w: 420, h: 60 };
export const HUD_OVERFLOWS = { w: 215, h: 44 };
const hudItems = (box: { w: number; h: number }): Record<string, Obj> => ({
  score_plate: { kind: 'rect@1', params: { box: [40, 40, box.w + 20, box.h + 20], radius: 8, paint: { fill: { role: 'raised' } } } },
  score: { kind: 'text@1', params: { text: SCORE_TEXT, font: 'body', size: HUD_FONT, box, autosize: 'none', max_lines: 1, overflow: 'mask', paint: { fill: { role: 'ink' } } }, at: { pos: [50, 50, 0] } },
});

export function encodeWav16(samples: Float32Array): Buffer {
  const data = samples.length * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(data, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), 44 + 2 * i);
  return b;
}
export function tone(hz: number, seconds: number): Buffer {
  const x = new Float32Array(Math.round(RATE * seconds));
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.cos((2 * Math.PI * hz * i) / RATE);
  return encodeWav16(x);
}
export const CAPTIONS: Obj = { from: 'spawns', box: [360, 900, 1200, 120], max_chars: 42, max_lines: 2, min_dur: 1, max_cps: 20, gap_frames: 2, font: 'body', size: 32, plate: 'raised', profile: 'game' };
const spawn = (kind: string, sha: string, caption: { text: string; dur: number } | null): Obj => ({
  on: { list: 'rules.occurrences', kinds: [kind] }, play: { src: { asset: sha }, in: 0, out: '0.25s' }, ...(caption ? { caption } : {}),
});

export const FLASH_ITEM = 'flash';
const flashItems = (): Record<string, Obj> => ({
  flash_rect: { kind: 'rect@1', params: { box: [0, 0, SIZE[0], SIZE[1]], paint: { fill: { role: 'white' } } }, visible: false },
  [FLASH_ITEM]: { kind: 'group@1', params: { flip: { array: 'rules.flash[0]', map: { 1: 'flash_rect' } } } },
});
export const SHAKE: Obj = { by: 0.5, hz: 2 };
export const SHOTS = (): Obj => ({ play: { id: 'play', start: '0s', end: '12s', camera: 'cam', move: { logic: { position: 'rules.position', target: 'rules.target' } }, shake: SHAKE, essential: false } });

export const TILE = 64;
const tiles = (cls: string, role: string, n: number, y: number): Record<string, Obj> => Object.fromEntries(Array.from({ length: n }, (_, i) => [
  `${cls}_${i}`, { kind: 'rect@1', role: 'part', params: { box: [i * TILE, y, TILE, TILE], paint: { fill: { role } } } },
]));
export const PICKUP_M = 0.15;
export const PICKUP_FROM_M = 18;
export const VFOV_DEG = 60;
export const widerFov = (vfov: number, aspect: number): number => (2 * Math.atan(Math.tan((vfov * Math.PI) / 360) * aspect) * 180) / Math.PI;
export const projectedPx = (size: number, distance: number, vfov: number, heightPx: number): number => (size / (2 * distance * Math.tan((vfov * Math.PI) / 360))) * heightPx;

export const CLASS_TILES = 6;
export function collectionsOf(classes: Record<string, string[]>): Obj {
  return Object.fromEntries(Object.entries(classes).map(([c, members]) => [c, { members }]));
}
export interface Built { document: Obj; assets: Record<string, Buffer> }
export function documentOf(id: string, program: Program, v: Variant = {}): Built {
  const look = lookOf(`look_${id.toLowerCase()}`, { ...LOOK_ROLES, ...(v.look ?? {}) });
  const assets: Record<string, Buffer> = { [program.sha]: program.bytes, [look.sha]: look.bytes };
  const meta: Obj = { rules_program: { sha256: program.sha, license: LICENSE }, [look.id]: { sha256: look.sha, license: LICENSE } };
  const scene = v.pickup !== undefined;
  const items: Record<string, Obj> = {
    cam: scene
      ? { kind: 'camera@1', params: { projection: 'perspective', position: [0, PICKUP_M / 2, v.pickup?.distance ?? PICKUP_FROM_M], target: [0, PICKUP_M / 2, 0], fov: widerFov(VFOV_DEG, SIZE[0] / SIZE[1]), near: 0.1, far: 500 } }
      : { kind: 'camera@1', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
    rules: { kind: 'logic@1', params: logicParams(program.sha) },
    [SHELL_ID]: shellItem(v),
    ...(scene ? { ground_plate: { kind: 'plate@1', role: 'part', params: { grid: [1, 1], size: [40, 40] } } } : {
      ...tiles('ground', 'ground', CLASS_TILES, 960),
      ...tiles('hazard', 'hazard', 2, 896),
      ...tiles('team_a', 'team_a', 1, 512),
      ...tiles('team_b', 'team_b', 1, 576),
      ...TIERS.reduce((o, t, i) => ({ ...o, ...tiles(t, t, 1, 128 + i * TILE) }), {}),
    }),
    ...(v.hud ? hudItems(v.hud) : {}),
    ...(v.motion ? flashItems() : {}),
  };
  if (v.pickup) items['pickup_gem'] = { kind: 'plate@1', role: 'part', params: { grid: [1, 1], size: [v.pickup.size, v.pickup.size] }, at: { pos: [0, v.pickup.size / 2, 0], rot: [90, 0, 0] } };
  const spawns: Obj = {};
  if (v.sounds) {
    const alarm = tone(880, 0.25);
    const behind = tone(440, 0.25);
    const [a, b] = [alarm, behind].map((x) => createHash('sha256').update(x).digest('hex')) as [string, string];
    assets[a] = alarm; assets[b] = behind;
    meta['alarm_tone'] = { sha256: a, license: LICENSE }; meta['behind_tone'] = { sha256: b, license: LICENSE };
    const c = v.caption ?? { alarm: 1.5, steps_behind: 1.5 };
    spawns['alarm_sound'] = spawn('alarm', a, c.alarm === null ? null : { text: 'Alarm!', dur: c.alarm });
    spawns['behind_sound'] = spawn('steps_behind', b, { text: 'Footsteps behind you', dur: c.steps_behind });
  }
  const classes = v.classes ?? (scene ? { ground: ['ground_plate'], pickup: ['pickup_gem'] } : {
    ground: Array.from({ length: CLASS_TILES }, (_, i) => `ground_${i}`), hazard: ['hazard_0', 'hazard_1'],
    team_a: ['team_a_0'], team_b: ['team_b_0'], ...Object.fromEntries(TIERS.map((t) => [t, [`${t}_0`]])),
  });
  const document: Obj = {
    format: 1, id, profile: scene ? 'scene' : 'figure', title: `#933 ${id}`, description: `The #933 acceptance tests' fixture game ${id}.`,
    size: SIZE, seed: 933, camera: 'cam', transport: { span: '12s', frame_rate: [60, 1], sample_rate: RATE },
    requires: { modules: { input: '^1', logic: '^1', ...(scene ? { scene3d: '^1' } : {}) } },
    look: { asset: `${look.id}@1`, theme: 'light' },
    items: ordered(items), controls: controls(v), collections: collectionsOf(classes),
    ...(v.motion ? { shots: SHOTS() } : {}),
    ...(v.sounds ? { spawns, captions: CAPTIONS } : {}),
    assets: meta,
  };
  return { document, assets };
}

export function fixture(doc: string, v: Variant = {}): { at: string; built: Built; program: Program } {
  const probe = probeProgram();
  const map = layoutOf(probePiece(probe, v), 'rules', `the fixture ${doc}'s logic layout`);
  const program = rulesProgram(map, planOf(v), POSE);
  const built = documentOf(doc, program, v);
  return { at: putDoc(doc, built.document, built.assets), built, program };
}

export const HELD = 'held';
export function heldProgram(): Program {
  const [N, E, A, T, X] = [1, 2, 3, 4, 5];
  const held = (v: number): number[] => code(I.get(X), I.i32(4), I.ltU, I.if, I.get(X), I.i32(4), I.mul, I.i32(WRITES_AT), I.add, I.i32(v), I.store(0), I.end);
  const step = code(
    I.i32(READS_AT), I.load(0), I.set(N),
    I.get(N), I.i32(16), I.gtU, I.if, I.i32(16), I.set(N), I.end,
    I.i32(0), I.set(E),
    I.block, I.loop,
    I.get(E), I.get(N), I.geU, I.brIf(1),
    I.get(E), I.i32(24), I.mul, I.i32(READS_AT + 16), I.add, I.set(A),
    I.get(A), I.load(0), I.set(T),
    I.get(A), I.load(4), I.set(X),
    I.get(T), I.i32(0), I.eq, I.if, held(1), I.end,
    I.get(T), I.i32(3), I.eq, I.if, held(0), I.end,
    I.get(E), I.i32(1), I.add, I.set(E),
    I.br(0),
    I.end, I.end,
  );
  return programOf('held', module(step, [0x01, 0x05, 0x7f]));
}
export const STEP_FLICKS = 705_600_000 / 60;
export function toggleArray(slot: number): Obj {
  return { type: 'i32', count: 4, every: STEP_FLICKS, linear: false, steps: [{ step: 0, changed: [[0, 1]], values: [[0, [slot]]] }] };
}
export function sprintDoc(p: Program, toggle: number | null): Obj {
  return {
    format: 1, id: 'sprint', profile: 'figure', title: '#933 sprint', description: 'The #933 acceptance tests\' sprint document.', size: [480, 240], seed: 933, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
      rules: { kind: 'logic@1', params: { program: p.sha, step_rate: 60, reads: ['moves'], writes: { [HELD]: { type: 'i32', count: 4 }, toggle: { type: 'i32', count: 4 } } } },
    }),
    controls: { moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: { sprint: { keys: ['ShiftLeft'], release: true } }, contexts: { play: ['sprint'] }, ...(toggle === null ? {} : { toggle: 'rules.toggle' }) } },
    ...(toggle === null ? {} : { arrays: { 'rules.toggle': toggleArray(toggle) } }),
    assets: { rules_program: { sha256: p.sha, license: LICENSE } },
  };
}
