import { expect } from 'vitest';
import { Replica, driveBin, type Obj } from '../184/helpers.ts';
import {
  SESSION, arr, assemble, binOf, num, obj, presented, putEvidence, runShow, scenario, show, showCall, type JsonObject, type Program,
} from '../535/helpers.ts';
import { camera, markBox, sceneDoc, type V3 } from '../1918/helpers.ts';

export const AC = { 1: '#6318.5358ac78', 2: '#6318.6c2aa02b' } as const;
export const DOC = (n: number): string => `01JB6318D${String(n).padStart(17, '0')}`;
export const DRIVER = 'paces';
export const STEPS = 90;
export const LAST_GATE = 20;

const MOVER = 'mover';
const PACER = 'pacer';
const STAGE = 'stage';
const PUSH = 'push';
const GAP = 0.2;
const LOGIC_HZ = 60;
export const WORLD_STEPS_A_LOGIC_STEP = 2;
const START: V3 = [0, 1, 0];
const ROWS = `${STAGE}.occurrences`;
const HELD_FROM_TO: [number, number][] = [[6, 42], [48, 70]];
export const holds = (k: number): boolean => HELD_FROM_TO.some(([from, to]) => k >= from && k < to);
export const BOT: Obj = { policy: { keys: { [PUSH]: HELD_FROM_TO.flatMap(([from, to]) => [[from / LOGIC_HZ, 1], [to / LOGIC_HZ, 0]]) } } };

const gateId = (g: number): string => `g${String(g).padStart(2, '0')}`;
const GATES = Array.from({ length: LAST_GATE + 1 }, (_, g) => g);
const FIRST_GATE_INDEX = ['ball', 'floor'].length;
const placed = (g: number): V3 => [START[0], START[1], START[2] + GAP * g];

export type Follower = 'runner' | 'none';
function stageWorld(follower: Follower): JsonObject {
  const gate = (g: number): JsonObject => ({ kind: 'static', shapes: [{ shape: 'gate', contact_material: 'm', sensor: true }], pose: { pos: placed(g) } });
  const runner: JsonObject = { kind: 'kinematic', shapes: [{ shape: 'runner', contact_material: 'm' }], pose: { pos: START }, follow: `items/${PACER}/at/pos` };
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: LOGIC_HZ * WORLD_STEPS_A_LOGIC_STEP, substeps: 4, gravity: [0, -9.81, 0],
    backend: { name: 'rapier3d', version: '=0.36.1' },
    capacity: { bodies: 32, shapes: 32, joints: 0, contacts: 64, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { slab: { kind: 'box', half: [2, 0.5, 2] }, ball: { kind: 'box', half: [0.25, 0.25, 0.25] }, gate: { kind: 'box', half: [0.5, 0.5, 0.06] }, runner: { kind: 'box', half: [0.03, 0.03, 0.03] } },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'slab', contact_material: 'm' }], pose: { pos: [8, -0.5, 0] } },
      ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [8, 1.25, 0] } },
      ...Object.fromEntries(GATES.map((g) => [gateId(g), gate(g)])),
      ...(follower === 'runner' ? { runner } : {}),
    },
    inputs: { toss: { kind: 'launch', targets: ['ball'], on: { logic: MOVER }, linear: [0, 2, 0] } },
  };
}

const WRITES: JsonObject = {
  place: { type: 'f64' }, late: { type: 'f64' }, landings: { type: 'i32' },
  entered: { type: 'i32', count: GATES.length }, left: { type: 'i32', count: GATES.length },
};
export type Written = 'place' | 'late' | 'nowhere';
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #6318 acceptance tests.' };
function stageDocument(program: Program, driven: Written, follower: Follower): JsonObject {
  return sceneDoc('A runner on a driven item', '2s', {
    cam: camera([10, 6, 2], [0, 1, 2]),
    [PACER]: markBox([0.1, 0.1, 0.1], START),
    [MOVER]: { kind: 'logic@1', params: { program: program.sha, step_rate: LOGIC_HZ, reads: [PUSH, ROWS], writes: WRITES, fires: { [STAGE]: ['toss'] } } },
  }, {
    seed: 6318,
    requires: { modules: { scene3d: '^1', logic: '^1', physics: '^1' } },
    controls: { [PUSH]: { kind: 'slider', class: 'document', label: 'Push', role: 'slider', range: [0, 1], default: 0, increment: 1 } },
    worlds: { [STAGE]: stageWorld(follower) },
    drivers: { [DRIVER]: { target: `items/${PACER}/at/pos/2`, expr: `a * ${GAP}`, vars: { a: `${MOVER}.${driven}` } } },
    assets: { mover_program: { sha256: program.sha, license: LICENSE } },
  });
}

