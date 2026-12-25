import { atlasSet, array, solidAtlas, TEN } from '../535/fixtures.ts';
import { offsets } from '../535/programs.ts';
import { assemble, near, pixel, putEvidence, type Image, type JsonObject, type Program } from '../535/helpers.ts';

export const SIZE: [number, number] = [1920, 1080];
export const STEP_RATE = 10;
export const VEHICLES = 176;
export const LONG_S = 420;
export const SHORT_S = 200;
const PERIOD = (LONG_S - SHORT_S) * STEP_RATE;
const LANES = 16;

type ArrayType = 'bool' | 'i32' | 'f64' | 'vec2';
const WRITES: [string, ArrayType, number][] = [
  ['pos', 'vec2', VEHICLES], ['tail', 'vec2', VEHICLES], ['heading', 'f64', VEHICLES], ['speed', 'f64', VEHICLES], ['gap', 'f64', VEHICLES], ['class', 'i32', VEHICLES],
  ['state', 'i32', VEHICLES], ['lane', 'i32', VEHICLES], ['light', 'i32', VEHICLES], ['turn', 'i32', VEHICLES], ['flip', 'i32', VEHICLES], ['alive', 'bool', VEHICLES],
];
const AT = offsets(WRITES);

const laps = (i: number): number => 3 + (i % 7);
const laneY = (lane: number): number => 60 + 64 * lane;
function vehicleAt(i: number, step: number): { x: number; y: number; light: number; alive: boolean } {
  const k = step % PERIOD;
  const lane = i % LANES;
  return { x: (((i * 379 + laps(i) * k) % PERIOD) * SIZE[0]) / PERIOD, y: laneY(lane), light: 5 + ((lane + Math.floor(k / 300)) % 2), alive: !(i % 11 === 0 && k % 550 < 60) };
}

const slot = (name: string, bytes: number, part = 0): string => `(i32.add (i32.const ${AT[name]! + part}) (i32.mul (local.get $i) (i32.const ${bytes})))`;
const f64 = (name: string, value: string): string => `(f64.store ${slot(name, 8)} ${value})`;
const vec2 = (name: string, x: string, y: string): string => `(f64.store ${slot(name, 16)} ${x}) (f64.store ${slot(name, 16, 8)} ${y})`;
const i32 = (name: string, value: string): string => `(i32.store ${slot(name, 4)} ${value})`;
const n = (value: number): string => `(i32.const ${value})`;
const op = (name: string, a: string, b: string): string => `(i32.${name} ${a} ${b})`;
const [I, K, P] = ['(local.get $i)', '(local.get $n)', '(local.get $p)'];
const LANE = op('rem_u', I, n(LANES));
const cycle = (every: number, of: number, from: string): string => op('rem_u', op('add', from, op('div_u', K, n(every))), n(of));
const half = (place: string): string => `(f64.add (f64.const 0.5) (f64.div (f64.convert_i32_u ${place}) (f64.const ${2 * PERIOD})))`;

