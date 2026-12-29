import { expect } from 'vitest';
import { keepAsset, type Obj } from '../184/helpers.ts';
import { checkCall, onLogic } from '../533/helpers.ts';
import { assemble } from '../555/helpers.ts';
import { CLIMB, RISING_GATES, RISING_LINE, lapLength, loopAt, loopGates, loopLine, type Box, type V3 } from './course.ts';

export const SEED = 5992;
export const CRAFT = 'craft';
export const LINE = 'line';
export const PAD = 'pad';
export const PATH = { pos: `${CRAFT}.pos`, rot: `${CRAFT}.rot`, speed: `${CRAFT}.speed`, alive: `${CRAFT}.alive`, rows: `${CRAFT}.rows`, count: `${CRAFT}.count` } as const;

const RATE = 60;
const THROTTLE = 4;
const BRAKE = 8;
const TOP_SPEED = 30;
const YAW_RATE = 60;
const PITCH_RATE = 30;
const ROLL_RATE = 90;
const TURN_ACCEL = 12;
const GRAVITY = 9.81;
const FULL_STICK = 64;
const STEEPEST_PITCH = 60;
const SLOWEST_TURNING_SPEED = 1;

export type Steers = 'yaw' | 'roll' | 'none';
export interface Fixture {
  name: string;
  steers: Steers;
  line: V3[];
  closed: boolean;
  gates: Record<string, Box>;
  heading: number;
  ignoresPitch: boolean;
}

export const YAWING_ON_THE_CLIMB: Fixture = {
  name: 'yawing_on_the_climb', steers: 'yaw', line: loopLine(CLIMB), closed: true, gates: loopGates(CLIMB), heading: 0, ignoresPitch: false,
};
export const IGNORES_THE_PITCH_STICK: Fixture = { ...YAWING_ON_THE_CLIMB, name: 'ignores_the_pitch_stick', ignoresPitch: true };
export const RIDER_ON_THE_CLIMB: Fixture = { ...YAWING_ON_THE_CLIMB, name: 'rider_on_the_climb', steers: 'none' };
export const BANKING_ON_THE_OVAL: Fixture = {
  name: 'banking_on_the_oval', steers: 'roll', line: loopLine(0), closed: true, gates: loopGates(0), heading: 0, ignoresPitch: false,
};
export const YAWING_BESIDE_A_RISE: Fixture = {
  name: 'yawing_beside_a_rise', steers: 'yaw', line: RISING_LINE, closed: false, gates: RISING_GATES, heading: -90, ignoresPitch: false,
};

const actionsOf = (steers: Steers): Obj => ({
  brake: { control: PAD, action: 'brake', args: 'none' },
  throttle: { control: PAD, action: 'throttle', args: 'none' },
  ...(steers === 'none' ? {} : {
    pitch: { control: PAD, action: 'right', args: 'stick' },
    [steers]: { control: PAD, action: 'left', args: 'stick' },
  }),
});

export const playOf = (f: Fixture): Obj => ({
  craft: {
    units: { pos: PATH.pos, rot: PATH.rot, speed: PATH.speed, alive: PATH.alive, self: 0 },
    regions: f.gates,
    throttle: 'throttle',
    brake: 'brake',
    ...(f.steers === 'none' ? {} : {
      pitch: { action: 'pitch', rate: PITCH_RATE },
      [f.steers]: { action: f.steers, rate: f.steers === 'yaw' ? YAW_RATE : ROLL_RATE },
    }),
    turn_accel: TURN_ACCEL,
  },
  actions: actionsOf(f.steers),
  legal: { rows: PATH.rows, count: PATH.count },
});

const CONTROLS: Obj = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { brake: { keys: ['KeyS'], pad: ['l2'], release: true }, throttle: { keys: ['KeyW'], pad: ['r2'], release: true } },
    contexts: { play: ['brake', 'throttle'] },
    sticks: { left: { dead_zone: 0.2 }, right: { dead_zone: 0.2 } },
  },
};
const BRAKE_INDEX = 0;
const THROTTLE_INDEX = 1;
const MOST_ACTIONS = 4;
const WRITES: Obj = {
  pos: { type: 'vec3' }, rot: { type: 'quat' }, speed: { type: 'f64' }, alive: { type: 'i32' },
  rows: { type: 'i32', count: 3 * MOST_ACTIONS }, count: { type: 'i32' },
};

