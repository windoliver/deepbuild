import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LAST_FIRST, LIST_WRITES, MENU_WRITES, ROWS, VISIBLE, listBrain, menuBrain, type ListBrain, PLAIN_LIST } from './programs.ts';
import { PACK_AT, STEP, sha256, type JsonObject, type Program } from './helpers.ts';

export const MENU = 'menu1';
export const LIST = 'list1';
export const MENU_BRAIN = `${MENU}.brain`;
export const LIST_BRAIN = `${LIST}.brain`;
export const MENU_MOVES = `${MENU}.moves`;
export const LIST_SCROLL = `${LIST}.scroll`;
export const MENU_PROGRAM = 'ui.menu_brain@1';

const movesControl = (): JsonObject => ({
  kind: 'actions', class: 'document', label: 'Menu', role: 'application',
  actions: { up: { keys: ['ArrowUp'] }, down: { keys: ['ArrowDown'] }, choose: { keys: ['Enter'] } },
  contexts: { menu: ['up', 'down', 'choose'] },
});
const scrollControl = (range: JsonValueRange, area?: string): JsonObject => ({
  kind: 'scroll', class: 'document', label: 'Rows', role: 'scrollbar', default: 0, value_text: 'Row {value}',
  scroll: { axis: 'y', step: 24, range, page: VISIBLE, ...(area ? { area } : {}) },
});
type JsonValueRange = [number | string, number | string];

export const menuRecipe = (): JsonObject => ({
  id: 'ui.menu', version: '1.0', title: 'Menu', license: 'MIT', author: 'the #413 acceptance suite',
  description: 'Five text options, an actions control and a program that keeps the highlighted option and the chosen one.',
  inputs: {},
  steps: {
    labels: { op: 'mark', kind: 'text@1', repeat: { count: 5, as: 'i' }, params: { text: 'Menu option', size: 13 }, at: { pos: [24, '24 + i * 24', 0] } },
    moves: { op: 'control', params: movesControl() },
    brain: { op: 'logic', program: MENU_PROGRAM, reads: { moves: 'moves' }, step_rate: 60, clock: 'fixed' },
  },
  outputs: { parts: ['labels'] },
});
export const listRecipe = (): JsonObject => ({
  id: 'ui.list', version: '1.0', title: 'List', license: 'MIT', author: 'the #413 acceptance suite',
  description: 'A mark set of rows over an area, a scroll control and a program that keeps the first visible row.',
  inputs: { rows: { type: 'integer', default: ROWS, min: VISIBLE, max: ROWS, about: 'how many rows the list holds' } },
  steps: {
    area: { op: 'mark', kind: 'rect@1', params: { box: [0, 0, 240, VISIBLE * 24], paint: { fill: { role: 'muted' } } } },
    rows: {
      op: 'mark', kind: 'marks@1',
      params: {
        mark: 'rect', n: 'rows', alive: { array: 'brain.alive', as: 'bool' },
        columns: { x: { const: 0 }, x2: { const: 240 }, y: { array: 'brain.top', as: 'f64' }, y2: { array: 'brain.bottom', as: 'f64' } },
        paint: { fill: { role: 'accent' } },
      },
    },
    scroll: { op: 'control', params: scrollControl([0, 'rows - 1'], 'area') },
    brain: { op: 'logic', program: 'ui.list_brain@1', reads: { scroll: 'scroll' }, step_rate: 60, clock: 'fixed' },
  },
  outputs: { parts: ['area', 'rows'] },
});

const entry = (control: string, seq: number, t: number, value: JsonObject | number): JsonObject => ({ t, seq, control, value, writer: 'you', player: 1 });
export interface Asset { path: string; bytes: Buffer; sha: string }
const jsonAsset = (path: string, value: JsonObject): Asset => {
  const bytes = Buffer.from(`${JSON.stringify(value)}\n`, 'utf8');
  return { path, bytes, sha: sha256(bytes) };
};
const programAsset = (path: string, p: Program): Asset => ({ path, bytes: p.bytes, sha: p.sha });

