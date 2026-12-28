import { deflateSync } from 'node:zlib';
import { assemble, pngOf, putEvidence, type JsonObject, type Program } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #543 acceptance tests.' };
export const SEED = 543;
const assets = (list: Record<string, string>): JsonObject => Object.fromEntries(Object.entries(list).map(([name, sha]) => [name, { sha256: sha, license: LICENSE }]));
function ordered(items: Record<string, JsonObject>): JsonObject {
  return Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
}
type Writes = [string, 'i32' | 'vec2', number][];
const logicItem = (program: Program, writes: Writes, reads: string[] = []): JsonObject =>
  ({ kind: 'logic@1', params: { program: program.sha, step_rate: 60, ...(reads.length ? { reads } : {}), writes: Object.fromEntries(writes.map(([n, type, count]) => [n, { type, count }])) } });

const WRITES_AT = 16384;
const head = `
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))`;

export const BASE_MOVES_AT = 120;
export const BASE_BEFORE: [number, number] = [150, 30];
export const BASE_AFTER: [number, number] = [64, 100];
export function baseProgram(): Program {
  const put = ([x, y]: [number, number]): string => `(f64.store (i32.const ${WRITES_AT}) (f64.const ${x})) (f64.store (i32.const ${WRITES_AT + 8}) (f64.const ${y}))`;
  return assemble('base', `
(module${head}
  (func (export "step") (param $k i64)
    (if (i64.lt_s (local.get $k) (i64.const ${BASE_MOVES_AT})) (then ${put(BASE_BEFORE)}) (else ${put(BASE_AFTER)}))))`);
}

const ENTRY_AT = 16;
export function echoProgram(): Program {
  const count = WRITES_AT;
  const first = WRITES_AT + 8;
  const word = (k: number): string => `(i32.store (i32.const ${first + 4 * k}) (i32.load (i32.const ${ENTRY_AT + 4 * k})))`;
  return assemble('echo', `
(module${head}
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${count}) (i32.load (i32.const 0)))
    ${[0, 1, 2, 3].map(word).join('\n    ')}))`);
}
const ECHO_WRITES: Writes = [['count', 'i32', 1], ['first', 'i32', 4]];

export const MAP_PAGE: [number, number] = [240, 120];
export const MAP_START: [number, number] = [110, 80];
export const MAP_VIEW_WIDTH = 60;
export const MAP_PX_PER_U = 480 / MAP_VIEW_WIDTH;
export const MINI_AT: [number, number] = [100.5, 60.5];
export const MINI_CELLS = 32;
export const GOTO_MAP = { origin: [0, 0] as [number, number], cell: 2 };
export const miniCellOnPage = ([cx, cy]: [number, number]): [number, number] => [MINI_AT[0] + cx, MINI_AT[1] + cy];
export const mapToPanel = ([x, y]: [number, number]): [number, number] => [240 + (x - MAP_START[0]) * MAP_PX_PER_U, 120 + (y - MAP_START[1]) * MAP_PX_PER_U];
export const gotoPoint = ([cx, cy]: [number, number]): [number, number] => [GOTO_MAP.origin[0] + (cx + 0.5) * GOTO_MAP.cell, GOTO_MAP.origin[1] + (cy + 0.5) * GOTO_MAP.cell];
const TILE: [number, number, number, number] = [104, 152, 96, 255];
export const putAtlas = (evidence: string): string => putEvidence(evidence, pngOf(16, 8, () => TILE, (raw) => deflateSync(raw)));