const READS_AT = 0;
const WRITES_AT = 40960;
const STATE = 49152;
const TRACK = 65536;
const TRACK_ROWS = 576;
const TRACK_ROW_BYTES = 56;
const HALF_SIN = STATE;
const HALF_COS = STATE + 8;
const PITCH_TAN = STATE + 16;
const BANK_TAN = STATE + 24;
const X = STATE + 32;
const Y = STATE + 40;
const Z = STATE + 48;
const SPEED = STATE + 56;
const ALONG = STATE + 64;
const STICKS = STATE + 80;
const HELD = STATE + 96;
const HEAD = `(memory (export "memory") 2 2)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))`;

const num = (v: number): string => `(f64.const ${v})`;
const load = (at: number): string => `(f64.load (i32.const ${at}))`;
const store = (at: number, v: string): string => `(f64.store (i32.const ${at}) ${v})`;
const get = (name: string): string => `(local.get $${name})`;
const set = (name: string, v: string): string => `(local.set $${name} ${v})`;
const add = (a: string, b: string): string => `(f64.add ${a} ${b})`;
const sub = (a: string, b: string): string => `(f64.sub ${a} ${b})`;
const mul = (a: string, b: string): string => `(f64.mul ${a} ${b})`;
const div = (a: string, b: string): string => `(f64.div ${a} ${b})`;
const within = (v: string, limit: string): string => `(f64.max (f64.neg ${limit}) (f64.min ${limit} ${v}))`;
const rootOfOnePlusSquare = (v: string): string => `(f64.sqrt ${add(num(1), mul(v, v))})`;
const held = (index: number): string => `(f64.convert_i32_s (i32.load (i32.const ${HELD + 4 * index})))`;
const stick = (index: number): string => `(f64.convert_i32_s (i32.load (i32.const ${STICKS + 4 * index})))`;
const radiansPerStickUnit = (rate: number): number => (rate * Math.PI) / 180 / FULL_STICK;

const itemParams = (program: string): Obj => ({ program, step_rate: RATE, reads: [PAD], writes: WRITES });