export function menuFixture(p: Program): Asset {
  return jsonAsset('fixtures/menu_brain.json', {
    controls: { moves: movesControl() },
    item: { kind: 'logic@1', params: { program: p.sha, step_rate: 60, reads: ['moves'], writes: MENU_WRITES } },
    track: [
      entry('moves', 0, STEP / 2, { action: 1, repeat: 0 }),
      entry('moves', 1, (3 * STEP) / 2, { action: 1, repeat: 0 }),
      entry('moves', 2, (5 * STEP) / 2, { action: 2, repeat: 0 }),
    ],
    steps: 4,
    expect: { arrays: { 3: { highlight: [2], chosen: [2] } } },
  });
}
export function listFixture(p: Program): Asset {
  return jsonAsset('fixtures/list_brain.json', {
    controls: { scroll: scrollControl([0, ROWS - 1]) },
    item: { kind: 'logic@1', params: { program: p.sha, step_rate: 60, reads: ['scroll'], writes: LIST_WRITES } },
    track: [entry('scroll', 0, STEP / 2, 3), entry('scroll', 1, (3 * STEP) / 2, ROWS - 1)],
    steps: 3,
    expect: { arrays: { 1: { first: [3] }, 2: { first: [LAST_FIRST] } } },
  });
}

export interface PackOptions { list?: ListBrain; listFixtures?: boolean; menuCarried?: boolean }
export interface UiPack {
  menu: Program; list: Program; menuFixture: Asset; listFixture: Asset;
  programs: JsonObject; assets: Asset[];
}
export function uiPack(o: PackOptions = {}): UiPack {
  const menu = menuBrain();
  const list = listBrain(o.list ?? PLAIN_LIST);
  const mf = menuFixture(menu);
  const lf = listFixture(list);
  const programs: JsonObject = {
    'menu_brain@1': { asset: menu.sha, links: [], reads: { moves: 'control' }, writes: MENU_WRITES, emits: {}, budget: { fuel: 1_000_000 }, fixtures: [mf.sha] },
    'list_brain@1': { asset: list.sha, links: [], reads: { scroll: 'control' }, writes: LIST_WRITES, emits: {}, budget: { fuel: 10_000_000 }, fixtures: o.listFixtures === false ? [] : [lf.sha] },
  };
  const assets = [
    ...(o.menuCarried === false ? [] : [programAsset('programs/menu_brain.wasm', menu)]),
    programAsset('programs/list_brain.wasm', list),
    mf,
    ...(o.listFixtures === false ? [] : [lf]),
  ];
  return { menu, list, menuFixture: mf, listFixture: lf, programs, assets };
}

export function writePackFolder(dir: string, pack: UiPack): string {
  const manifest: JsonObject = {
    name: 'ui', version: PACK_AT.split('@')[1]!, license: 'MIT',
    description: 'A test pack of the #413 acceptance suite: the widgets ui.menu@1 and ui.list@1, each a recipe with a logic step running a program the pack carries.',
    requires: { core: '>=0.0.0', modules: { marks2d: '>=0.0.0', input: '>=0.0.0', logic: '>=0.0.0' } },
    recipes: { 'ui.menu@1': 'ui.menu@1.json', 'ui.list@1': 'ui.list@1.json' },
    programs: pack.programs,
    assets: pack.assets.map((a) => ({ path: a.path, sha256: a.sha, size: a.bytes.length, license: 'MIT' })),
  };
  mkdirSync(join(dir, 'programs'), { recursive: true });
  mkdirSync(join(dir, 'fixtures'), { recursive: true });
  for (const a of pack.assets) writeFileSync(join(dir, a.path), a.bytes);
  writeFileSync(join(dir, 'ui.menu@1.json'), `${JSON.stringify(menuRecipe(), null, 2)}\n`);
  writeFileSync(join(dir, 'ui.list@1.json'), `${JSON.stringify(listRecipe(), null, 2)}\n`);
  writeFileSync(join(dir, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export function packCheckLine(pack: UiPack): JsonObject {
  return {
    call: 'pack_check',
    pack: { name: 'ui', version: PACK_AT.split('@')[1]!, origin: 'installed', programs: pack.programs },
    assets: Object.fromEntries(pack.assets.map((a) => [a.sha, a.bytes.toString('base64')])),
  };
}

const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } };
export function widgetDoc(id: string, instance: JsonObject): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#413 ${id}`, description: `The #413 acceptance tests' document ${id}.`, size: [480, 240], seed: 413, camera: 'cam',
    budget: { class: 'figure' }, transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    packs: [PACK_AT], items: { cam: camera, [String(instance['id'])]: instance }, controls: {},
  };
}
export const menuDoc = (): JsonObject => widgetDoc('menu', { id: MENU, kind: 'ui.menu@1', name: 'Menu', order: 'a1', params: {}, at: { pos: [0, 0, 0] } });
export const listDoc = (): JsonObject => widgetDoc('list', { id: LIST, kind: 'ui.list@1', name: 'List', order: 'a1', params: { rows: ROWS }, at: { pos: [0, 0, 0] } });
