import { assemble, regionAt, type JsonObject, type Program, type Region } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #541 prompt redraft.' };
const PAGE: [number, number] = [480, 240];

export const PROMPTED = 'jump';
export const WRITTEN_ORDER = ['jump', 'fire'] as const;
export const SLOTS = 4;
export const REBOUND_AT = 500;
export const indexByName = (names: readonly string[], name: string): number => [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).indexOf(name);

const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };

export function promptPiece(program: Program, text: string | { prompt: string }): JsonObject {
  const hint: JsonObject = { id: 'hint', kind: 'text@1', name: 'Jump prompt', order: 'a2', at: { pos: [40, 40, 0] }, params: { text, size: 13 } };
  const rules: JsonObject = {
    id: 'rules', kind: 'logic@1', name: 'Rules', order: 'a9',
    params: { program: program.sha, step_rate: 60, reads: ['moves'], writes: { bindings: { type: 'i32', count: WRITTEN_ORDER.length * SLOTS } } },
  };
  return {
    format: 1, id: 'prompts', profile: 'figure', title: '#541 prompts', description: 'A prompt for jump that follows its binding.', size: PAGE, seed: 541, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: Object.fromEntries([camera, hint, rules].map((i) => [String(i['id']), i])),
    assets: { [`${program.name}_program`]: { sha256: program.sha, license: LICENSE } },
    controls: {
      moves: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: { jump: { keys: ['KeyW'], pad: ['south'] }, fire: { keys: ['KeyF'] } },
        contexts: { play: ['jump', 'fire'] },
        bindings: 'rules.bindings',
      },
    },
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

export function rebinderProgram(map: Region[], code: number): Program {
  const slot = WRITES_AT + regionAt(map, 'writes', 'bindings') + 4 * SLOTS * indexByName(WRITTEN_ORDER, PROMPTED);
  return assemble(`rebinder_${slot}_${code}`, `
(module${head}
  (func (export "step") (param $k i64)
    (if (i64.ge_s (local.get $k) (i64.const ${REBOUND_AT})) (then
      (i32.store (i32.const ${slot}) (i32.const ${code}))))))`);
}