interface Slot { region: string; name: string; offset: number; size: number }
let slots: Slot[] | undefined;
function layout(): Slot[] {
  if (slots) return slots;
  const probe = assemble('probe5992', `(module ${HEAD} (func (export "init") (param $seed i64)) (func (export "step") (param $k i64)))`);
  const piece = {
    seed: SEED, class: 'figure', controls: CONTROLS,
    items: { [CRAFT]: { kind: 'logic@1', params: itemParams(probe.sha) } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onLogic([checkCall(piece as never)]) as Obj[];
  expect(reply?.['ok'], `deep-logic check takes the craft's layout probe: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  const entries = reply!['items'][CRAFT]['layout']['entries'] as Slot[];
  slots = entries;
  return entries;
}
function slotOf(region: string, name: string): Slot {
  const s = layout().find((x) => x.region === region && x.name === name);
  if (!s) throw Error(`the layout has no ${region} entry ${name}`);
  return s;
}
function publish(name: string, values: string[]): string {
  const s = slotOf('writes', name);
  const size = s.size / values.length;
  return values.map((v, k) => {
    const at = WRITES_AT + s.offset + size * k;
    return size === 4 ? `(f32.store (i32.const ${at}) (f32.demote_f64 ${v}))` : store(at, v);
  }).join('\n    ');
}
const publishInt = (name: string, row: number, v: number): string => `(i32.store (i32.const ${WRITES_AT + slotOf('writes', name).offset + 4 * row}) (i32.const ${v}))`;

function trackData(): string {
  const lap = lapLength(CLIMB);
  const bytes = Buffer.alloc((TRACK_ROWS + 1) * TRACK_ROW_BYTES);
  for (let i = 0; i <= TRACK_ROWS; i++) {
    const { pos, heading, grade } = loopAt(CLIMB, (lap * i) / TRACK_ROWS);
    const hs = Math.sin(heading / 2);
    const hc = Math.cos(heading / 2);
    const ps = Math.sin(grade / 2);
    const pc = Math.cos(grade / 2);
    [...pos, -hc * ps, hs * pc, hs * ps, hc * pc].forEach((v, j) => bytes.writeDoubleLE(v, TRACK_ROW_BYTES * i + 8 * j));
  }
  return Array.from(bytes, (b) => `\\${b.toString(16).padStart(2, '0')}`).join('');
}

function readEntries(): string {
  const pad = READS_AT + slotOf('reads', PAD).offset;
  return `(local.set $n (i32.load (i32.const ${pad})))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
      (local.set $e (i32.add (i32.const ${pad + 16}) (i32.mul (local.get $j) (i32.const 24))))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $of (i32.load offset=4 (local.get $e)))
      (if (i32.eq (local.get $tag) (i32.const 1))
        (then (i32.store (i32.add (i32.const ${STICKS}) (i32.shl (local.get $of) (i32.const 2))) (i32.load offset=8 (local.get $e)))))
      (if (i32.eqz (local.get $tag))
        (then (i32.store (i32.add (i32.const ${HELD}) (i32.shl (local.get $of) (i32.const 2))) (i32.const 1))))
      (if (i32.eq (local.get $tag) (i32.const 3))
        (then (i32.store (i32.add (i32.const ${HELD}) (i32.shl (local.get $of) (i32.const 2))) (i32.const 0))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))`;
}

const changeSpeed = `${set('v', add(load(SPEED), sub(mul(held(THROTTLE_INDEX), num(THROTTLE / RATE)), mul(held(BRAKE_INDEX), num(BRAKE / RATE)))))}
    ${set('v', `(f64.max ${num(0)} (f64.min ${num(TOP_SPEED)} ${get('v')}))`)}
    ${store(SPEED, get('v'))}`;

const turnTangent = (at: number, angle: string, steepest: number): string => `${set('d', angle)}
    ${set('d', add(get('d'), div(mul(get('d'), mul(get('d'), get('d'))), num(3))))}
    ${store(at, within(div(add(load(at), get('d')), sub(num(1), mul(load(at), get('d')))), num(steepest)))}`;

const turningSpeed = `(f64.max ${get('v')} ${num(SLOWEST_TURNING_SPEED)})`;
const yawByStick = set('w', within(mul(stick(0), num(radiansPerStickUnit(YAW_RATE))), div(num(TURN_ACCEL), turningSpeed)));
const yawByBank = `${turnTangent(BANK_TAN, mul(stick(0), num(radiansPerStickUnit(ROLL_RATE) / RATE)), TURN_ACCEL / GRAVITY)}
    ${set('w', div(mul(num(GRAVITY), load(BANK_TAN)), turningSpeed))}`;

const halfAngle = (tangentAt: number, sine: string, cosine: string): string => `${set('q', div(load(tangentAt), add(num(1), rootOfOnePlusSquare(load(tangentAt)))))}
    ${set(cosine, div(num(1), rootOfOnePlusSquare(get('q'))))}
    ${set(sine, mul(get('q'), get(cosine)))}`;

const steerAndMove = (f: Fixture): string => `${f.steers === 'yaw' ? yawByStick : yawByBank}
    ${set('d', mul(get('w'), num(0.5 / RATE)))}
    ${set('hs', add(load(HALF_SIN), mul(load(HALF_COS), get('d'))))}
    ${set('hc', sub(load(HALF_COS), mul(load(HALF_SIN), get('d'))))}
    ${set('q', `(f64.sqrt ${add(mul(get('hs'), get('hs')), mul(get('hc'), get('hc')))})`)}
    ${set('hs', div(get('hs'), get('q')))}
    ${set('hc', div(get('hc'), get('q')))}
    ${store(HALF_SIN, get('hs'))}
    ${store(HALF_COS, get('hc'))}
    ${turnTangent(PITCH_TAN, f.ignoresPitch ? num(0) : mul(stick(1), num(radiansPerStickUnit(PITCH_RATE) / RATE)), Math.tan((STEEPEST_PITCH * Math.PI) / 180))}
    ${set('level', div(mul(get('v'), num(1 / RATE)), rootOfOnePlusSquare(load(PITCH_TAN))))}
    ${store(X, add(load(X), mul(get('level'), mul(num(2), mul(get('hs'), get('hc'))))))}
    ${store(Y, add(load(Y), mul(get('level'), load(PITCH_TAN))))}
    ${store(Z, add(load(Z), mul(get('level'), sub(mul(get('hc'), get('hc')), mul(get('hs'), get('hs'))))))}
    ${halfAngle(PITCH_TAN, 'ps', 'pc')}
    ${halfAngle(BANK_TAN, 'bs', 'bc')}
    ${set('ax', `(f64.neg ${mul(get('hc'), get('ps'))})`)}
    ${set('ay', mul(get('hs'), get('pc')))}
    ${set('az', mul(get('hs'), get('ps')))}
    ${set('aw', mul(get('hc'), get('pc')))}
    ${publish('pos', [load(X), load(Y), load(Z)])}
    ${publish('rot', [
    sub(mul(get('ax'), get('bc')), mul(get('bs'), get('ay'))),
    add(mul(get('ay'), get('bc')), mul(get('bs'), get('ax'))),
    sub(mul(get('az'), get('bc')), mul(get('bs'), get('aw'))),
    add(mul(get('aw'), get('bc')), mul(get('bs'), get('az'))),
  ])}`;

function rideTheLine(): string {
  const lap = lapLength(CLIMB);
  const blended = (j: number): string => {
    const here = `(f64.load offset=${8 * j} (local.get $e))`;
    return add(here, mul(get('q'), sub(`(f64.load offset=${TRACK_ROW_BYTES + 8 * j} (local.get $e))`, here)));
  };
  const rot = ['ax', 'ay', 'az', 'aw'];
  const squares = rot.map((name) => mul(get(name), get(name))).reduce((a, b) => add(a, b));
  return `${set('d', add(load(ALONG), mul(get('v'), num(1 / RATE))))}
    (if (f64.ge ${get('d')} ${num(lap)}) (then ${set('d', sub(get('d'), num(lap)))}))
    ${store(ALONG, get('d'))}
    ${set('q', mul(get('d'), num(TRACK_ROWS / lap)))}
    (local.set $j (i32.trunc_f64_s ${get('q')}))
    ${set('q', sub(get('q'), '(f64.convert_i32_s (local.get $j))'))}
    (local.set $e (i32.add (i32.const ${TRACK}) (i32.mul (local.get $j) (i32.const ${TRACK_ROW_BYTES}))))
    ${publish('pos', [blended(0), blended(1), blended(2)])}
    ${rot.map((name, k) => set(name, blended(3 + k))).join('\n    ')}
    ${set('d', `(f64.sqrt ${squares})`)}
    ${publish('rot', rot.map((name) => div(get(name), get('d'))))}`;
}

function programText(f: Fixture): string {
  const half = (f.heading * Math.PI) / 360;
  const actions = Object.keys(actionsOf(f.steers)).length;
  return `(module
  ${HEAD}
  ${f.steers === 'none' ? `(data (i32.const ${TRACK}) "${trackData()}")` : ''}
  (func (export "init") (param $seed i64)
    ${store(HALF_SIN, num(Math.sin(half)))}
    ${store(HALF_COS, num(Math.cos(half)))})
  (func (export "step") (param $k i64)
    (local $n i32) (local $j i32) (local $e i32) (local $tag i32) (local $of i32)
    (local $v f64) (local $w f64) (local $d f64) (local $q f64) (local $level f64)
    (local $hs f64) (local $hc f64) (local $ps f64) (local $pc f64) (local $bs f64) (local $bc f64)
    (local $ax f64) (local $ay f64) (local $az f64) (local $aw f64)
    ${readEntries()}
    ${changeSpeed}
    ${f.steers === 'none' ? rideTheLine() : steerAndMove(f)}
    ${publish('speed', [get('v')])}
    ${publishInt('alive', 0, 1)}
    ${Array.from({ length: actions }, (_, a) => publishInt('rows', 3 * a, a)).join('\n    ')}
    ${publishInt('count', 0, actions)}))`;
}

const documents = new Map<string, Obj>();
export function documentOf(f: Fixture): Obj {
  const known = documents.get(f.name);
  if (known) return known;
  const program = keepAsset(assemble(f.name, programText(f)));
  const document: Obj = {
    seed: SEED,
    controls: CONTROLS,
    items: {
      [CRAFT]: { kind: 'logic@1', params: itemParams(program.sha) },
      [LINE]: { kind: 'curve@1', params: { points: f.line, closed: f.closed, mode: f.closed ? 'catmull_rom' : 'linear' } },
    },
  };
  documents.set(f.name, document);
  return document;
}
