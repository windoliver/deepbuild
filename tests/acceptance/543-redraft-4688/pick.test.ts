import { describe, expect, it } from 'vitest';
import { COLS, PANEL, ROWS, cellPx, rowsDoc } from './fixtures.ts';
import { DOC, Script, TEST_MS, appendedOf, binOf, judged, mean, none, prebuild, presented, runTimed, scenario, seeded, timingOf, useTemp, type Reading } from './helpers.ts';

prebuild(['deep-show', true]);
const temp = useTemp();

const D = DOC(2);
const CLICKS = 200;
const LIMIT_NS = 100_000;

function cells(): [number, number][] {
  const rand = seeded(543_002);
  return Array.from({ length: CLICKS }, () => [Math.floor(COLS * rand()), Math.floor(ROWS * rand())]);
}

function oneRun(bin: string, what: string): Reading {
  const evidence = temp();
  const s = new Script();
  s.present(D, rowsDoc(evidence));
  const picked = cells();
  const clicks = picked.map(([cx, cy]) => s.click(cellPx(cx, cy), 15));
  const run = runTimed(bin, scenario(evidence, D, PANEL, s.calls), what);
  presented(run.replies[0]!, `${what}: the set of ${COLS * ROWS} rows`);
  const failures: string[] = [];
  const ns: number[] = [];
  clicks.forEach(([down, up], k) => {
    const entries = [...appendedOf(run.replies[down]!), ...appendedOf(run.replies[up]!)].filter((e) => e['control'] === 'place');
    if (!entries.length) failures.push(`the click on cell (${picked[k]!.join(', ')}) writes no pick entry of place`);
    ns.push(timingOf(run.replies[down]!, 'pick_ns', `${what}: click ${k + 1}'s press`), timingOf(run.replies[up]!, 'pick_ns', `${what}: click ${k + 1}'s release`));
  });
  none(failures, `${what}: each click on a row picks it`);
  return { ns: mean(ns), run };
}

describe('#543.f5ff3dd2 a pick on a set of 10,000 rows', () => {
  it('#543.f5ff3dd2 a pick on a set of 10,000 rows takes under 0.1 ms, judged on five runs after warm-up', (ctx) => {
    const bin = binOf('deep-show', true);
    oneRun(bin, 'the warm-up run');
    const readings = [1, 2, 3, 4, 5].map((k) => oneRun(bin, `run ${k} of ${CLICKS} clicks on the rows`));
    expect(readings.every((r) => Number.isFinite(r.ns) && r.ns > 0), 'each run reads a time per pick').toBe(true);
    judged(ctx, `a pick on ${COLS * ROWS} rows, the mean of ${2 * CLICKS} pointer events a run`, LIMIT_NS, readings);
  }, TEST_MS); // deadline: six deep-show runs of 200 clicks; this only turns a hang into a failure
});
