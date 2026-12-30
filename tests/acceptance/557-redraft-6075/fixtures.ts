import { canon, type Obj } from '../184/helpers.ts';
import { checkCall, onLogic } from '../533/helpers.ts';
import { assemble } from '../939/wat.ts';

export type Direction = 'north' | 'south' | 'east' | 'west';
export type Cell = readonly [number, number];
export const DECLARED: readonly Direction[] = ['north', 'south', 'east', 'west'];
const DESCEND_ROW = 4;
const NAMED: Record<Direction, string> = { north: 'a_north', south: 'c_south', east: 'b_east', west: 'd_west' };
export const INDEX: Record<Direction, number> = { north: 0, east: 1, south: 2, west: 3 };
export const EAST_WORDS: readonly number[] = [0, 1, 0, 0];
export const EAST_KEY = 'KeyD';
const TOWARD: Record<Direction, Cell> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

const OPEN = 0;
const BLOCKED = 1;
const EXIT = 5;
const WIDTH = 5;
const HEIGHT = 7;
const FLOOR = [
  1, 1, 1, 1, 1,
  1, 0, 0, 0, 1,
  1, 0, 1, 0, 1,
  1, 0, 1, 0, 1,
  1, 1, 1, 0, 1,
  1, 5, 0, 0, 1,
  1, 1, 1, 1, 1,
];
export const START: Cell = [1, 3];
export const ROUTE: readonly Direction[] = ['north', 'north', 'east', 'east', 'south', 'south', 'south', 'south', 'west', 'west'];
export const stepped = ([x, y]: Cell, d: Direction): Cell => [x + TOWARD[d][0], y + TOWARD[d][1]];

export const MOVES = 'moves';
const STAIRS = 'stairs';
const CONTROLS: Obj = {
  [MOVES]: {
    kind: 'actions', class: 'document', label: 'Moves', role: 'application',
    actions: {
      [NAMED.north]: { keys: ['KeyW'] }, [NAMED.south]: { keys: ['KeyS'] }, [NAMED.east]: { keys: [EAST_KEY] }, [NAMED.west]: { keys: ['KeyA'] },
    },
    contexts: { play: DECLARED.map((d) => NAMED[d]) },
  },
  [STAIRS]: {
    kind: 'actions', class: 'document', label: 'Stairs', role: 'application',
    actions: { descend: { keys: ['Period'] } },
    contexts: { play: ['descend'] },
  },
};

const ITEM = 'crawler';
const path = (name: string): string => `${ITEM}.${name}`;
export const CELL = path('cell');
export const WON = path('won');
export const ROWS = path('rows');
export const COUNT = path('count');
export const HEARD = path('heard');
const READS = [MOVES, STAIRS];
const MOST_ROWS = 5;
const WRITES: Obj = {
  grid: { type: 'i32', count: WIDTH * HEIGHT }, cell: { type: 'i32', count: 2 }, turn: { type: 'i32' }, won: { type: 'i32' },
  rows: { type: 'i32', count: 3 * MOST_ROWS }, count: { type: 'i32' }, accepted: { type: 'i32' }, refused: { type: 'i32' },
  heard: { type: 'i32', count: 4 },
};

export const SEED = 557;
export const RUNS = 20;
export const SPAN_STEPS = 40;
const GOAL = 'escaped';

export const PLAY: Obj = {
  grid: { cells: path('grid'), size: [WIDTH, HEIGHT], shape: 'square', moves: 4, classes: { open: [OPEN], blocked: [BLOCKED], exit: [EXIT] } },
  units: { cell: CELL, self: 0 },
  turn: path('turn'),
  values: { won: WON },
  actions: {
    ...Object.fromEntries(DECLARED.map((d) => [d, { control: MOVES, action: NAMED[d], args: 'cell' }])),
    descend: { control: STAIRS, action: 'descend', args: 'none' },
  },
  legal: { rows: ROWS, count: COUNT },
  accepted: path('accepted'),
  refused: path('refused'),
};

