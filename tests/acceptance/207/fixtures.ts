import { FLICKS, assemble, atSeconds, hex, i16le, putEvidence, type JsonObject, type Program } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #207 acceptance tests.' };
export const SEED = 207;
export const PAGE: [number, number] = [480, 240];
const READ = 8;
const WRITES_AT = 16384;
const STATE = 32768;
const head = `
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))`;
const pad8 = (n: number): number => Math.ceil(n / 8) * 8;
export const stride = (bytes: number): number => 8 + pad8(bytes);
const entryAt = (bytes: number, i: string): string => `(i32.add (i32.const ${READ + 8}) (i32.mul ${i} (i32.const ${stride(bytes)})))`;
const lastAt = (bytes: number): string => entryAt(bytes, '(i32.sub (local.get $n) (i32.const 1))');
const eachEntry = (body: string): string => `
    (local.set $i (i32.const 0))
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      ${body}
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $next)))`;

type Writes = [string, 'i32' | 'f64', number][];
export interface Rules { id: string; program: Program; reads: string[]; writes: Writes }
const logicItem = (r: Rules, order: string): JsonObject => ({
  id: r.id, kind: 'logic@1', name: `Logic ${r.id}`, order,
  params: { program: r.program.sha, step_rate: 60, reads: r.reads, writes: Object.fromEntries(r.writes.map(([n, type, count]) => [n, { type, count }])) },
});

export const MIDI_BYTES = 4;
export function midiProgram(): Program {
  return assemble('midi_notes', `
(module${head}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $n i32) (local $i i32) (local $at i32) (local $s i32) (local $v i32)
    (local.set $n (i32.load (i32.const 0)))${eachEntry(`(local.set $at ${entryAt(MIDI_BYTES, '(local.get $i)')})
      (local.set $s (i32.load8_u offset=1 (local.get $at)))
      (local.set $v (i32.load8_u offset=3 (local.get $at)))
      (if (i32.and (i32.eq (i32.and (local.get $s) (i32.const 240)) (i32.const 144)) (i32.gt_u (local.get $v) (i32.const 0)))
        (then
          (i32.store (i32.const ${STATE}) (i32.add (i32.load (i32.const ${STATE})) (i32.const 1)))
          (i32.store (i32.const ${STATE + 4}) (i32.add (i32.load (i32.const ${STATE + 4})) (local.get $v)))))`)}
    (i32.store (i32.const ${WRITES_AT}) (i32.load (i32.const ${STATE})))
    (i32.store (i32.const ${WRITES_AT + 8}) (i32.load (i32.const ${STATE + 4})))))`);
}
export const MIDI_WRITES: Writes = [['notes', 'i32', 1], ['velocity', 'i32', 1]];

export const PEN_BYTES = 7;
export function penProgram(): Program {
  return assemble('pen_width', `
(module${head}
  (func (export "init") (param $seed i64) (f64.store (i32.const ${STATE}) (f64.const 1)))
  (func (export "step") (param $k i64) (local $n i32)
    (local.set $n (i32.load (i32.const 0)))
    (if (i32.gt_u (local.get $n) (i32.const 0))
      (then (f64.store (i32.const ${STATE})
        (f64.add (f64.const 1) (f64.div (f64.mul (f64.const 8) (f64.convert_i32_u (i32.load16_u ${lastAt(PEN_BYTES)}))) (f64.const 65535))))))
    (f64.store (i32.const ${WRITES_AT}) (f64.load (i32.const ${STATE})))))`);
}
export const PEN_WRITES: Writes = [['width', 'f64', 1]];

export const TOUCHES_BYTES = 121;
export function touchesProgram(): Program {
  const x = (k: number, axis: 0 | 1): string => `(f64.convert_i32_s (i32.load offset=${1 + 12 * k + 2 + 4 * axis} (local.get $at)))`;
  return assemble('touch_scale', `
(module${head}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $n i32) (local $at i32) (local $dx f64) (local $dy f64) (local $d f64)
    (local.set $n (i32.load (i32.const 0)))
    (if (i32.gt_u (local.get $n) (i32.const 0))
      (then
        (local.set $at ${lastAt(TOUCHES_BYTES)})
        (if (i32.ge_u (i32.load8_u (local.get $at)) (i32.const 2))
          (then
            (local.set $dx (f64.sub ${x(1, 0)} ${x(0, 0)}))
            (local.set $dy (f64.sub ${x(1, 1)} ${x(0, 1)}))
            (local.set $d (f64.sqrt (f64.add (f64.mul (local.get $dx) (local.get $dx)) (f64.mul (local.get $dy) (local.get $dy)))))
            (if (f64.eq (f64.load (i32.const ${STATE})) (f64.const 0)) (then (f64.store (i32.const ${STATE}) (local.get $d))))
            (f64.store (i32.const ${STATE + 8}) (f64.div (local.get $d) (f64.load (i32.const ${STATE}))))))))
    (f64.store (i32.const ${WRITES_AT}) (f64.load (i32.const ${STATE + 8})))))`);
}
export const TOUCHES_WRITES: Writes = [['scale', 'f64', 1]];