export function mapDoc(evidence: string, o: { base?: boolean } = {}): JsonObject {
  const atlas = putAtlas(evidence);
  const base = o.base ? baseProgram() : null;
  if (base) putEvidence(evidence, base.bytes);
  return {
    format: 1, profile: 'figure', title: '#543 map', description: 'The #543 acceptance tests\' 2D map with a minimap.', size: MAP_PAGE, seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', ...(base ? { logic: '^1' } : {}) } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [MAP_START[0], MAP_START[1], 0], view_width: MAP_VIEW_WIDTH, user: { pan: { bounds: 'content', margin: 0, edge: { margin: 8, rate: 0.5 } } } } },
      ground: { kind: 'rect@1', role: 'part', params: { box: [0, 0, MAP_PAGE[0], MAP_PAGE[1]], paint: { fill: { role: 'muted' } } } },
      mini: { kind: 'marks@1', at: { pos: [MINI_AT[0], MINI_AT[1], 0] }, params: { mark: 'image', n: MINI_CELLS * MINI_CELLS, atlas: { asset: atlas, cell: [8, 8], padding: 1 }, grid: { shape: 'square', cell: [1, 1], size: [MINI_CELLS, MINI_CELLS] }, columns: { tile: { const: 0 } } } },
      ...(base ? { base: logicItem(base, [['pos', 'vec2', 1]]) } : {}),
    }),
    assets: assets({ tile_atlas: atlas, ...(base ? { base_program: base.sha } : {}) }),
    controls: {
      minimap: { kind: 'point', class: 'viewer', label: 'Minimap', role: 'grid', on: 'mini' },
      jump: { kind: 'press', class: 'viewer', label: 'Jump to the minimap cell', role: 'button', verb: 'camera.goto', goto: { to: 'minimap', map: { origin: GOTO_MAP.origin, cell: GOTO_MAP.cell } } },
      ...(base ? { home: { kind: 'press', class: 'viewer', label: 'Jump to the base', role: 'button', verb: 'camera.goto', goto: { to: 'base.pos' }, keys: { h: 1 } } } : {}),
      mark: { kind: 'toggle', class: 'document', label: 'Mark', role: 'switch', default: false },
    },
  };
}

export const EYE: [number, number, number] = [0, 2, 6];
export const AIM_AT: [number, number, number] = [0, 1, 0];
export const LOOK_ACTIONS = ['north', 'close'] as const;
export type BudgetClass = 'core_view' | 'data_view' | 'figure' | 'work_product';
export function lookControl(more: JsonObject = {}): JsonObject {
  return {
    kind: 'actions', class: 'document', label: 'Moves', role: 'application',
    actions: { north: { keys: ['KeyW'] }, close: { keys: ['Escape'] } }, contexts: { play: ['north', 'close'] }, look: { buttons: ['primary'] }, ...more,
  };
}
export function lookDoc(evidence: string, o: { budgetClass?: BudgetClass; aim?: boolean } = {}): JsonObject {
  const echo = echoProgram();
  putEvidence(evidence, echo.bytes);
  return {
    format: 1, profile: 'scene', title: '#543 look', description: 'The #543 acceptance tests\' first-person piece.', size: [480, 240], seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1', logic: '^1' } }, budget: { class: o.budgetClass ?? 'work_product' },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: EYE, target: AIM_AT, fov: 50, near: 0.1, far: 500 } },
      floor: { kind: 'plate@1', params: { grid: [1, 1], size: [200, 200] } },
      rules: logicItem(echo, ECHO_WRITES, ['moves']),
    }),
    assets: assets({ rules_program: echo.sha }),
    controls: {
      moves: lookControl(),
      ...(o.aim ? { aim: { kind: 'point', class: 'document', label: 'Aim', role: 'application', on: { plane: { y: 0 } } } } : {}),
    },
  };
}

export function contextDoc(context: 'rules.mode' | 'none'): JsonObject {
  return {
    format: 1, profile: 'figure', title: '#543 contexts', description: 'The #543 acceptance tests\' actions control with a context.', size: [480, 240], seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
      floor: { kind: 'rect@1', role: 'part', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } },
    }),
    controls: {
      moves: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: { north: { keys: ['KeyW'] }, inventory: { keys: ['KeyI'] }, up: { keys: ['KeyW'] }, close: { keys: ['Escape'] } },
        contexts: { walk: ['north', 'inventory'], menu: ['up', 'close'] }, ...(context === 'none' ? {} : { context }),
      },
    },
  };
}

