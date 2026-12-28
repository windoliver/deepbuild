import { describe, expect, it } from 'vitest';
import {
  SESSION, TIMEOUT, arr, assemble, binOf, int, num, obj, runShow, scenario, sceneDoc, show, useBuilds, useTemp, DOC,
  type JsonObject,
} from '../213/helpers.ts';

const ID = '#5876.3c548282';
const ROWS = 10_000;
const RATE = 120;
const FRAMES = 120;
const STEPS = (FRAMES * RATE) / 60;
const FUEL_CAP = 10_000_000;
const MARGIN = 1.25;
const SEED = 0x2545f491;
const A = 65_536;
const B = A + 8 * ROWS;
const W = 4096;

useBuilds(['show-release']);
const temp = useTemp();

const head = `
  (memory (export "memory") 4 4)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${W}))
  (func (export "init") (param $seed i64))`;

const clock = () => assemble('frame_cost_clock', `
(module${head}
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${W}) (i32.wrap_i64 (local.get $k)))))`);

const sorter = () => assemble('frame_cost_sorter', `
(module${head}
  (func $fill (local $i i32) (local $x i32)
    (local.set $x (i32.const ${SEED}))
    (loop $next
      (local.set $x (i32.xor (local.get $x) (i32.shl (local.get $x) (i32.const 13))))
      (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 17))))
      (local.set $x (i32.xor (local.get $x) (i32.shl (local.get $x) (i32.const 5))))
      (i64.store (i32.add (i32.const ${A}) (i32.shl (local.get $i) (i32.const 3)))
        (i64.or (i64.shl (i64.extend_i32_u (local.get $x)) (i64.const 32)) (i64.extend_i32_u (local.get $i))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $next (i32.lt_u (local.get $i) (i32.const ${ROWS})))))
  (func $merge (param $src i32) (param $dst i32) (param $lo i32) (param $mid i32) (param $hi i32)
    (local $i i32) (local $j i32) (local $m i32) (local $h i32) (local $o i32) (local $end i32) (local $left i32)
    (local.set $i (i32.add (local.get $src) (i32.shl (local.get $lo) (i32.const 3))))
    (local.set $m (i32.add (local.get $src) (i32.shl (local.get $mid) (i32.const 3))))
    (local.set $j (local.get $m))
    (local.set $h (i32.add (local.get $src) (i32.shl (local.get $hi) (i32.const 3))))
    (local.set $o (i32.add (local.get $dst) (i32.shl (local.get $lo) (i32.const 3))))
    (local.set $end (i32.add (local.get $dst) (i32.shl (local.get $hi) (i32.const 3))))
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $o) (local.get $end)))
      (local.set $left
        (if (result i32) (i32.lt_u (local.get $i) (local.get $m))
          (then (if (result i32) (i32.lt_u (local.get $j) (local.get $h))
            (then (i64.le_u (i64.load (local.get $i)) (i64.load (local.get $j))))
            (else (i32.const 1))))
          (else (i32.const 0))))
      (i64.store (local.get $o) (i64.load (select (local.get $i) (local.get $j) (local.get $left))))
      (local.set $i (i32.add (local.get $i) (i32.shl (local.get $left) (i32.const 3))))
      (local.set $j (i32.add (local.get $j) (i32.shl (i32.eqz (local.get $left)) (i32.const 3))))
      (local.set $o (i32.add (local.get $o) (i32.const 8)))
      (br $next))))
  (func (export "step") (param $k i64)
    (local $w i32) (local $lo i32) (local $mid i32) (local $hi i32) (local $src i32) (local $dst i32) (local $t i32)
    (call $fill)
    (local.set $src (i32.const ${A}))
    (local.set $dst (i32.const ${B}))
    (local.set $w (i32.const 1))
    (loop $pass
      (local.set $lo (i32.const 0))
      (loop $pair
        (local.set $mid (i32.add (local.get $lo) (local.get $w)))
        (local.set $mid (select (local.get $mid) (i32.const ${ROWS}) (i32.lt_u (local.get $mid) (i32.const ${ROWS}))))
        (local.set $hi (i32.add (local.get $lo) (i32.shl (local.get $w) (i32.const 1))))
        (local.set $hi (select (local.get $hi) (i32.const ${ROWS}) (i32.lt_u (local.get $hi) (i32.const ${ROWS}))))
        (call $merge (local.get $src) (local.get $dst) (local.get $lo) (local.get $mid) (local.get $hi))
        (local.set $lo (local.get $hi))
        (br_if $pair (i32.lt_u (local.get $lo) (i32.const ${ROWS}))))
      (local.set $t (local.get $src))
      (local.set $src (local.get $dst))
      (local.set $dst (local.get $t))
      (local.set $w (i32.shl (local.get $w) (i32.const 1)))
      (br_if $pass (i32.lt_u (local.get $w) (i32.const ${ROWS}))))
    (i32.store (i32.const ${W}) (i32.wrap_i64 (i64.load (local.get $src))))
    (i32.store (i32.const ${W + 8}) (i32.wrap_i64 (i64.load (i32.add (local.get $src) (i32.const ${8 * (ROWS - 1)})))))))`);

function sortedEnds(): [number, number] {
  let x = SEED >>> 0;
  const rows: [number, number][] = [];
  for (let i = 0; i < ROWS; i++) {
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    rows.push([x, i]);
  }
  rows.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return [rows[0]![1], rows[ROWS - 1]![1]];
}