export const playtestInput = (piece: string, play: Obj): Obj => ({
  piece, play, bots: [{ descender: { action: 'descend', every: 1 }, share: { [GOAL]: [1, 1] } }],
  runs: RUNS, seed: SEED, span: { steps: SPAN_STEPS }, goals: [{ name: GOAL, when: 'won >= 1' }], piece_seed: 'own', frames: { every: 0 },
});

const READS_AT = 0;
const WRITES_AT = 4096;
const STATE_AT = 16384;
const FLOOR_AT = 20480;
const STATE = {
  x: STATE_AT, y: STATE_AT + 4, won: STATE_AT + 8, turn: STATE_AT + 12, accepted: STATE_AT + 16, refused: STATE_AT + 20, heard: STATE_AT + 24,
};
const FIRST_VALUE = 16;
const ENTRY_BYTES = 24;
const HEAD = `(memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))`;

const canonical = (v: Obj): Obj => JSON.parse(canon(v)) as Obj;
const pieceWith = (program: { sha: string; b64: string }): Obj => canonical({
  seed: SEED, class: 'figure', controls: CONTROLS,
  items: { [ITEM]: { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: READS, writes: WRITES } } },
  assets: { [program.sha]: program.b64 },
});

type AddressOf = (region: 'reads' | 'writes', name: string) => number;
function regionAddresses(): AddressOf {
  const probe = assemble('probe557', `(module ${HEAD} (func (export "init") (param $seed i64)) (func (export "step") (param $k i64)))`);
  const [reply] = onLogic([checkCall(pieceWith(probe) as never)]) as Obj[];
  if (reply?.['ok'] !== true) throw Error(`deep-logic check refuses the crawler's layout probe: ${JSON.stringify(reply).slice(0, 1500)}`);
  const entries = reply['items'][ITEM]['layout']['entries'] as { region: string; name: string; offset: number }[];
  return (region, name) => {
    const entry = entries.find((e) => e.region === region && e.name === name);
    if (!entry) throw Error(`the layout has no ${region} entry ${name}: ${JSON.stringify(entries)}`);
    return (region === 'reads' ? READS_AT : WRITES_AT) + entry.offset;
  };
}

const op = (name: string, ...args: string[]): string => `(${[name, ...args].join(' ')})`;
const int = (n: number): string => op('i32.const', String(n));
const get = (name: string): string => op('local.get', `$${name}`);
const set = (name: string, v: string): string => op('local.set', `$${name}`, v);
const call = (name: string, ...args: string[]): string => op('call', `$${name}`, ...args);
const add = (a: string, b: string): string => op('i32.add', a, b);
const times = (a: string, b: string): string => op('i32.mul', a, b);
const both = (a: string, b: string): string => op('i32.and', a, b);
const not = (v: string): string => op('i32.eqz', v);
const load = (at: string): string => op('i32.load', at);
const store = (at: string, v: string): string => op('i32.store', at, v);
const when = (condition: string, ...body: string[]): string => op('if', condition, op('then', ...body));
const held = (at: number): string => load(int(at));
const keep = (at: number, v: string): string => store(int(at), v);
const increase = (at: number): string => keep(at, add(held(at), int(1)));
const target = (d: Direction): string[] => [add(held(STATE.x), int(TOWARD[d][0])), add(held(STATE.y), int(TOWARD[d][1]))];
const listed = (row: number, x: string, y: string): string => set('n', call('list', get('n'), int(row), x, y));

function eachEntry(slot: number, ...body: string[]): string {
  const next = [set('i', add(get('i'), int(1))), op('br', '$each')];
  const value = set('value', add(int(slot + FIRST_VALUE), times(get('i'), int(ENTRY_BYTES))));
  const loop = op('loop', '$each', op('br_if', '$done', op('i32.ge_u', get('i'), held(slot))), value, ...body, ...next);
  return [set('i', int(0)), op('block', '$done', loop)].join('\n    ');
}