const WRITES_AT = 8192;
const FIRES_AT = 12288;
const HEAD = `(memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "fires_at") i32 (i32.const ${FIRES_AT}))
  (func (export "init") (param i64))`;
const KIND = { contact_begin: 0, sensor_enter: 4, sensor_exit: 5 } as const;

type Slot = (region: 'reads' | 'writes', name: string) => number;
function layoutOf(evidence: string): Slot {
  const probe = assemble('probe6318', `(module ${HEAD} (func (export "step") (param i64)))`);
  putEvidence(evidence, probe.bytes);
  const [shown, read] = runShow(binOf(), scenario(evidence, [DOC(1)], [
    showCall(DOC(1), stageDocument(probe, 'place', 'none')),
    { call: 'deep_query', session: SESSION, doc: DOC(1), what: 'logic', items: [MOVER], steps: [] },
  ]), 'the mover\'s region map');
  presented(shown!, 'the stage with a program that writes nothing');
  const map = obj(obj(obj(read!['logic'], `deep_query's logic read: ${show(read)}`)[MOVER], MOVER)['region_map'], 'region_map');
  const entries = arr(map['entries'], 'region_map.entries').map((e) => obj(e, 'a region'));
  return (region, name) => num(entries.find((e) => e['region'] === region && e['name'] === name)?.['offset'], `the ${region} entry ${name}`);
}

function moverProgram(slot: Slot): Program {
  const [push, rows] = [slot('reads', PUSH), slot('reads', ROWS)];
  const [PLACE, DIR, HELD, LANDINGS, TURNS, LATE] = [16384, 16388, 16392, 16396, 16400, 16404];
  const written = (name: string): number => WRITES_AT + slot('writes', name);
  const load = (at: number): string => `(i32.load (i32.const ${at}))`;
  const store = (at: number, value: string): string => `(i32.store (i32.const ${at}) ${value})`;
  const storeNumber = (at: number, value: string): string => `(f64.store (i32.const ${at}) (f64.convert_i32_s ${value}))`;
  const row = (field: number): string => `(i32.load offset=${rows + 8 + field} (i32.shl (local.get $j) (i32.const 6)))`;
  const stamp = (name: string): string =>
    `(i32.store offset=${written(name)} (i32.shl (i32.sub ${row(8)} (i32.const ${FIRST_GATE_INDEX})) (i32.const 2)) ${row(0)})`;
  return assemble('mover6318', `
(module
  ${HEAD}
  (func (export "step") (param $k i64) (local $j i32)
    ${store(FIRES_AT, '(i32.const 0)')}
    ${store(LATE, load(PLACE))}
    (if (i64.eqz (local.get $k)) (then ${store(DIR, '(i32.const 1)')}))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $j) ${load(push)}))
      ${store(HELD, `(i32.trunc_f64_s (f64.load offset=${push + 16} (i32.shl (local.get $j) (i32.const 4))))`)}
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (local.set $j (i32.const 0))
    (block $seen (loop $each
      (br_if $seen (i32.ge_u (local.get $j) ${load(rows)}))
      (if (i32.eq ${row(4)} (i32.const ${KIND.contact_begin})) (then ${store(LANDINGS, `(i32.add ${load(LANDINGS)} (i32.const 1))`)}))
      (if (i32.eq ${row(4)} (i32.const ${KIND.sensor_exit})) (then ${stamp('left')}))
      (if (i32.eq ${row(4)} (i32.const ${KIND.sensor_enter}))
        (then
          ${stamp('entered')}
          (if (i32.and (i32.eq ${row(8)} (i32.const ${FIRST_GATE_INDEX + LAST_GATE})) (i32.eq ${load(DIR)} (i32.const 1))) (then ${store(TURNS, '(i32.const 1)')}))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (if (i32.and ${load(HELD)} (i32.ne ${load(LANDINGS)} (i32.const 0)))
      (then ${store(PLACE, `(i32.add ${load(PLACE)} ${load(DIR)})`)}))
    (if ${load(TURNS)}
      (then
        ${store(TURNS, '(i32.const 0)')}
        ${store(DIR, '(i32.const -1)')}
        ${store(FIRES_AT, '(i32.const 1)')}
        (f64.store (i32.const ${FIRES_AT + 4}) (f64.const 0))))
    ${storeNumber(written('place'), load(PLACE))}
    ${storeNumber(written('late'), load(LATE))}
    ${store(written('landings'), load(LANDINGS))}))`);
}