function lowestCeiling(table: JsonObject): { cls: string; ceiling: number } {
  const classes = obj(table[String(RATE)], `step_ceilings at ${RATE} Hz`);
  const all = Object.entries(classes).map(([cls, hosts]) => ({ cls, ceiling: int(obj(hosts, `step_ceilings.${RATE}.${cls}`)['app'], `step_ceilings.${RATE}.${cls}.app`) }));
  expect(all.length, `deep_kinds publishes ceilings for the classes at ${RATE} Hz: ${show(classes)}`).toBeGreaterThan(0);
  return all.reduce((a, b) => (b.ceiling < a.ceiling ? b : a));
}

const cpuOf = (row: JsonObject): number | null => (typeof row['cpu_ms'] === 'number' ? row['cpu_ms'] : null);

describe(`${ID} frame_cost on a game whose step is over its ceiling because one logic item sorts 10,000 rows every step`, () => {
  it(`${ID} the first CPU row is the sorting item with its step's fuel, over the published step ceiling, and the rows' CPU times sum to the frame's mean CPU time within 5%`, (ctx) => {
    const bin = binOf('show-release');
    const [kinds] = runShow(bin, scenario(temp(), [], [{ call: 'deep_kinds', op: 'step_ceilings' }]), 'deep_kinds step_ceilings');
    const { cls, ceiling } = lowestCeiling(obj(kinds!['step_ceilings'], 'deep_kinds step_ceilings'));
    expect(ceiling * MARGIN, `the ${cls} class's ${RATE} Hz app ceiling (${ceiling}) leaves room under the fuel cap for a step clearly over it`).toBeLessThan(FUEL_CAP);

    const ev = temp();
    const D = DOC(5876);
    const document = sceneDoc(ev, {
      title: 'Sorting game',
      span: '4s',
      extra: { class: cls },
      logic: {
        clock: { program: clock(), params: { step_rate: RATE, writes: { n: { type: 'i32' } } } },
        sorter: { program: sorter(), params: { step_rate: RATE, budget: { fuel: FUEL_CAP }, writes: { first: { type: 'i32' }, last: { type: 'i32' } } } },
      },
    });
    const steps = Array.from({ length: STEPS }, (_, k) => k);
    const [shown, baked, read] = runShow(bin, scenario(ev, [D], [
      { call: 'deep_show', session: SESSION, doc: D, document, include: ['issues'] },
      { call: 'deep_query', session: SESSION, doc: D, what: 'logic', items: ['sorter'], steps },
      { call: 'deep_query', session: SESSION, doc: D, what: 'frame_cost', of: '0s', window: FRAMES },
    ]), 'the sorting game');
    expect(shown!['outcome'], `the sorting game is presented: ${show(shown)}`).toBe('presented');

    const bake = obj(obj(baked!['logic'], `the bake read: ${show(baked)}`)['sorter'], 'the bake read: sorter');
    expect(bake['trap'] ?? null, 'the sorter never traps').toBeNull();
    const records = arr(bake['steps'], 'the bake read: sorter.steps').map((s, i) => obj(s, `sorter.steps[${i}]`));
    expect(records.map((s) => s['step']), `the bake answers each of the window's ${STEPS} steps`).toEqual(steps);
    const [first, last] = sortedEnds();
    for (const s of records) {
      const arrays = obj(s['arrays'], `step ${String(s['step'])}: arrays`);
      expect([arrays['sorter.first'], arrays['sorter.last']], `step ${String(s['step'])}: the sorter's rows end sorted, smallest and largest row first and last`).toEqual([[first], [last]]);
    }
    const fuel = records.map((s) => int(s['fuel'], `step ${String(s['step'])}: fuel`));
    const stepFuel = fuel[0]!;
    expect(new Set(fuel), 'every step sorts the same 10,000 rows for the same fuel').toEqual(new Set([stepFuel]));
    expect(stepFuel, `a sorting step's fuel is over the ${cls} class's published ${RATE} Hz ceiling of ${ceiling} by a clear margin`).toBeGreaterThanOrEqual(ceiling * MARGIN);

    expect(read!['code'], `frame_cost answers, not refuses: ${show(read)}`).toBeUndefined();
    if (read!['verdict'] === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${show(read)}`);
    const rows = arr(read!['rows'], `frame_cost rows: ${show(read)}`).map((r, i) => obj(r, `rows[${i}]`));
    const cpuRows = rows.filter((r) => cpuOf(r) !== null);
    expect(cpuRows.length, `frame_cost has CPU rows: ${show(rows)}`).toBeGreaterThan(0);
    const top = cpuRows[0]!;
    expect({ kind: top['kind'], id: top['id'], fuel: top['fuel'] }, `the first CPU row is the sorter with its step's fuel: ${show(cpuRows.slice(0, 3))}`)
      .toEqual({ kind: 'logic', id: 'sorter', fuel: stepFuel });
    const cpu = obj(obj(read!['frame'], 'frame_cost frame')['cpu_ms'], 'frame_cost frame.cpu_ms');
    const mean = num(cpu['mean'], 'frame.cpu_ms.mean');
    expect(mean, 'the frame takes CPU time').toBeGreaterThan(0);
    const sum = cpuRows.reduce((a, r) => a + cpuOf(r)!, 0);
    expect(Math.abs(sum - mean), `the rows' CPU times (${sum} ms) sum to the frame's mean CPU time (${mean} ms) within 5%`).toBeLessThanOrEqual(0.05 * mean);
  }, TIMEOUT);
});