export const MOTION_BYTES = 12;
export function motionProgram(): Program {
  const axis = (k: number): string => `(i32.store (i32.const ${STATE + 4 * k}) (i32.load16_s offset=${6 + 2 * k} (local.get $at)))`;
  const out = (k: number): string => `(i32.store (i32.const ${WRITES_AT + 4 * k}) (i32.load (i32.const ${STATE + 4 * k})))`;
  return assemble('motion_accel', `
(module${head}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $n i32) (local $at i32)
    (local.set $n (i32.load (i32.const 0)))
    (if (i32.gt_u (local.get $n) (i32.const 0))
      (then (local.set $at ${lastAt(MOTION_BYTES)}) ${axis(0)} ${axis(1)} ${axis(2)}))
    ${out(0)} ${out(1)} ${out(2)}))`);
}
export const MOTION_WRITES: Writes = [['accel', 'i32', 3]];

export const TILT_BYTES = 4;
export const GOAL = 6000;
export function marbleProgram(): Program {
  return assemble('marble', `
(module${head}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $n i32) (local $i i32)
    (local.set $n (i32.load (i32.const 0)))${eachEntry(`(i32.store (i32.const ${STATE}) (i32.add (i32.load (i32.const ${STATE})) (i32.load16_s ${entryAt(TILT_BYTES, '(local.get $i)')})))
      (i32.store (i32.const ${STATE + 4}) (i32.add (i32.load (i32.const ${STATE + 4})) (i32.const 1)))`)}
    (i32.store (i32.const ${WRITES_AT}) (i32.load (i32.const ${STATE})))
    (i32.store (i32.const ${WRITES_AT + 8}) (i32.ge_s (i32.load (i32.const ${STATE})) (i32.const ${GOAL})))
    (i32.store (i32.const ${WRITES_AT + 16}) (i32.load (i32.const ${STATE + 4})))))`);
}
export const MARBLE_WRITES: Writes = [['pos', 'i32', 1], ['reached', 'i32', 1], ['taken', 'i32', 1]];

export function counterProgram(): Program {
  return assemble('counter', `
(module${head}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${STATE}) (i32.add (i32.load (i32.const ${STATE})) (i32.load (i32.const 0))))
    (i32.store (i32.const ${WRITES_AT}) (i32.load (i32.const ${STATE})))))`);
}
export const COUNTER_WRITES: Writes = [['taken', 'i32', 1]];

export interface DeviceOptions { from?: string; fallback?: string | null; cls?: 'document' | 'viewer'; label?: string }
export function deviceControl(device: string, o: DeviceOptions = {}): JsonObject {
  return {
    kind: 'device', class: o.cls ?? 'document', label: o.label ?? `Device ${device}`, role: 'application',
    device: { class: device, ...(o.from ? { from: o.from } : {}) },
    ...(o.fallback === null ? {} : { fallback: o.fallback ?? 'level' }),
  };
}
export const fallbackSlider = (label = 'Level'): JsonObject => ({ kind: 'slider', class: 'document', label, role: 'slider', range: [0, 127], default: 64, increment: 1 });

export interface PieceOptions { title: string; controls: JsonObject; rules?: Rules; items?: JsonObject[]; drivers?: JsonObject; span?: string }
export function piece(evidence: string, o: PieceOptions): JsonObject {
  if (o.rules) putEvidence(evidence, o.rules.program.bytes);
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } },
    { id: 'ground', kind: 'rect@1', name: 'Ground', role: 'part', order: 'a1', params: { box: [0, 0, PAGE[0], PAGE[1]], paint: { fill: { role: 'muted' } } } },
    ...(o.items ?? []),
    ...(o.rules ? [logicItem(o.rules, 'a9')] : []),
  ];
  return {
    format: 1, profile: 'figure', title: `#207 ${o.title}`, description: `The #207 acceptance tests' ${o.title}.`, size: PAGE, seed: SEED, camera: 'cam',
    transport: { span: o.span ?? '20s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', ...(o.rules ? { logic: '^1' } : {}) } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    ...(o.rules ? { assets: { [`${o.rules.id}_program`]: { sha256: o.rules.program.sha, license: LICENSE } } } : {}),
    controls: o.controls,
    ...(o.drivers ? { drivers: o.drivers } : {}),
  };
}

export interface MidiMessage { t: number; port: number; status: number; data1: number; data2: number }
export const NOTE_COUNT = 200;
export const VELOCITY_SUM = 15_873;
export function midiRecording(): MidiMessage[] {
  const velocities = Array.from({ length: NOTE_COUNT }, (_, i) => 40 + ((i * 37) % 80));
  const off = VELOCITY_SUM - velocities.reduce((a, b) => a + b, 0);
  velocities[NOTE_COUNT - 1] = velocities[NOTE_COUNT - 1]! + off;
  const out: MidiMessage[] = [];
  velocities.forEach((v, i) => {
    const t = atSeconds(1 + i * 0.05);
    const note = 48 + (i % 24);
    out.push({ t, port: 0, status: 0x90, data1: note, data2: v });
    out.push({ t: t + Math.round(FLICKS * 0.03), port: 0, status: 0x80, data1: note, data2: 64 });
  });
  return out;
}
export const midiValue = (m: MidiMessage): JsonObject => ({ port: m.port, status: m.status, data1: m.data1, data2: m.data2 });

