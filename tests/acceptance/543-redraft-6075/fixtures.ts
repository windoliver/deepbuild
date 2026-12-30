import { assemble, putEvidence, type JsonObject, type Program } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #543 redraft acceptance tests.' };
const SEED = 543;
const assets = (list: Record<string, string>): JsonObject => Object.fromEntries(Object.entries(list).map(([name, sha]) => [name, { sha256: sha, license: LICENSE }]));
function ordered(items: Record<string, JsonObject>): JsonObject {
  return Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
}

export const indexByName = (actions: JsonObject, name: string): number => Object.keys(actions).sort().indexOf(name);

const WRITES_AT = 16384;
const ENTRY_AT = 16;
function echoProgram(): Program {
  const count = WRITES_AT;
  const first = WRITES_AT + 8;
  const word = (k: number): string => `(i32.store (i32.const ${first + 4 * k}) (i32.load (i32.const ${ENTRY_AT + 4 * k})))`;
  return assemble('echo', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${count}) (i32.load (i32.const 0)))
    ${[0, 1, 2, 3].map(word).join('\n    ')}))`);
}

export const LOOK_ACTIONS: JsonObject = { north: { keys: ['KeyW'] }, close: { keys: ['Escape'] } };
export function lookDoc(evidence: string): JsonObject {
  const echo = echoProgram();
  putEvidence(evidence, echo.bytes);
  return {
    format: 1, profile: 'scene', title: '#543 look', description: 'The #543 redraft\'s first-person piece.', size: [480, 240], seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1', logic: '^1' } }, budget: { class: 'work_product' },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 1, 0], fov: 50, near: 0.1, far: 500 } },
      floor: { kind: 'plate@1', params: { grid: [1, 1], size: [200, 200] } },
      rules: { kind: 'logic@1', params: { program: echo.sha, step_rate: 60, reads: ['moves'], writes: { count: { type: 'i32', count: 1 }, first: { type: 'i32', count: 4 } } } },
    }),
    assets: assets({ rules_program: echo.sha }),
    controls: {
      moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: LOOK_ACTIONS, contexts: { play: ['north', 'close'] }, look: { buttons: ['primary'] } },
    },
  };
}

export function otherDoc(): JsonObject {
  return {
    format: 1, profile: 'figure', title: '#543 other', description: 'A document in a second panel that takes the keyboard focus.', size: [320, 240], seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [160, 120, 0], view_width: 320 } },
      floor: { kind: 'rect@1', role: 'part', params: { box: [20, 160, 280, 40], paint: { fill: { role: 'muted' } } } },
    }),
    controls: { lamp: { kind: 'toggle', class: 'document', label: 'Lamp', role: 'switch', default: false } },
  };
}

export const CONTEXT_ACTIONS: JsonObject = { north: { keys: ['KeyW'] }, inventory: { keys: ['KeyI'] }, up: { keys: ['KeyW'] }, close: { keys: ['Escape'] } };
export function contextDoc(context: 'rules.mode' | 'none'): JsonObject {
  return {
    format: 1, profile: 'figure', title: '#543 contexts', description: 'The #543 redraft\'s actions control with a context.', size: [480, 240], seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
      floor: { kind: 'rect@1', role: 'part', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } },
    }),
    controls: {
      moves: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: CONTEXT_ACTIONS, contexts: { walk: ['north', 'inventory'], menu: ['up', 'close'] }, ...(context === 'none' ? {} : { context }),
      },
    },
  };
}

export const CONTROL_KINDS = ['slider', 'toggle', 'choice', 'stages', 'transport', 'drag_along', 'turn', 'press', 'hover', 'point', 'actions', 'text', 'scroll'];