const trafficProgram = (): Program => assemble('traffic', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${AT['pos']}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32) (local $n i32) (local $p i32) (local $x f64) (local $y f64)
    (local.set $n (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const ${PERIOD}))))
    (loop $each
      (local.set $p ${op('rem_u', op('add', op('mul', I, n(379)), op('mul', op('add', n(3), op('rem_u', I, n(7))), K)), n(PERIOD))})
      (local.set $x (f64.div (f64.mul (f64.convert_i32_u ${P}) (f64.const ${SIZE[0]})) (f64.const ${PERIOD})))
      (local.set $y (f64.convert_i32_u ${op('add', n(laneY(0)), op('mul', n(laneY(1) - laneY(0)), LANE))}))
      ${vec2('pos', '(local.get $x)', '(local.get $y)')}
      ${vec2('tail', '(f64.sub (local.get $x) (f64.const 18))', '(local.get $y)')}
      ${f64('heading', `(f64.sub (f64.mul (f64.abs (f64.convert_i32_s ${op('sub', op('rem_u', op('mul', K, op('add', n(1), op('rem_u', I, n(3)))), n(40)), n(20))})) (f64.const 0.2)) (f64.const 2))`)}
      ${f64('speed', half(P))}
      ${f64('gap', half(op('rem_u', op('mul', P, n(7)), n(PERIOD))))}
      ${i32('class', op('rem_u', I, n(2)))}
      ${i32('state', op('add', n(2), cycle(25, 3, I)))}
      ${i32('lane', op('rem_u', LANE, n(TEN.length)))}
      ${i32('light', op('add', n(5), cycle(300, 2, LANE)))}
      ${i32('turn', cycle(50, TEN.length, I))}
      ${i32('flip', cycle(10, 2, I))}
      ${i32('alive', `(i32.eqz ${op('and', `(i32.eqz ${op('rem_u', I, n(11))})`, op('lt_u', op('rem_u', K, n(550)), n(60)))})`)}
      (local.set $i ${op('add', I, n(1))})
      (br_if $each ${op('lt_u', I, n(VEHICLES))}))))`);

const from = (name: string, as: string, part?: string): JsonObject => array(`traffic.${name}`, as, part);
function trafficSets(atlas: string): JsonObject[] {
  const set = (id: string, order: string, cell: [number, number], at: string, columns: JsonObject): JsonObject => atlasSet(id, order, { asset: atlas, cell: [4, 4] }, { cell }, {
    place: 'free', alive: from('alive', 'bool'), columns: { x: from(at, 'f32', 'x'), y: from(at, 'f32', 'y'), ...columns },
  });
  return [
    set('gaps', 'a1', [24, 24], 'tail', { scale: from('gap', 'f32'), tile: from('turn', 'u16') }),
    set('lanes', 'a2', [40, 20], 'pos', { tile: from('lane', 'u16') }),
    set('bodies', 'a3', [32, 14], 'pos', { angle: from('heading', 'f32'), tile: from('class', 'u16'), flip: from('flip', 'u8') }),
    set('brakes', 'a4', [6, 12], 'tail', { angle: from('heading', 'f32'), tile: from('state', 'u16') }),
    set('lights', 'a5', [10, 10], 'pos', { scale: from('speed', 'f32'), tile: from('light', 'u16') }),
  ];
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #6297 acceptance tests.' };
export function trafficDocument(evidence: string, seconds: number): JsonObject {
  const program = trafficProgram();
  putEvidence(evidence, program.bytes);
  const atlas = putEvidence(evidence, solidAtlas([4, 4], TEN.length, 1, (cell) => TEN[cell]!));
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
    { id: 'traffic', kind: 'logic@1', name: 'Traffic', order: 'a9', params: { program: program.sha, step_rate: STEP_RATE, writes: Object.fromEntries(WRITES.map(([name, type, count]) => [name, { type, count }])) } },
    ...trafficSets(atlas),
  ];
  return {
    format: 1, id: 'traffic', profile: 'film', title: `Road traffic, ${seconds} s`, description: `${VEHICLES} vehicles on ${LANES} lanes for ${seconds} s.`, size: SIZE, seed: 6297, camera: 'cam',
    transport: { span: `${seconds}s`, frame_rate: [30, 1] },
    items: Object.fromEntries(items.map((item) => [String(item['id']), item])),
    assets: { traffic_program: { sha256: program.sha, license: LICENSE }, traffic_atlas: { sha256: atlas, license: LICENSE } },
  };
}

export function vehiclesMisdrawn(image: Image, step: number): string[] {
  return Array.from({ length: VEHICLES }, (_, i) => ({ i, ...vehicleAt(i, step) })).filter((v) => v.alive).flatMap(({ i, x, y, light }) => {
    const shown = pixel(image, Math.floor(x), y);
    return near(shown, TEN[light]!) ? [] : [`step ${step}: vehicle ${i} at (${x.toFixed(1)}, ${y}) shows ${JSON.stringify(shown)}, not its light ${JSON.stringify(TEN[light])}`];
  });
}
