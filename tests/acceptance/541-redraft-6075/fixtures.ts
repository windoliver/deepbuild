import { binderProfile, binderWrites, writesOf, type Writes } from './programs.ts';
import { indexByName, type JsonObject, type Program } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #541 redraft acceptance tests.' };
const PAGE: [number, number] = [480, 240];

const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
const floor: JsonObject = { id: 'floor', kind: 'rect@1', name: 'Floor', role: 'part', order: 'a1', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } };

export function piece(id: string, controls: JsonObject, items: JsonObject[] = [], programs: Program[] = []): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#541 redraft ${id}`, description: `The #541 redraft acceptance tests' document ${id}.`, size: PAGE, seed: 541, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', ...(programs.length ? { logic: '^1' } : {}) } },
    items: Object.fromEntries([camera, floor, ...items].map((i) => [String(i['id']), i])),
    ...(programs.length ? { assets: Object.fromEntries(programs.map((p) => [`${p.name}_program`, { sha256: p.sha, license: LICENSE }])) } : {}),
    controls,
  };
}
export function logicItem(id: string, program: Program, writes: Writes, reads: string[], more: JsonObject = {}): JsonObject {
  return { id, kind: 'logic@1', name: `Logic ${id}`, order: 'a9', params: { program: program.sha, step_rate: 60, reads, writes: writesOf(writes), ...more } };
}
const actions = (fields: JsonObject): JsonObject => ({ kind: 'actions', class: 'document', label: 'Moves', role: 'application', ...fields });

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

export const BOUND_ACTIONS = ['jump', 'fire'] as const;
export const JUMP = indexByName(BOUND_ACTIONS, 'jump');
export const FIRE = indexByName(BOUND_ACTIONS, 'fire');
export const SETTINGS = [{ control: 'bind_jump', action: JUMP }, { control: 'bind_fire', action: FIRE }];
const BIND: JsonObject = { kind: 'slider', class: 'document', role: 'slider', range: [0, 1_000_000], default: 0, increment: 1 };
export function boundControls(jump: JsonObject): JsonObject {
  return {
    moves: actions({ actions: { jump, fire: { keys: ['KeyF'] } }, contexts: { play: ['jump', 'fire'] }, bindings: 'rules.bindings' }),
    bind_jump: { ...BIND, label: 'Jump key' },
    bind_fire: { ...BIND, label: 'Fire key' },
  };
}
export const binderItem = (program: Program): JsonObject => logicItem('rules', program, binderWrites(BOUND_ACTIONS.length), ['moves', 'bind_jump', 'bind_fire'], { profile: binderProfile(BOUND_ACTIONS.length), checkpoint: { every: 60 } });
export const promptItem = (text: string | { prompt: string }): JsonObject => ({ id: 'hint', kind: 'text@1', name: 'Jump prompt', order: 'a2', at: { pos: [40, 40, 0] }, params: { text, size: 13 } });

export const KEY_CODE: Record<string, number> = { KeyF: 9, KeyJ: 13, KeyK: 14, KeyL: 15, KeyW: 26 };
export function profileRecord(slots: Record<number, number>): JsonObject {
  const bindings = new Array<number>(BOUND_ACTIONS.length * 4).fill(0);
  for (const [at, code] of Object.entries(slots)) bindings[Number(at)] = code;
  return { shape: { bindings: { type: 'i32', count: bindings.length } }, arrays: { bindings }, step: 0 };
}
export const slotOf = (action: number, j = 0): number => action * 4 + j;

export const ROW_BUTTONS = ['south', 'east', 'west', 'north', 'l1', 'r1'] as const;
export const ROW_ACTIONS = ROW_BUTTONS.map((b) => `press_${b}`);
export const rowsControls = (): JsonObject => ({
  moves: actions({
    actions: Object.fromEntries(ROW_BUTTONS.map((b) => [`press_${b}`, { pad: [b] }])),
    contexts: { pads: ROW_ACTIONS },
    sticks: { left: { dead_zone: 0.2 }, right: { dead_zone: 0.2 } },
    triggers: { l2: { dead_zone: 0.05 }, r2: { dead_zone: 0.05 } },
  }),
});
