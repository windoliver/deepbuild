import { assemble, regionAt, type JsonObject, type Program, type Region } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #541 redraft acceptance tests.' };
const PAGE: [number, number] = [480, 240];
const SLOTS = 4;

export const MOVES: JsonObject = { jump: { keys: ['KeyW'], pad: ['south'] }, fire: { keys: ['KeyF'] } };
export const NAMES_BY_CODE_POINT = Object.keys(MOVES).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
export const JUMP = NAMES_BY_CODE_POINT.indexOf('jump');
export const BINDINGS = NAMES_BY_CODE_POINT.length * SLOTS;
export const jumpSlot = (): number => JUMP * SLOTS;

const BIND: JsonObject = { kind: 'slider', class: 'document', role: 'slider', range: [0, 1_000_000], default: 0, increment: 1, label: 'Jump key' };
const controls = (): JsonObject => ({
  moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: MOVES, contexts: { play: ['jump', 'fire'] }, bindings: 'rules.bindings' },
  bind_jump: BIND,
});

const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
export const HINT = 'hint';
const hint = (text: string | { prompt: string }): JsonObject => ({ id: HINT, kind: 'text@1', name: 'Jump prompt', order: 'a2', at: { pos: [40, 40, 0] }, params: { text, size: 13 } });
const rules = (program: Program): JsonObject => ({
  id: 'rules', kind: 'logic@1', name: 'Rules', order: 'a9',
  params: { program: program.sha, step_rate: 60, reads: ['moves', 'bind_jump'], writes: { bindings: { type: 'i32', count: BINDINGS } } },
});

export function promptPiece(id: string, program: Program, text: string | { prompt: string }): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#541 ${id}`, description: `The #541 redraft's document ${id}.`, size: PAGE, seed: 541, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: Object.fromEntries([camera, hint(text), rules(program)].map((i) => [String(i['id']), i])),
    assets: { [`${program.name}_program`]: { sha256: program.sha, license: LICENSE } },
    controls: controls(),
  };
}

const WRITES_AT = 16384;
const head = `
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))`;

export function stubProgram(): Program {
  return assemble('stub', `
(module${head}
  (func (export "step") (param $k i64)))`);
}

const NUMBER_AT = 16;
export function binderProgram(map: Region[]): Program {
  const slider = regionAt(map, 'reads', 'bind_jump');
  const jumpBinding = WRITES_AT + regionAt(map, 'writes', 'bindings') + 4 * jumpSlot();
  return assemble(`binder_${slider}_${jumpBinding}`, `
(module${head}
  (func (export "step") (param $k i64)
    (if (i32.load (i32.const ${slider})) (then
      (i32.store (i32.const ${jumpBinding}) (i32.trunc_f64_s (f64.load (i32.const ${slider + NUMBER_AT}))))))))`);
}
