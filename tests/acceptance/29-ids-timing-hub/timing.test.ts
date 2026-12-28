// #29, acceptance criterion 11 (README): a timing check that fails under load and then passes alone is PASS, both runs in
// the record and the first marked under load with the machine's load; one that also fails alone starts up to two more
// runs (#28): every run failing is FAIL, a pass among them INCONCLUSIVE, every run's output in the record. Driven
// through a running hub (deep-hook stops, the hub's gate runner, the record read back over the hub's socket).
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, said } from '../29/h-d.ts';
import { CORES, LOADED, counted, handle, shownRuns, timingClaim, type Seen } from './h-timing.ts';

afterAll(cleanup);

const ID = '#29.d5d1744c';
const MIN = 60_000;

/** The first run: failed, set aside under load with the machine's load, and counted neither way; no other run marked. */
function firstUnderLoad(s: Seen): void {
  const [first] = s.runs;
  expect(first, `${ID}: the timing check must run on the claim's snapshot: ${shownRuns(s)}`).toBeDefined();
  expect(s.finished.get(handle(first!))?.data.outcome, `${ID}: the first run, under load, fails: ${shownRuns(s)}`).toBe('failed');
  const marks = s.underLoad.filter((u) => u.data.run === handle(first!));
  expect(marks.length, `${ID}: the first run, which failed while other sessions loaded the machine past its ${CORES} cores, is marked under load in the record (run.under_load): ${s.underLoad.map(said).join('; ') || 'none'}`).toBe(1);
  const m = marks[0]!.data;
  expect(m.under_load, `${ID}: the mark says under load: ${said(marks[0])}`).toBe(true);
  expect(m.load, `${ID}: the mark carries the machine's load: ${said(marks[0])}`).toBe(LOADED.load);
  expect(m.cores, `${ID}: the mark carries the machine's core count: ${said(marks[0])}`).toBe(CORES);
  expect(m.idle, `${ID}: the mark carries the idle cores over the run: ${said(marks[0])}`).toBe(LOADED.idle);
  const others = s.underLoad.filter((u) => u.data.run !== handle(first!));
  expect(others.map(said), `${ID}: only the run under load is marked; the runs alone are not`).toEqual([]);
  expect(counted(s.verdict), `${ID}: the run under load counts neither way: ${said(s.verdict)}`).not.toContain(handle(first!));
}

/** The rerun is alone: it starts only once the machine is no longer loaded. */
function rerunAlone(s: Seen): void {
  const second = s.runs[1];
  expect(second, `${ID}: the failure under load is rerun: ${shownRuns(s)}`).toBeDefined();
  expect(second!.ts, `${ID}: the rerun runs alone, so it starts only once the other sessions' load is gone (at ${s.quietAt}): ${shownRuns(s)}`).toBeGreaterThanOrEqual(s.quietAt);
}

/** Every run's output is in the record, run n's being run n's. */
function outputs(s: Seen): void {
  s.runs.forEach((r, i) => {
    const out = s.outputs.get(handle(r)) ?? '';
    const ended = s.finished.get(handle(r))?.data.outcome;
    expect(out, `${ID}: run ${i + 1} (${handle(r)}, ${ended}) keeps its output in the record: ${JSON.stringify(out.slice(0, 300))}`).toContain(`timing run ${i + 1}: ${ended === 'passed' ? 'pass' : 'fail'}`);
  });
}

describe(`${ID} a timing check under load is rerun alone, and the runs alone decide as any check's runs do`, () => {
  it(`${ID} fails under load, then passes alone: PASS, with both runs in the record and the first marked under load with the machine's load`, async () => {
    const s = await timingClaim(['f', 'p']);
    firstUnderLoad(s);
    rerunAlone(s);
    expect(s.runs.length, `${ID}: both runs are in the record, and the pass alone ends them: ${shownRuns(s)}`).toBe(2);
    expect(s.finished.get(handle(s.runs[1]!))?.data.outcome, `${ID}: the run alone passes: ${shownRuns(s)}`).toBe('passed');
    expect(s.verdict?.data.outcome, `${ID}: the run under load counts neither way, so the pass alone decides: ${said(s.verdict)}`).toBe('PASS');
    expect(counted(s.verdict), `${ID}: the verdict counts the run alone only: ${said(s.verdict)}`).toEqual([handle(s.runs[1]!)]);
    outputs(s);
  }, 5 * MIN);

  it(`${ID} fails under load and fails alone, then fails both more runs: FAIL, with every run's output in the record`, async () => {
    const s = await timingClaim(['f', 'f', 'f', 'f', 'p']);
    firstUnderLoad(s);
    rerunAlone(s);
    expect(s.runs.length, `${ID}: the failure alone starts up to two more runs, so four runs are in the record (one under load, three alone), and no fifth: ${shownRuns(s)}`).toBe(4);
    expect(s.runs.slice(1).map((r) => s.finished.get(handle(r))?.data.outcome), `${ID}: every run alone fails: ${shownRuns(s)}`).toEqual(['failed', 'failed', 'failed']);
    expect(s.verdict?.data.outcome, `${ID}: every run alone failed, so the check is FAIL: ${said(s.verdict)}`).toBe('FAIL');
    expect([...counted(s.verdict)].sort(), `${ID}: the three runs alone are counted, the run under load is not: ${said(s.verdict)}`).toEqual(s.runs.slice(1).map(handle).sort());
    outputs(s);
  }, 5 * MIN);

  it(`${ID} fails under load and fails alone, then a pass among the more runs ends them: INCONCLUSIVE, with every run's output in the record`, async () => {
    const s = await timingClaim(['f', 'f', 'p', 'f']);
    firstUnderLoad(s);
    rerunAlone(s);
    expect(s.runs.length, `${ID}: the failure alone starts more runs and the pass among them ends them, so three runs are in the record and no fourth: ${shownRuns(s)}`).toBe(3);
    expect(s.runs.slice(1).map((r) => s.finished.get(handle(r))?.data.outcome), `${ID}: the run alone fails and the next passes: ${shownRuns(s)}`).toEqual(['failed', 'passed']);
    expect(s.verdict?.data.outcome, `${ID}: a pass and a fail on the change are INCONCLUSIVE: ${said(s.verdict)}`).toBe('INCONCLUSIVE');
    expect([...counted(s.verdict)].sort(), `${ID}: the runs alone are counted, the run under load is not: ${said(s.verdict)}`).toEqual(s.runs.slice(1).map(handle).sort());
    outputs(s);
  }, 5 * MIN);
});
