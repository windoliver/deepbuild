import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PACK_AT, STEP, assemble, sha256, type JsonObject, type Program } from './helpers.ts';

export const OPTIONS = 5;
export const MENU = 'menu1';
export const MENU_BRAIN = `${MENU}.brain`;
export const MENU_MOVES = `${MENU}.moves`;
export const CHOSEN = `${MENU_BRAIN}.chosen`;
export const HIGHLIGHT = `${MENU_BRAIN}.highlight`;
export const MENU_PROGRAM = 'ui.menu_brain@1';

const ACTIONS_AS_WRITTEN: JsonObject = { up: { keys: ['ArrowUp'] }, down: { keys: ['ArrowDown'] }, choose: { keys: ['Enter'] } };
export const ACTION_INDEX: Record<string, number> = Object.fromEntries(Object.keys(ACTIONS_AS_WRITTEN).sort().map((name, i) => [name, i]));
const UP = ACTION_INDEX['up']!;
const DOWN = ACTION_INDEX['down']!;
const CHOOSE = ACTION_INDEX['choose']!;

const READS_AT = 1024;
const WRITES_AT = 4096;
const FIRST_ACTION_INDEX = READS_AT + 8 + 12;
const ENTRY_BYTES = 24;

export const MENU_WRITES = { highlight: { type: 'i32', count: 1 }, chosen: { type: 'i32', count: 1 } };
export function menuBrain(): Program {
  return assemble('menu_brain', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64)
    (i32.store (i32.const 516) (i32.const -1)))
  (func (export "step") (param $k i64) (local $n i32) (local $j i32) (local $a i32) (local $h i32)
    (local.set $h (i32.load (i32.const 512)))
    (local.set $n (i32.load (i32.const ${READS_AT})))
    (if (i32.gt_u (local.get $n) (i32.const 16)) (then (local.set $n (i32.const 16))))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
        (local.set $a (i32.load (i32.add (i32.const ${FIRST_ACTION_INDEX}) (i32.mul (local.get $j) (i32.const ${ENTRY_BYTES})))))
        (if (i32.and (i32.eq (local.get $a) (i32.const ${UP})) (i32.gt_s (local.get $h) (i32.const 0)))
          (then (local.set $h (i32.sub (local.get $h) (i32.const 1)))))
        (if (i32.and (i32.eq (local.get $a) (i32.const ${DOWN})) (i32.lt_s (local.get $h) (i32.const ${OPTIONS - 1})))
          (then (local.set $h (i32.add (local.get $h) (i32.const 1)))))
        (if (i32.eq (local.get $a) (i32.const ${CHOOSE}))
          (then (i32.store (i32.const 516) (local.get $h))))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br $each)))
    (i32.store (i32.const 512) (local.get $h))
    (i32.store (i32.const ${WRITES_AT}) (local.get $h))
    (i32.store (i32.const ${WRITES_AT + 8}) (i32.load (i32.const 516)))))`);
}

const movesControl = (): JsonObject => ({
  kind: 'actions', class: 'document', label: 'Menu', role: 'application',
  actions: ACTIONS_AS_WRITTEN,
  contexts: { menu: ['up', 'down', 'choose'] },
});

export const menuRecipe = (): JsonObject => ({
  id: 'ui.menu', version: '1.0', title: 'Menu', license: 'MIT', author: 'the #413 redraft acceptance suite',
  description: 'Five text options, an actions control and a program that keeps the highlighted option and the chosen one.',
  inputs: {},
  steps: {
    labels: { op: 'mark', kind: 'text@1', repeat: { count: OPTIONS, as: 'i' }, params: { text: 'Menu option', size: 13 }, at: { pos: [24, '24 + i * 24', 0] } },
    moves: { op: 'control', params: movesControl() },
    brain: { op: 'logic', program: MENU_PROGRAM, reads: { moves: 'moves' }, step_rate: 60, clock: 'fixed' },
  },
  outputs: { parts: ['labels'] },
});

interface Asset { path: string; bytes: Buffer; sha: string }
const entry = (seq: number, t: number, action: number): JsonObject => ({ t, seq, control: 'moves', value: { action, repeat: 0 }, writer: 'you', player: 1 });
function menuFixture(p: Program): Asset {
  const bytes = Buffer.from(`${JSON.stringify({
    controls: { moves: movesControl() },
    item: { kind: 'logic@1', params: { program: p.sha, step_rate: 60, reads: ['moves'], writes: MENU_WRITES } },
    track: [entry(0, STEP / 2, DOWN), entry(1, (3 * STEP) / 2, DOWN), entry(2, (5 * STEP) / 2, CHOOSE)],
    steps: 4,
    expect: { arrays: { 3: { highlight: [2], chosen: [2] } } },
  })}\n`, 'utf8');
  return { path: 'fixtures/menu_brain.json', bytes, sha: sha256(bytes) };
}

export function writeMenuPack(dir: string): Program {
  const program = menuBrain();
  const fixture = menuFixture(program);
  const assets: Asset[] = [{ path: 'programs/menu_brain.wasm', bytes: program.bytes, sha: program.sha }, fixture];
  const manifest: JsonObject = {
    name: 'ui', version: PACK_AT.split('@')[1]!, license: 'MIT',
    description: 'A test pack of the #413 redraft acceptance suite: the widget ui.menu@1, a recipe with a logic step running a program the pack carries.',
    requires: { core: '>=0.0.0', modules: { marks2d: '>=0.0.0', input: '>=0.0.0', logic: '>=0.0.0' } },
    recipes: { 'ui.menu@1': 'ui.menu@1.json' },
    programs: {
      'menu_brain@1': { asset: program.sha, links: [], reads: { moves: 'control' }, writes: MENU_WRITES, emits: {}, budget: { fuel: 1_000_000 }, fixtures: [fixture.sha] },
    },
    assets: assets.map((a) => ({ path: a.path, sha256: a.sha, size: a.bytes.length, license: 'MIT' })),
  };
  mkdirSync(join(dir, 'programs'), { recursive: true });
  mkdirSync(join(dir, 'fixtures'), { recursive: true });
  for (const a of assets) writeFileSync(join(dir, a.path), a.bytes);
  writeFileSync(join(dir, 'ui.menu@1.json'), `${JSON.stringify(menuRecipe(), null, 2)}\n`);
  writeFileSync(join(dir, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return program;
}

export const menuDoc = (): JsonObject => ({
  format: 1, id: 'menu', profile: 'figure', title: '#413 menu', description: "The #413 redraft acceptance tests' menu document.", size: [480, 240], seed: 413, camera: 'cam',
  budget: { class: 'figure' }, transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
  packs: [PACK_AT],
  items: {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
    [MENU]: { id: MENU, kind: 'ui.menu@1', name: 'Menu', order: 'a1', params: {}, at: { pos: [0, 0, 0] } },
  },
  controls: {},
});
