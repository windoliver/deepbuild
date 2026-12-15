import { describe, expect, it } from 'vitest';
import { COLS, PANEL, ROWS, rowId, rowsDoc } from './fixtures.ts';
import { DOC, Script, TEST_MS, binOf, isObject, judged, mean, none, prebuild, presented, runTimed, scenario, show, timingOf, useTemp, type JsonObject, type Reading } from './helpers.ts';

prebuild(['deep-show', true]);
const temp = useTemp();

const D = DOC(3);
const MOVES = 1000;
const LIMIT_NS = 50_000;

const focusOf = (reply: JsonObject): string | null => {
  const state = reply['state'];
  return isObject(state) && typeof state['focus'] === 'string' ? state['focus'] : null;
};

function oneRun(bin: string, what: string): Reading {
  const evidence = temp();
  const s = new Script();
  s.present(D, rowsDoc(evidence));
  const tab = s.key('Tab', 100, false);
  const keys = Array.from({ length: MOVES }, (_, k) => s.key(k % 2 ? 'ArrowLeft' : 'ArrowRight', 10));
  const run = runTimed(bin, scenario(evidence, D, PANEL, s.calls), what);
  presented(run.replies[0]!, `${what}: the set of ${COLS * ROWS} rows`);
  const failures: string[] = [];
  if (focusOf(run.replies[tab]!) !== rowId(0, 0)) failures.push(`Tab focuses ${show(focusOf(run.replies[tab]!))}, not the first row ${rowId(0, 0)}: ${show(run.replies[tab], 600)}`);
  const ns = keys.map((i, k) => {
    const want = k % 2 ? rowId(0, 0) : rowId(1, 0);
    const got = focusOf(run.replies[i]!);
    if (got !== want) failures.push(`move ${k + 1} (${k % 2 ? 'Left' : 'Right'}) focuses ${show(got)}, not ${want}`);
    return timingOf(run.replies[i]!, 'focus_ns', `${what}: move ${k + 1}`);
  });
  none(failures.slice(0, 10), `${what}: each arrow moves the focus one row`);
  return { ns: mean(ns), run };
}

describe('#543.f5ff3dd2 a focus move on a set of 10,000 rows', () => {
  it('#543.f5ff3dd2 a focus move takes under 0.05 ms, judged on five runs after warm-up', (ctx) => {
    const bin = binOf('deep-show', true);
    oneRun(bin, 'the warm-up run');
    const readings = [1, 2, 3, 4, 5].map((k) => oneRun(bin, `run ${k} of ${MOVES} focus moves`));
    expect(readings.every((r) => Number.isFinite(r.ns) && r.ns > 0), 'each run reads a time per focus move').toBe(true);
    judged(ctx, `a focus move over ${COLS * ROWS} rows, the mean of ${MOVES} moves a run`, LIMIT_NS, readings);
  }, TEST_MS); // deadline: six deep-show runs of 1,000 keys; this only turns a hang into a failure
});
