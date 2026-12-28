import { assemble, putEvidence, type JsonObject, type Program, type Rect } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #1186 acceptance tests.' };
export const SEED = 1186;
export const PAGE: [number, number] = [480, 240];
export const HANDS = 'hands@1';
export const HANDS_BYTES = 111;
export const CONTROL = 'hands';
export const VIEWER = 'preview';
export const PREVIEW_SIZE: [number, number] = [160, 90];
export const PREVIEW_RECT: Rect = [PAGE[0] - PREVIEW_SIZE[0], PAGE[1] - PREVIEW_SIZE[1], PREVIEW_SIZE[0], PREVIEW_SIZE[1]];
export const PLUGIN = 'hands-bridge';

const READ = 16;
const STRIDE = 8 + Math.ceil(HANDS_BYTES / 8) * 8;
const WRITES_AT = 16384;
const STATE = 32768;
const SUM = STATE + 16;
const SEEN = STATE + 48;
const SIDE = STATE + 64;

export function handsProgram(): Program {
  const perHand = (body: (h: number) => string): string => [0, 1, 2, 3].map(body).join('\n    ');
  return assemble('hands_count', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64)
    ${perHand((h) => `(i32.store (i32.const ${SIDE + 4 * h}) (i32.const -1))`)})
  (func (export "step") (param $k i64) (local $n i32) (local $i i32) (local $at i32) (local $h i32)
    (local.set $n (i32.load (i32.const 0)))
    (local.set $i (i32.const 0))
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (local.set $at (i32.add (i32.const ${READ}) (i32.mul (local.get $i) (i32.const ${STRIDE}))))
      (i32.store (i32.const ${STATE}) (i32.add (i32.load (i32.const ${STATE})) (i32.const 1)))
      (local.set $h (i32.and (i32.load8_u (local.get $at)) (i32.const 3)))
      (i32.store (i32.add (i32.const ${SIDE}) (i32.shl (local.get $h) (i32.const 2))) (i32.load8_u offset=1 (local.get $at)))
      (if (i32.eqz (i32.and (i32.load8_u offset=3 (local.get $at)) (i32.const 1)))
        (then
          (f64.store (i32.add (i32.const ${SUM}) (i32.shl (local.get $h) (i32.const 3)))
            (f64.add (f64.load (i32.add (i32.const ${SUM}) (i32.shl (local.get $h) (i32.const 3)))) (f64.convert_i32_u (i32.load16_u offset=6 (local.get $at)))))
          (i32.store (i32.add (i32.const ${SEEN}) (i32.shl (local.get $h) (i32.const 2)))
            (i32.add (i32.load (i32.add (i32.const ${SEEN}) (i32.shl (local.get $h) (i32.const 2)))) (i32.const 1)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $next)))
    (i32.store (i32.const ${WRITES_AT}) (i32.load (i32.const ${STATE})))
    ${perHand((h) => `(i32.store (i32.const ${WRITES_AT + 8 + 4 * h}) (i32.load (i32.const ${SIDE + 4 * h})))`)}
    ${perHand((h) => `(f64.store (i32.const ${WRITES_AT + 24 + 8 * h})
      (if (result f64) (i32.eqz (i32.load (i32.const ${SEEN + 4 * h})))
        (then (f64.const -1))
        (else (f64.div (f64.load (i32.const ${SUM + 8 * h})) (f64.convert_i32_u (i32.load (i32.const ${SEEN + 4 * h})))))))`)}))`);
}
export const HANDS_WRITES: [string, 'i32' | 'f64', number][] = [['entries', 'i32', 1], ['side', 'i32', 4], ['wrist_x', 'f64', 4]];

export interface HandsPieceOptions { from?: string; preview?: boolean; withHands?: boolean; span?: string; program?: Program }
export function handsPiece(evidence: string, o: HandsPieceOptions = {}): JsonObject {
  const withHands = o.withHands ?? true;
  const program = withHands ? (o.program ?? handsProgram()) : null;
  if (program) putEvidence(evidence, program.bytes);
  const controls: JsonObject = {
    level: { kind: 'slider', class: 'document', label: 'Hand height', role: 'slider', range: [0, 100], default: 50, increment: 1 },
    ...(withHands ? {
      [CONTROL]: { kind: 'device', class: 'document', label: 'Your hands, from the camera', role: 'application', device: { class: HANDS, ...(o.from ? { from: o.from } : {}) }, fallback: 'level' },
      ...(o.preview === false || o.from ? {} : { [VIEWER]: { kind: 'device', class: 'viewer', label: 'Camera preview', role: 'img', device: { class: HANDS }, fallback: 'level', preview: { corner: 'bottom_right', size: PREVIEW_SIZE } } }),
    } : {}),
  };
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } },
    { id: 'ground', kind: 'rect@1', name: 'Ground', role: 'part', order: 'a1', params: { box: [0, 0, PAGE[0], PAGE[1]], paint: { fill: { role: 'muted' } } } },
    { id: 'wrist', kind: 'rect@1', name: 'Wrist', role: 'part', order: 'a2', params: { box: [-6, -6, 12, 12], paint: { fill: { role: 'accent' } } }, at: { pos: [-64, PAGE[1] / 2, 0] } },
    ...(program ? [{ id: 'rules', kind: 'logic@1', name: 'Logic rules', order: 'a9', params: { program: program.sha, step_rate: 60, reads: [CONTROL], writes: Object.fromEntries(HANDS_WRITES.map(([n, type, count]) => [n, { type, count }])) } }] : []),
  ];
  return {
    format: 1, profile: 'figure', title: '#1186 hands', description: 'The #1186 acceptance tests\' piece played with a hand in front of the camera.', size: PAGE, seed: SEED, camera: 'cam',
    transport: { span: o.span ?? '70s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', ...(program ? { logic: '^1' } : {}) } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    ...(program ? { assets: { rules_program: { sha256: program.sha, license: LICENSE } } } : {}),
    controls,
    ...(withHands && o.preview !== false && !o.from ? { drivers: { wrist_x: { target: 'items/wrist/at/pos/0', expr: `x * ${PAGE[0]} / 65535`, vars: { x: `controls/${VIEWER}/value/points/0/x` }, fallback: -64 } } } : {}),
  };
}

export const manifestFor = (): JsonObject => ({ panels: {}, grant: { hosts: [] }, access: { words: [`device:${HANDS}`] }, devices: { [HANDS]: {} } });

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
