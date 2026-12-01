import { BINDER_PROFILE, BINDER_READS, BINDER_WRITES, writesOf, type Writes } from './programs.ts';
import type { JsonObject, Program } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #541 acceptance tests.' };
export const SEED = 541;
const PAGE: [number, number] = [480, 240];
export const BUTTONS = ['south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'] as const;
export type Button = typeof BUTTONS[number];

const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
const floor: JsonObject = { id: 'floor', kind: 'rect@1', name: 'Floor', role: 'part', order: 'a1', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } };

export function piece(id: string, controls: JsonObject, items: JsonObject[] = [], programs: Program[] = []): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#541 ${id}`, description: `The #541 acceptance tests' document ${id}.`, size: PAGE, seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', ...(programs.length ? { logic: '^1' } : {}) } },
    items: Object.fromEntries([camera, floor, ...items].map((i) => [String(i['id']), i])),
    ...(programs.length ? { assets: Object.fromEntries(programs.map((p) => [`${p.name}_program`, { sha256: p.sha, license: LICENSE }])) } : {}),
    controls,
  };
}
export function logicItem(id: string, program: Program, writes: Writes, reads: string[], more: JsonObject = {}): JsonObject {
  return { id, kind: 'logic@1', name: `Logic ${id}`, order: 'a9', params: { program: program.sha, step_rate: 60, reads, writes: writesOf(writes), ...more } };
}
export const actions = (fields: JsonObject): JsonObject => ({ kind: 'actions', class: 'document', label: 'Moves', role: 'application', ...fields });

export const CONTEXT_ACTIONS = ['north', 'inventory', 'up', 'close'] as const;
export function contextControls(walk: JsonObject = {}): JsonObject {
  return {
    moves: actions({
      actions: { north: { keys: ['KeyW'] }, inventory: { keys: ['KeyI'] }, up: { keys: ['KeyW'] }, close: { keys: ['Escape'] }, ...walk },
      contexts: { walk: ['north', 'inventory', ...Object.keys(walk)], menu: ['up', 'close'] },
      context: 'rules.mode',
    }),
  };
}

export const repeatControls = (): JsonObject => ({
  moves: actions({ actions: { north: { keys: ['KeyW'], key_repeat: { delay: 0.1, rate: 10 } } }, contexts: { walk: ['north'] } }),
});
export const sixtyHertz = (program = '0'.repeat(64)): JsonObject => ({ id: 'rules', kind: 'logic@1', name: 'Rules', order: 'a9', params: { program, step_rate: 60, reads: ['moves'], writes: {} } });

export const padControls = (): JsonObject => ({
  moves: actions({ actions: { jump: { pad: ['south'] } }, contexts: { play: ['jump'] }, sticks: { left: { dead_zone: 0.2 } } }),
});
export const walkControls = (): JsonObject => ({
  moves: actions({ actions: { walk: { keys: ['KeyW'] } }, contexts: { play: ['walk'] } }),
});
export const triggerControls = (): JsonObject => ({
  moves: actions({ actions: { jump: { keys: ['Space'] } }, contexts: { play: ['jump'] }, triggers: { r2: { dead_zone: 0.05 } } }),
});
export const shapedControls = (shape: JsonObject): JsonObject => ({
  moves: actions({ actions: { jump: { keys: ['Space'] } }, contexts: { play: ['jump'] }, sticks: { left: { dead_zone: 0.2, ...shape } } }),
});

const BIND: JsonObject = { kind: 'slider', class: 'document', role: 'slider', range: [0, 1_000_000], default: 0, increment: 1 };
export const BOUND_ACTIONS = ['jump', 'fire'] as const;
export function boundControls(jump: JsonObject = { keys: ['KeyW'] }): JsonObject {
  return {
    moves: actions({ actions: { jump, fire: { keys: ['KeyF'] } }, contexts: { play: ['jump', 'fire'] }, bindings: 'rules.bindings' }),
    bind_jump: { ...BIND, label: 'Jump key' },
    bind_fire: { ...BIND, label: 'Fire key' },
  };
}
export const binderItem = (program: Program): JsonObject => logicItem('rules', program, BINDER_WRITES, BINDER_READS, { profile: BINDER_PROFILE, checkpoint: { every: 60 } });
export const promptItem = (text: string | { prompt: string }): JsonObject => ({ id: 'hint', kind: 'text@1', name: 'Jump prompt', order: 'a2', at: { pos: [40, 40, 0] }, params: { text, size: 13 } });

export function sixteenControls(): JsonObject {
  return {
    moves: actions({
      actions: Object.fromEntries(BUTTONS.map((b) => [`press_${b}`, { pad: [b] }])),
      contexts: { pads: BUTTONS.map((b) => `press_${b}`) },
      sticks: { left: { dead_zone: 0.2 }, right: { dead_zone: 0.2 } },
      triggers: { l2: { dead_zone: 0.05 }, r2: { dead_zone: 0.05 } },
    }),
  };
}

export const ROW_BUTTONS = ['south', 'east', 'west', 'north', 'l1', 'r1'] as const;
export const rowsControls = (): JsonObject => ({
  moves: actions({
    actions: Object.fromEntries(ROW_BUTTONS.map((b) => [`press_${b}`, { pad: [b] }])),
    contexts: { pads: ROW_BUTTONS.map((b) => `press_${b}`) },
    sticks: { left: { dead_zone: 0.2 }, right: { dead_zone: 0.2 } },
    triggers: { l2: { dead_zone: 0.05 }, r2: { dead_zone: 0.05 } },
  }),
});
