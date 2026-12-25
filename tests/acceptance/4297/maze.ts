import { expect } from 'vitest';
import { checkCall, onLogic } from '../533/helpers.ts';
import { assemble } from '../555/helpers.ts';
import { keepAsset, show, type Obj } from '../184/helpers.ts';

export type Cell = [number, number];
export const COLUMNS = 16;
export const ROWS = 9;
export const CLASS = { open: 0, blocked: 1, exit: 5 } as const;
export const LAYOUT = [
  '################',
  '#......#.......#',
  '#.#...#..####..#',
  '#.###.##.#.....#',
  '#...#.E#.#.###.#',
  '###.###....#####',
  '#...#..###.#..##',
  '#.#...#....##.##',
  '################',
];
export const OPEN_START: Cell = [3, 2];
export const CLOSED_START: Cell = [12, 6];
export const EXIT: Cell = [6, 4];
export const LEGEND = ['wall', 'floor', 'exit', 'walker'] as const;
export const CONTROLS = ['up', 'right', 'down', 'left'] as const;
export const WAY_OUT = ['right', 'right', 'down', 'down', 'right'];
export const STEPS_EACH = 15;
export const SPAN = { steps: 90 };
export const GOAL = { name: 'way_out', when: 'exit_reached >= 1' };

const DOCUMENT_SEED = 4297;
const CELL = 20;
const CORNER: Cell = [400, 300];
const MAZE_CODE = 731_940_628;
const UNREACHED = 255;
const READS_AT = 0;
const WRITES_AT = 40_960;
const TABLES = 57_344;
const ID = 'maze';

export const PATH = {
  grid: `${ID}.grid`, cell: `${ID}.cell`, won: `${ID}.won`, dist: `${ID}.dist`, code: `${ID}.code`, legal: `${ID}.legal`, nlegal: `${ID}.nlegal`,
} as const;
export const GRID_PLAY: Obj = {
  grid: { cells: PATH.grid, size: [COLUMNS, ROWS], shape: 'square', moves: 4, classes: { open: [CLASS.open], blocked: [CLASS.blocked], exit: [CLASS.exit] } },
  units: { cell: PATH.cell, self: 0 },
  values: { exit_reached: PATH.won, steps_to_exit: PATH.dist, maze_code: PATH.code },
  actions: Object.fromEntries(['north', 'east', 'south', 'west'].map((name, d) => [name, { control: CONTROLS[d], args: 'none' }])),
  legal: { rows: PATH.legal, count: PATH.nlegal },
};
export const SPACE_PLAY: Obj = {
  space: { units: { pos: PATH.cell, self: 0 }, nav: '0'.repeat(64), move: 'move', turn: 'turn', rate: 1 },
  values: GRID_PLAY['values'],
  actions: GRID_PLAY['actions'],
  legal: GRID_PLAY['legal'],
};
export const VALUE_NAMES = ['exit_reached', 'steps_to_exit', 'maze_code', 'cell', 'cells'];
export const SENTINEL = String(MAZE_CODE);

const DRAWN: Record<string, number> = { '.': CLASS.open, '#': CLASS.blocked, E: CLASS.exit };
const classAt = ([x, y]: Cell): number => DRAWN[LAYOUT[y]![x]!]!;
export const isOpen = (cell: Cell): boolean => classAt(cell) !== CLASS.blocked;
export const moved = ([x, y]: Cell, d: number): Cell => [x + [0, 1, 0, -1][d]!, y + [-1, 0, 1, 0][d]!];

export function wayTo(open: (cell: Cell) => boolean, from: Cell, to: Cell): number[] | undefined {
  const ways = new Map<string, number[]>([[String(from), []]]);
  const queue = [from];
  for (let at = queue.shift(); at; at = queue.shift()) {
    const way = ways.get(String(at))!;
    if (String(at) === String(to)) return way;
    for (let d = 0; d < 4; d++) {
      const next = moved(at, d);
      if (ways.has(String(next)) || !open(next)) continue;
      ways.set(String(next), [...way, d]);
      queue.push(next);
    }
  }
  return undefined;
}
const everyCell: Cell[] = Array.from({ length: COLUMNS * ROWS }, (_, i) => [i % COLUMNS, Math.floor(i / COLUMNS)]);