export const PEN_SAMPLES = 16;
export const PEN_STEP = 4369;
export interface PenSample { t: number; phase: 'down' | 'move' | 'up'; pos: [number, number]; pressure: number }
export function penStroke(): PenSample[] {
  return Array.from({ length: PEN_SAMPLES }, (_, i) => ({
    t: atSeconds(1) + Math.round((i * FLICKS) / 30), phase: i === 0 ? 'down' : i === PEN_SAMPLES - 1 ? 'up' : 'move', pos: [100 + 16 * i, 120], pressure: PEN_STEP * i,
  }));
}
export const penOf = (pressure: number): JsonObject => ({ pressure, tilt_x: 0, tilt_y: 0, twist: 0, tool: 0 });

export const CENTRE: [number, number] = [240, 120];
export const SPREAD_SAMPLES = 11;
export interface TouchFrame { t: number; contacts: { id: number; phase: number; x: number; y: number; pressure: number }[] }
export function spread(): TouchFrame[] {
  return Array.from({ length: SPREAD_SAMPLES }, (_, k) => {
    const d = 100 + 20 * k;
    const phase = k === 0 ? 0 : 1;
    return {
      t: atSeconds(1 + 0.05 * k),
      contacts: [
        { id: 1, phase, x: (CENTRE[0] - d / 2) * 64, y: CENTRE[1] * 64, pressure: 30_000 },
        { id: 2, phase, x: (CENTRE[0] + d / 2) * 64, y: CENTRE[1] * 64, pressure: 30_000 },
      ],
    };
  });
}
export const touchValue = (f: TouchFrame): JsonObject => ({ count: f.contacts.length, contacts: f.contacts });

export const TILT_DEGREES = 30;
export const ACCEL_1G = 4096;
export const tilted = (): JsonObject => ({
  gyro: [0, 0, 0],
  accel: [Math.round(ACCEL_1G * Math.sin((TILT_DEGREES * Math.PI) / 180)), 0, Math.round(ACCEL_1G * Math.cos((TILT_DEGREES * Math.PI) / 180))],
});
export const tiltOf = (accel: number[]): number => (Math.atan2(accel[0]!, accel[2]!) * 180) / Math.PI;

export const PLUGIN = 'test';
export const TILT = 'ext.test.tilt@1';
export const GRIP = 'ext.test.grip@1';
export const tiltBytes = (x: number, y = 0): string => hex([...i16le(x), ...i16le(y)]);
export const TILT_DECLARED: JsonObject = { fields: { x: 'i16', y: 'i16' }, bytes: TILT_BYTES, range: { x: [-900, 900], y: [-900, 900] }, max_per_step: 4, class: 'document' };
export const fixtureOf = (payloads: string[]): JsonObject[] => payloads.map((bytes, k) => ({ at: Math.round((k * FLICKS) / 60), bytes }));
export const tiltDeclaration = (): JsonObject => ({ ...TILT_DECLARED, fixture: fixtureOf(Array.from({ length: 30 }, (_, k) => tiltBytes(10 * k))) });
export const GRIP_RANGE: [number, number] = [0, 1000];
export function gripDeclaration(bytes: number): JsonObject {
  const fields: JsonObject = { force: 'u16' };
  let left = bytes - 2;
  for (let k = 0; left > 0; k++) {
    const take = left >= 2 ? 2 : 1;
    fields[`g${String(k).padStart(3, '0')}`] = take === 2 ? 'u16' : 'u8';
    left -= take;
  }
  const payload = (force: number): string => hex([...i16le(force), ...new Array<number>(bytes - 2).fill(0)]);
  return { fields, bytes, range: { force: GRIP_RANGE }, max_per_step: 4, class: 'document', fixture: fixtureOf(Array.from({ length: 30 }, (_, k) => payload(10 * k))) };
}
export const gripBytes = (force: number, bytes = 200): string => hex([...i16le(force), ...new Array<number>(bytes - 2).fill(0)]);
export const manifestFor = (devices: Record<string, JsonObject>, more: JsonObject = {}): JsonObject => ({
  panels: {}, grant: { hosts: [] }, access: { words: Object.keys(devices).map((c) => `device:${c}`) }, devices, ...more,
});
export function toneWav(seconds: number, hz = 440, rate = 48_000): Buffer {
  const frames = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + frames * 2);
  out.write('RIFF', 0, 'latin1'); out.writeUInt32LE(36 + frames * 2, 4); out.write('WAVE', 8, 'latin1');
  out.write('fmt ', 12, 'latin1'); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36, 'latin1'); out.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) out.writeInt16LE(Math.round(12_000 * Math.sin((2 * Math.PI * hz * i) / rate)), 44 + 2 * i);
  return out;
}
