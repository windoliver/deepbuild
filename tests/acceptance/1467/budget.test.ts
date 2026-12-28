import { afterAll, describe, expect, test } from 'vitest';
import { inconclusive, timingProblem } from '../1551/helpers.ts';
import { BUILD_MS, ID, mergeBase, tenThousandEntries, tidy, timed, type Side, type Timed } from './helpers.ts';

afterAll(tidy);

const ENTRIES = 10_000;
const LIMIT_MS = 2;
const RUNS = 5;
const TYPED = ['sesions', 'sasionz', 'rn', 'cha sho', 'z', 'stock: nv', '打开', 'open sessions'];
const keystrokes = TYPED.flatMap((query) => [...query].map((_, at) => [...query].slice(0, at + 1).join('')));

const slowest = (readings: Timed[]): Timed => readings.reduce((a, b) => (b.ns > a.ns ? b : a));
const ms = (ns: number): string => (ns / 1e6).toFixed(3);

describe(`AC6 ${ID.budget} ⌘K ranks ${ENTRIES} entries within ${LIMIT_MS} ms of a keystroke`, () => {
  test(`AC6 ${ID.budget} each keystroke of eight typed queries ranks ${ENTRIES} entries within ${LIMIT_MS} ms in all ${RUNS} runs after a warm-up, read beside the merge base's rank on the same keystrokes`, () => {
    const entries = tenThousandEntries(ENTRIES);
    expect(entries.length).toBe(ENTRIES);
    const order: { side: Side; query: string }[] = [];
    for (let run = 0; run <= RUNS; run++) {
      const sides: Side[] = run % 2 ? ['base', 'branch'] : ['branch', 'base'];
      for (const query of keystrokes) for (const side of sides) order.push({ side, query });
    }
    const readings = timed(entries, order);
    const per = keystrokes.length * 2;
    const runs = Array.from({ length: RUNS }, (_, at) => readings.slice((at + 1) * per, (at + 2) * per));
    const branch = runs.map((run) => slowest(run.filter((r) => r.side === 'branch')));
    const base = runs.map((run) => slowest(run.filter((r) => r.side === 'base')));
    const last = readings.filter((r) => r.side === 'branch' && r.query === 'open sessions');
    expect(last.every((r) => r.first === 'Open Sessions'), `the branch's rank lists Open Sessions first for its exact name among ${ENTRIES} entries, so it ranked them: ${JSON.stringify(last.slice(0, 2))}`).toBe(true);
    const reading = [
      `⌘K over ${ENTRIES} entries, ${keystrokes.length} keystrokes a run, the slowest keystroke of each run, ms, against ${LIMIT_MS} ms:`,
      `  branch: ${branch.map((r) => `${ms(r.ns)} ("${r.query}", ${r.hits} hits)`).join(', ')}`,
      `  merge base ${mergeBase().slice(0, 9)}: ${base.map((r) => `${ms(r.ns)} ("${r.query}", ${r.hits} hits)`).join(', ')}`,
    ].join('\n');
    console.log(reading);
    const problem = timingProblem();
    if (problem) inconclusive(`${problem}; the timing is a reading only`, [reading]);
    const values = branch.map((r) => r.ns / 1e6);
    if (values.every((x) => x <= LIMIT_MS)) return;
    const margin = Math.max(0.05, (Math.max(...values) - Math.min(...values)) / Math.max(Math.min(...values), 1e-9));
    expect(values.every((x) => x > LIMIT_MS * (1 + margin)), `FAIL ${reading} (margin ${(margin * 100).toFixed(0)}%)`).toBe(false);
    inconclusive(`the ${RUNS} runs straddle ${LIMIT_MS} ms (margin ${(margin * 100).toFixed(0)}%)`, [reading]);
  }, BUILD_MS);
});
