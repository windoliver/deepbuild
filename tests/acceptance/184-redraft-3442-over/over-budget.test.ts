import { beforeAll, describe, expect, it } from 'vitest';
import {
  FIGURE_FRAME_CPU_NS, FUEL_CAP, MIN, Pool, assemble, designCeiling, openHub, runPlaytest, show, shown,
  type Body, type Obj, type Program, type Result,
} from './helpers.ts';

const GRID = [
  [0, 0, 0, 0, 0, 0, 0, 1],
  [1, 1, 1, 1, 1, 1, 0, 1],
  [0, 0, 0, 0, 0, 0, 0, 1],
  [0, 1, 1, 1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [1, 1, 1, 1, 1, 1, 1, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 1, 1, 1, 1, 1, 2],
];
const ROUTE = [1, 1, 1, 1, 1, 1, 2, 2, 3, 3, 3, 3, 3, 3, 2, 2, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2];
const WORK_ITERATIONS = 1_125_000;
const WORK_FUEL = 9_000_000;
const TWIN_HZ = 240;
const MAZE_HZ = 60;
const bytes = (xs: number[]): string => xs.map((x) => `\\${x.toString(16).padStart(2, '0')}`).join('');

const mazeWat = (work: string): string => `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 1024))
  (global (export "writes_at") i32 (i32.const 2048))
  (data (i32.const 0) "${bytes(GRID.flat())}")
  (global $x (mut i32) (i32.const 0))
  (global $y (mut i32) (i32.const 0))
  (global $won (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64))
  (func $move (param $d i32)
    (local $nx i32) (local $ny i32) (local $c i32)
    (local.set $nx (global.get $x))
    (local.set $ny (global.get $y))
    (if (i32.eq (local.get $d) (i32.const 0)) (then (local.set $ny (i32.sub (local.get $ny) (i32.const 1)))))
    (if (i32.eq (local.get $d) (i32.const 1)) (then (local.set $nx (i32.add (local.get $nx) (i32.const 1)))))
    (if (i32.eq (local.get $d) (i32.const 2)) (then (local.set $ny (i32.add (local.get $ny) (i32.const 1)))))
    (if (i32.eq (local.get $d) (i32.const 3)) (then (local.set $nx (i32.sub (local.get $nx) (i32.const 1)))))
    (if (i32.ge_u (local.get $nx) (i32.const 8)) (then (return)))
    (if (i32.ge_u (local.get $ny) (i32.const 8)) (then (return)))
    (local.set $c (i32.load8_u (i32.add (i32.mul (local.get $ny) (i32.const 8)) (local.get $nx))))
    (if (i32.eq (local.get $c) (i32.const 1)) (then (return)))
    (global.set $x (local.get $nx))
    (global.set $y (local.get $ny))
    (if (i32.eq (local.get $c) (i32.const 2)) (then (global.set $won (i32.const 1)))))
  (func (export "step") (param $k i64)
    (local $n i32) (local $j i32) (local $i i32)
    (local.set $n (i32.load (i32.const 1024)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
      (if (i32.eqz (global.get $won)) (then (call $move (i32.trunc_f64_s (f64.load (i32.add (i32.const 1040) (i32.mul (local.get $j) (i32.const 16))))))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    ${work}
    (i32.store (i32.const 2048) (global.get $x))
    (i32.store (i32.const 2052) (global.get $y))
    (i32.store (i32.const 2056) (global.get $won))))
`;
const WORK = `(local.set $i (i32.const 0)) (loop $b (local.set $i (i32.add (local.get $i) (i32.const 1))) (br_if $b (i32.lt_u (local.get $i) (i32.const ${WORK_ITERATIONS}))))`;

const ROUTE_BOT = `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 1024))
  (global (export "writes_at") i32 (i32.const 2048))
  (data (i32.const 0) "${bytes(ROUTE)}")
  (global $idx (mut i32) (i32.const 0))
  (global $serial (mut i32) (i32.const 0))
  (global $lx (mut i32) (i32.const 0))
  (global $ly (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $x i32) (local $y i32)
    (local.set $x (i32.load (i32.const 1024)))
    (local.set $y (i32.load (i32.const 1028)))
    (if (i32.eqz (global.get $serial))
      (then (global.set $serial (i32.const 1)) (global.set $lx (local.get $x)) (global.set $ly (local.get $y)))
      (else (if (i32.or (i32.ne (local.get $x) (global.get $lx)) (i32.ne (local.get $y) (global.get $ly)))
        (then
          (global.set $lx (local.get $x))
          (global.set $ly (local.get $y))
          (global.set $idx (i32.add (global.get $idx) (i32.const 1)))
          (if (i32.lt_u (global.get $idx) (i32.const ${ROUTE.length})) (then (global.set $serial (i32.add (global.get $serial) (i32.const 1)))))))))
    (f64.store (i32.const 2048) (f64.convert_i32_u (i32.load8_u (global.get $idx))))
    (f64.store (i32.const 2056) (f64.convert_i32_u (global.get $serial)))))
`;

const DOC = { maze: '01JD184B000000000000000001', twin: '01JD184B000000000000000002' } as const;
const AT = { maze: `${DOC.maze}@1`, twin: `${DOC.twin}@1` } as const;
const POLICY = { policy: { pick: { arrow: { from: [0, 1, 2, 3], every: 0.25 } } } };

function pieceOf(program: Program, hz: number, fuel?: number): Obj {
  return {
    seed: 184,
    class: 'figure',
    controls: { arrow: { kind: 'slider', range: [0, 3], increment: 1, default: 0 } },
    items: {
      maze: {
        kind: 'logic@1',
        params: {
          program: program.sha, step_rate: hz, reads: ['arrow'],
          writes: { pos: { type: 'i32', count: 2 }, won: { type: 'i32' } },
          ...(fuel === undefined ? {} : { budget: { fuel } }),
        },
      },
    },
  };
}

const numbers = (message: string): number[] => (message.match(/\d[\d,]*/g) ?? []).map((s) => Number(s.replaceAll(',', '')));
const overBudgetOf = (run: Obj): Obj | undefined => {
  const o = run['outcome'] as Obj | undefined;
  if (!o) return undefined;
  if (o['kind'] === 'over_budget') return o;
  return (o['over_budget'] as Obj | undefined) ?? undefined;
};

describe(`#184.430caa9a the 240 Hz twin and the clean maze against their step ceilings`, () => {
  let pool: Pool;
  let host: Obj;
  let routeBot: Program;

  beforeAll(async () => {
    const [maze, twin, bot] = await Promise.all([assemble('maze', mazeWat('')), assemble('maze-240hz-work', mazeWat(WORK)), assemble('route-bot', ROUTE_BOT)]);
    routeBot = bot;
    const assets = { [maze.sha]: maze.b64, [twin.sha]: twin.b64, [bot.sha]: bot.b64 };
    const bodies = new Map<string, Body>([
      [AT.maze, { piece: pieceOf(maze, MAZE_HZ), assets }],
      [AT.twin, { piece: pieceOf(twin, TWIN_HZ, FUEL_CAP), assets }],
    ]);
    pool = await Pool.open(2, bodies);
    host = await openHub(pool, Object.values(DOC));
  // deadline: the first cold build of deep-drive and the assembler can take hours on a loaded machine
  }, 500 * MIN);

  it(`#184.430caa9a a twin stepping at 240 Hz with 9,000,000 fuel of work a step fails playtest.over_budget at its first step, naming its fuel and the ceiling, the same in every replica`, async () => {
    const ceiling = designCeiling(FIGURE_FRAME_CPU_NS, TWIN_HZ);
    expect(ceiling, `the figure class's ceiling at 240 Hz is at most the fuel budget's cap and below the twin's 9,000,000 fuel a step (${ceiling})`).toBeLessThan(WORK_FUEL);
    const input = { piece: AT.twin, bots: [POLICY], runs: 2, seed: 184, span: { steps: 24 }, goals: [] };
    const r: Result = await runPlaytest(host, input);
    expect(r.outcome, `the twin's playtest fails: ${shown(r)}`).toBe('failed');
    expect(r.testsRun, `testsRun counts the twin's 2 runs: ${shown(r)}`).toBe(2);
    const over = r.failures.filter((f) => f.message.startsWith('playtest.over_budget'));
    expect(over.length, `every run of the twin fails with playtest.over_budget: ${shown(r)}`).toBe(2);
    const runs = r.runs ?? [];
    expect(runs.length, `the result lists each of the twin's 2 runs with its outcome: ${show(r.runs)}`).toBe(2);
    const plays = pool.log.filter((p) => p.piece === AT.twin && p.steps > 0);
    expect(new Set(plays.map((p) => p.replica)).size, `the twin played in both replica processes: ${plays.length} plays`).toBe(2);
    for (let i = 0; i < 2; i++) {
      const message = over.find((f) => new RegExp(`\\brun ${i}\\b`).test(`${f.test} ${f.message}`))?.message;
      expect(message, `a playtest.over_budget failure names run ${i}: ${shown(r)}`).toBeDefined();
      const shownRun = runs.find((x) => new RegExp(`\\brun ${i}\\b`).test(String(x['test']))) ?? runs[i]!;
      const outcome = overBudgetOf(shownRun);
      expect(outcome, `run ${i}'s outcome is over_budget {step, fuel, ceiling}: ${show(shownRun)}`).toBeDefined();
      const step = Number(outcome!['step']);
      const fuel = Number(outcome!['fuel']);
      expect(step, `run ${i} is over budget at the first step it plays, step 0, since every step of the twin does 9,000,000 fuel of work: ${show(outcome)}`).toBe(0);
      expect(fuel, `run ${i}'s step fuel is the twin's 9,000,000 of work and the few instructions around it: ${show(outcome)}`).toBeGreaterThanOrEqual(WORK_FUEL);
      expect(fuel, `run ${i}'s step fuel is the twin's 9,000,000 of work and the few instructions around it: ${show(outcome)}`).toBeLessThan(WORK_FUEL + 10_000);
      expect(Number(outcome!['ceiling']), `run ${i}'s ceiling is ⌊4 ms × 3/4 ÷ ⌈240 ÷ 60⌉ ÷ the slowest reading⌋, never above ${FUEL_CAP}: ${show(outcome)}`).toBe(ceiling);
      const said = numbers(message!);
      expect(said, `run ${i}'s failure names step 0, its fuel ${fuel} and the ceiling ${ceiling}: ${message}`).toEqual(expect.arrayContaining([0, fuel, ceiling]));
      expect(message, `run ${i}'s failure names the step: ${message}`).toMatch(/\bstep 0\b/);
      const tracks = new Set([shownRun['track'], shownRun['replay']].map(String));
      const own = plays.filter((p) => tracks.has(String(p.reply['track'])));
      expect(own.length, `run ${i} and its replay without its bot both played the twin: ${show([...tracks])}`).toBeGreaterThanOrEqual(2);
      for (const p of own) {
        expect(p.ceilings['maze'], `every play of run ${i}, in replica ${p.replica}, reports the same ceiling: ${show(p.ceilings)}`).toBe(ceiling);
        expect(p.fuel['maze']?.[0], `every play of run ${i}, in replica ${p.replica}, reports the same fuel at step 0: ${show(p.fuel['maze']?.slice(0, 3))}`).toBe(fuel);
      }
    }
  // deadline: the twin's playtest is 2 runs of 24 steps and their replays
  }, 30 * MIN);

  it(`#184.430caa9a the clean maze's busiest step, its logic bot's fuel left out, stays within its 60 Hz figure-class ceiling, held to the fuel budget's cap`, async () => {
    const ceiling = designCeiling(FIGURE_FRAME_CPU_NS, MAZE_HZ);
    const bot = { logic: { program: routeBot.sha, reads: ['maze.pos'], plays: { press: 'arrow' } } };
    const input = { piece: AT.maze, bots: [bot, POLICY], runs: 4, seed: 184, span: 120, goals: [{ name: 'won', when: 'maze.won' }] };
    const r: Result = await runPlaytest(host, input);
    expect(r.testsRun, `the clean maze's playtest counts its 8 runs: ${shown(r)}`).toBe(8);
    expect(r.failures.filter((f) => f.message.startsWith('playtest.over_budget')), `no run of the clean maze is over budget: ${shown(r)}`).toEqual([]);
    for (const run of r.runs ?? []) expect(overBudgetOf(run), `no run's outcome is over_budget: ${show(run)}`).toBeUndefined();
    const plays = pool.log.filter((p) => p.piece === AT.maze && p.steps > 0);
    expect(plays.length, `each of the 8 runs and its replay played the clean maze: ${plays.length} plays`).toBeGreaterThanOrEqual(16);
    let busiest = 0;
    for (const p of plays) {
      expect(Object.keys(p.fuel), `a play's fuel is the piece's own item's, never the logic bot's: ${show(Object.keys(p.fuel))}`).toEqual(['maze']);
      expect(p.ceilings['maze'], `the clean maze's ceiling is ⌊4 ms × 3/4 ÷ ⌈60 ÷ 60⌉ ÷ the slowest reading⌋ held to the fuel budget's cap of ${FUEL_CAP}: ${show(p.ceilings)}`).toBe(ceiling);
      busiest = Math.max(busiest, ...(p.fuel['maze'] ?? []));
    }
    expect(busiest, 'the clean maze ran steps that spent fuel').toBeGreaterThan(0);
    expect(busiest, `the clean maze's busiest step stays within its ceiling of ${ceiling}`).toBeLessThanOrEqual(ceiling);
  // deadline: 8 runs of 120 s at 60 Hz and their replays in two replicas
  }, 60 * MIN);
});