const READS = [...CONTROLS];
const WRITES: Obj = {
  grid: { type: 'i32', count: COLUMNS * ROWS }, cell: { type: 'i32', count: 2 }, won: { type: 'i32' }, dist: { type: 'i32' }, code: { type: 'i32' },
  legal: { type: 'i32', count: 12 }, nlegal: { type: 'i32' },
};
const PRESSES: Obj = Object.fromEntries(CONTROLS.map((name) => {
  const label = `${name[0]!.toUpperCase()}${name.slice(1)}`;
  return [name, { kind: 'press', class: 'document', role: 'button', label, keys: { [`Arrow${label}`]: 1 } }];
}));
const HEAD = `(memory (export "memory") 2 2)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))`;
const params = (program: string): Obj => ({ program, step_rate: 60, reads: READS, writes: WRITES });

function offsets(): (region: 'reads' | 'writes', name: string) => number {
  const probe = assemble('probe4297', `(module ${HEAD} (func (export "init") (param i64)) (func (export "step") (param i64)))`);
  const piece = { seed: DOCUMENT_SEED, class: 'figure', controls: PRESSES, items: { [ID]: { kind: 'logic@1', params: params(probe.sha) } }, assets: { [probe.sha]: probe.b64 } };
  const [reply] = onLogic([checkCall(piece as never)]) as Obj[];
  expect(reply?.['ok'], `deep-logic check takes the maze's layout probe: ${show(reply)}`).toBe(true);
  const entries = reply!['items'][ID]['layout']['entries'] as { region: string; name: string; offset: number }[];
  return (region, name) => (region === 'reads' ? READS_AT : WRITES_AT) + entries.find((e) => e.region === region && e.name === name)!.offset;
}
const words = (values: number[]): string => [...Buffer.from(Int32Array.from(values).buffer)].map((b) => `\\${b.toString(16).padStart(2, '0')}`).join('');

function programText(): string {
  const at = offsets();
  const [GRID, X, WON, DIST, CODE, LEGAL, COUNT] = ['grid', 'cell', 'won', 'dist', 'code', 'legal', 'nlegal'].map((name) => at('writes', name)) as [number, number, number, number, number, number, number];
  const Y = X + 4;
  const load = (a: number): string => `(i32.load (i32.const ${a}))`;
  const store = (a: number, v: string): string => `(i32.store (i32.const ${a}) ${v})`;
  const start = (axis: 0 | 1): string => `(select (i32.const ${OPEN_START[axis]}) (i32.const ${CLOSED_START[axis]}) (i32.and (i32.wrap_i64 (local.get $seed)) (i32.const 1)))`;
  const distances = everyCell.map((cell) => (isOpen(cell) ? wayTo(isOpen, cell, EXIT)?.length : undefined) ?? UNREACHED);
  return `
(module
  ${HEAD}
  (data (i32.const ${GRID}) "${words(everyCell.map(classAt))}")
  (data (i32.const ${CODE}) "${words([MAZE_CODE])}")
  (data (i32.const ${TABLES}) "${words(distances)}")
  (func $index (param $x i32) (param $y i32) (result i32)
    (i32.shl (i32.add (i32.mul (local.get $y) (i32.const ${COLUMNS})) (local.get $x)) (i32.const 2)))
  (func $class (param $x i32) (param $y i32) (result i32)
    (i32.load (i32.add (i32.const ${GRID}) (call $index (local.get $x) (local.get $y)))))
  (func $x (param $d i32) (result i32)
    (i32.add ${load(X)} (i32.sub (i32.eq (local.get $d) (i32.const 1)) (i32.eq (local.get $d) (i32.const 3)))))
  (func $y (param $d i32) (result i32)
    (i32.add ${load(Y)} (i32.sub (i32.eq (local.get $d) (i32.const 2)) (i32.eq (local.get $d) (i32.const 0)))))
  (func $blocked (param $d i32) (result i32)
    (i32.eq (call $class (call $x (local.get $d)) (call $y (local.get $d))) (i32.const ${CLASS.blocked})))
  (func $move (param $d i32) (param $presses i32) (local $x i32) (local $y i32)
    (if (i32.or (i32.eqz (local.get $presses)) (i32.or ${load(WON)} (call $blocked (local.get $d)))) (then (return)))
    (local.set $x (call $x (local.get $d)))
    (local.set $y (call $y (local.get $d)))
    ${store(X, '(local.get $x)')}
    ${store(Y, '(local.get $y)')}
    ${store(WON, `(i32.eq (call $class (local.get $x) (local.get $y)) (i32.const ${CLASS.exit}))`)})
  (func $list (param $d i32) (local $n i32)
    (if (i32.or ${load(WON)} (call $blocked (local.get $d))) (then (return)))
    (local.set $n ${load(COUNT)})
    (i32.store (i32.add (i32.const ${LEGAL}) (i32.mul (local.get $n) (i32.const 12))) (local.get $d))
    ${store(COUNT, '(i32.add (local.get $n) (i32.const 1))')})
  (func (export "init") (param $seed i64)
    ${store(X, start(0))}
    ${store(Y, start(1))})
  (func (export "step") (param $k i64)
    ${CONTROLS.map((name, d) => `(call $move (i32.const ${d}) ${load(at('reads', name))})`).join('\n    ')}
    ${store(DIST, `(i32.load (i32.add (i32.const ${TABLES}) (call $index ${load(X)} ${load(Y)})))`)}
    ${store(COUNT, '(i32.const 0)')}
    ${CONTROLS.map((_, n) => store(LEGAL + 12 * n, '(i32.const 0)')).join('\n    ')}
    ${CONTROLS.map((_, d) => `(call $list (i32.const ${d}))`).join('\n    ')}))`;
}