export function plainDoc(): JsonObject {
  return {
    format: 1, profile: 'figure', title: '#543 plain', description: 'A document with none of the controls this task adds.', size: [480, 240], seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
      floor: { kind: 'rect@1', role: 'part', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } },
    }),
    controls: {
      level: { kind: 'slider', class: 'document', label: 'Level', role: 'slider', range: [0, 1], default: 0.5, increment: 0.1 },
      lamp: { kind: 'toggle', class: 'document', label: 'Lamp', role: 'switch', default: false },
    },
  };
}
export function lookOnlyDoc(): JsonObject {
  const doc = plainDoc();
  return { ...doc, title: '#543 look alone', budget: { class: 'work_product' }, controls: { moves: lookControl() }, items: { ...(doc['items'] as JsonObject), rules: { id: 'rules', name: 'rules', order: 'a0009', kind: 'logic@1', params: { program: '0'.repeat(64), step_rate: 60, reads: ['moves'], writes: {} } } } };
}

export const PLATE_SAMPLES = 4097;
export const PLATE_EYE: [number, number, number] = [0, 40, 30];
export function plateDoc(): JsonObject {
  return {
    format: 1, profile: 'scene', title: '#543 plate', description: 'A 4,097 by 4,097 terrain plate under a point control.', size: [480, 240], seed: SEED, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: PLATE_EYE, target: [0, 0, 0], fov: 60, near: 0.1, far: 5000 } },
      ground: { kind: 'plate@1', params: { terrain: { height: '0.01 * position.x * position.z', size: [PLATE_SAMPLES - 1, PLATE_SAMPLES - 1], spacing: 1, tile: 64, lod_levels: 1 } } },
    }),
    controls: { aim: { kind: 'point', class: 'document', label: 'Order a move', role: 'application', on: 'ground' } },
  };
}

export const ROWS_SIDE = 100;
export function rowsDoc(evidence: string): JsonObject {
  const atlas = putAtlas(evidence);
  return {
    format: 1, profile: 'figure', title: '#543 rows', description: 'A set of 10,000 rows under a pick control.', size: [400, 400], seed: SEED, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [200, 200, 0], view_width: 400 } },
      board: { kind: 'marks@1', at: { pos: [2, 2, 0] }, params: { mark: 'image', n: ROWS_SIDE * ROWS_SIDE, atlas: { asset: atlas, cell: [8, 8], padding: 1 }, grid: { shape: 'square', cell: [4, 4], size: [ROWS_SIDE, ROWS_SIDE] }, columns: { tile: { const: 0 } } } },
    }),
    assets: assets({ tile_atlas: atlas }),
    controls: { place: { kind: 'press', class: 'document', verb: 'pick', label: 'Pick a cell', role: 'grid', rows: ['board'], focus: {} } },
  };
}
export const rowCentre = ([cx, cy]: [number, number]): [number, number] => [2 + 4 * cx, 2 + 4 * cy];

export const TEXT_BYTES = 16_384;
export function textDoc(evidence: string): JsonObject {
  const echo = echoProgram();
  putEvidence(evidence, echo.bytes);
  return {
    format: 1, profile: 'figure', title: '#543 text', description: 'A text control whose 16 KiB entry a logic item reads.', size: [480, 240], seed: SEED, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
      floor: { kind: 'rect@1', role: 'part', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } },
      rules: logicItem(echo, ECHO_WRITES, ['program']),
    }),
    assets: assets({ rules_program: echo.sha }),
    controls: { program: { kind: 'text', class: 'document', label: 'Program', role: 'textbox', text: { max_bytes: TEXT_BYTES, lines: 'many' } } },
  };
}

export const NEW_KINDS = ['point', 'actions', 'text', 'scroll'] as const;
export const CONTROL_KINDS = ['slider', 'toggle', 'choice', 'stages', 'transport', 'drag_along', 'turn', 'press', 'hover', ...NEW_KINDS];