export interface Stage { document(driven: Written, follower: Follower): JsonObject; program: Program }
let stage: Stage | undefined;
export function stageOf(evidence: string): Stage {
  if (!stage) {
    const program = moverProgram(layoutOf(evidence));
    stage = { program, document: (driven, follower) => stageDocument(program, driven, follower) };
  }
  putEvidence(evidence, stage.program.bytes);
  return stage;
}

const READ = ['place', 'landings', 'entered', 'left'] as const;
export type Arrays = Record<(typeof READ)[number], number[]>;
export interface Played { steps: Arrays[]; entries: JsonObject[] }

export async function playtest(document: JsonObject, program: Program): Promise<Obj> {
  const replica = await Replica.start(driveBin('debug'));
  return replica.call({
    call: 'play', document, assets: { [program.sha]: program.bytes.toString('base64') }, seed: 6318, span: { steps: STEPS }, bot: BOT, values: READ.map((name) => `${MOVER}.${name}`),
  });
}
export function playedOf(reply: Obj): Played {
  expect(reply['ok'], `the playtest runs: ${show(reply)}`).toBe(true);
  expect(reply['trap'], 'no logic step traps').toBeNull();
  expect(reply['steps'], 'it steps the whole span').toBe(STEPS);
  const values = reply['values'] as Record<string, number[][]>;
  const steps = Array.from({ length: STEPS }, (_, k) => Object.fromEntries(READ.map((name) => [name, values[`${MOVER}.${name}`]![k]!])) as unknown as Arrays);
  return { steps, entries: reply['entries'] as JsonObject[] };
}

export function bakedOnCanvas(evidence: string, doc: string, document: JsonObject, track: JsonObject[]): Arrays[] {
  const [shown, ran] = runShow(binOf(), scenario(evidence, [doc], [showCall(doc, document), { call: 'logic', doc, steps: STEPS, track }]), 'the stage on the canvas');
  presented(shown!, 'the stage on the canvas');
  const steps = arr(ran!['steps'], `the canvas's logic steps: ${show(ran)}`);
  expect(steps.length, 'the canvas bakes the whole span').toBe(STEPS);
  return steps.map((s, k) => {
    const arrays = obj(obj(s, `step ${k}`)['arrays'], `step ${k}'s arrays`);
    return Object.fromEntries(READ.map((name) => [name, arr(arrays[`${MOVER}.${name}`], `${name} at step ${k}`)])) as unknown as Arrays;
  });
}

export function differences(played: Arrays[], baked: Arrays[], names: readonly (keyof Arrays)[]): string[] {
  return played.flatMap((step, k) => names.filter((name) => show(step[name]) !== show(baked[k]![name]))
    .map((name) => `step ${k}: ${name} is ${show(step[name])} in the playtest and ${show(baked[k]![name])} on the canvas`));
}