function crawlerText(at: AddressOf): string {
  const out = (name: string): number => at('writes', name);
  const func = (head: string, ...body: string[]): string => `  (func ${head}\n    ${body.join('\n    ')})`;
  const cell = add(int(FLOOR_AT), times(add(times(get('y'), int(WIDTH)), get('x')), int(4)));
  const inside = both(op('i32.lt_u', get('x'), int(WIDTH)), op('i32.lt_u', get('y'), int(HEIGHT)));
  const row = add(int(out('rows')), times(get('n'), int(12)));
  const unfinished = not(held(STATE.won));
  const copied = (name: string, from: number, words: number): string[] => Array.from({ length: words }, (_, i) => keep(out(name) + 4 * i, held(from + 4 * i)));
  const functions = [
    func('$cell_at (param $x i32) (param $y i32) (result i32)', load(cell)),
    func('$open (param $x i32) (param $y i32) (result i32)', when(not(inside), op('return', int(0))), op('i32.ne', call('cell_at', get('x'), get('y')), int(BLOCKED))),
    func('$on_exit (result i32)', op('i32.eq', call('cell_at', held(STATE.x), held(STATE.y)), int(EXIT))),
    func('$answer (param $taken i32)', when(get('taken'), increase(STATE.accepted), increase(STATE.turn)), when(not(get('taken')), increase(STATE.refused))),
    func('$walk (param $x i32) (param $y i32) (local $taken i32)',
      set('taken', both(unfinished, call('open', get('x'), get('y')))),
      when(get('taken'), keep(STATE.x, get('x')), keep(STATE.y, get('y'))),
      call('answer', get('taken'))),
    func('$act (param $action i32)', ...DECLARED.map((d) => when(op('i32.eq', get('action'), int(INDEX[d])), call('walk', ...target(d)), op('return')))),
    func('$descend (local $taken i32)', set('taken', both(unfinished, call('on_exit'))), when(get('taken'), keep(STATE.won, int(1))), call('answer', get('taken'))),
    func('$list (param $n i32) (param $action i32) (param $x i32) (param $y i32) (result i32) (local $row i32)',
      set('row', row), store(get('row'), get('action')), store(add(get('row'), int(4)), get('x')), store(add(get('row'), int(8)), get('y')), add(get('n'), int(1))),
    func('(export "init") (param $seed i64)', ...FLOOR.map((v, i) => keep(FLOOR_AT + 4 * i, int(v))), keep(STATE.x, int(START[0])), keep(STATE.y, int(START[1]))),
    func('(export "step") (param $k i64) (local $i i32) (local $value i32) (local $n i32)',
      eachEntry(at('reads', MOVES),
        ...[0, 4, 8, 12].map((o) => keep(STATE.heard + o, load(add(get('value'), int(o))))),
        when(not(load(get('value'))), call('act', load(add(get('value'), int(4)))))),
      eachEntry(at('reads', STAIRS), call('descend')),
      ...copied('grid', FLOOR_AT, FLOOR.length), ...copied('cell', STATE.x, 2), ...copied('heard', STATE.heard, 4),
      ...copied('turn', STATE.turn, 1), ...copied('won', STATE.won, 1), ...copied('accepted', STATE.accepted, 1), ...copied('refused', STATE.refused, 1),
      ...DECLARED.map((d, i) => when(both(unfinished, call('open', ...target(d))), listed(i, ...(target(d) as [string, string])))),
      when(both(unfinished, call('on_exit')), listed(DESCEND_ROW, int(0), int(0))),
      keep(out('count'), get('n'))),
  ];
  return `(module\n  ${HEAD}\n${functions.join('\n')}\n)`;
}

export const crawlerPiece = (): Obj => pieceWith(assemble('crawler557', crawlerText(regionAddresses())));

export const keyboardDocument = (): Obj => ({
  format: 1, id: 'crawler', profile: 'figure', title: '#557 keyboard crawler', description: 'The #557 acceptance tests\' keyboard, the crawler\'s own controls.',
  size: [480, 240], seed: SEED, camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
  items: {
    cam: { id: 'cam', name: 'Camera', order: 'a0', kind: 'camera@1', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
    floor: { id: 'floor', name: 'Floor', order: 'a1', kind: 'rect@1', role: 'part', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } },
  },
  controls: CONTROLS,
});