const rect = (name: string, role: string, [x, y]: Cell, w = 1, h = 1, inset = 0): Obj => ({
  kind: 'rect@1', name,
  params: { box: [CORNER[0] + x * CELL + inset, CORNER[1] + y * CELL + inset, w * CELL - 2 * inset, h * CELL - 2 * inset], paint: { fill: { role } } },
});
const ROLE = { wall: 'ink', floor: 'muted', exit: 'session_readout', walker: 'focus' } as const;
const wallRuns = LAYOUT.flatMap((row, y) => [...row.matchAll(/#+/g)].map((run) => rect(`Wall ${y} ${run.index}`, ROLE.wall, [run.index, y], run[0].length)));

let assembled: ReturnType<typeof assemble> | undefined;
const programOnce = (): ReturnType<typeof assemble> => (assembled ??= keepAsset(assemble('maze4297', programText())));

export interface Drawing { exit?: 'exit' | 'floor'; camera?: boolean }
export function mazeDocument(id: string, { exit = 'exit', camera = true }: Drawing = {}): Obj {
  const program = programOnce();
  const drawn = [
    ...(camera ? [{ kind: 'camera@1', name: 'Camera', params: { projection: 'orthographic', target: [CORNER[0] + (COLUMNS * CELL) / 2, CORNER[1] + (ROWS * CELL) / 2, 0], view_width: COLUMNS * CELL } }] : []),
    rect('Floor', ROLE.floor, [0, 0], COLUMNS, ROWS),
    ...wallRuns,
    ...LEGEND.slice(1).map((what, i) => rect(`Legend ${what}`, ROLE[what], [i + 1, 0])),
    rect('Exit', ROLE[exit], EXIT),
    rect('Walker', ROLE.walker, [0, 0], 1, 1, 4),
    { kind: 'logic@1', name: 'Maze', params: params(program.sha) },
  ];
  const named = (item: Obj): string => (item['name'] as string).toLowerCase().replaceAll(' ', '_');
  const axis = (n: 0 | 1): Obj => ({ target: `items/walker/at/pos/${n}`, expr: `${CELL} * c`, vars: { c: `${PATH.cell}[${n}]` } });
  return {
    id, format: 1, profile: 'figure', title: 'Maze: find the way out', description: 'A walker in a maze of cells. The top row holds the legend: a wall, the floor, the exit and the walker.',
    size: [COLUMNS * CELL, ROWS * CELL], seed: DOCUMENT_SEED, ...(camera ? { camera: 'camera' } : {}),
    transport: { span: '1.5s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1', marks2d: '^1' } },
    layers: { main: { writer: 'agent:test', title: 'Maze', order: 'a0' } }, controls: PRESSES,
    items: Object.fromEntries(drawn.map((item, i) => [named(item), { id: named(item), layer: 'main', order: `a${String(i).padStart(3, '0')}1`, ...item }])),
    drivers: { walker_x: axis(0), walker_y: axis(1) },
    assets: { maze_program: { sha256: program.sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'This suite.' } } },
  };
}
