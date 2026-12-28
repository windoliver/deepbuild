import { describe, expect, it } from 'vitest';
import { CONTROL, LONG_ROWS, padDoc, withEcho } from './fixtures.ts';
import {
  DOC, Script, TIMEOUT, appendedOf, entryText, failsNaming, focusOf, graphemes, logicOf, none, once, prebuild, presented, runShow, scenario, trackOf,
  useTemp, type JsonObject, type LogicRun, type Planted, type Track,
} from './helpers.ts';

const AC4 = 'AC4 #2300.f3f5dce9';
prebuild();
const temp = useTemp();
const D = DOC(4);
const RATES: number[] = [30, 60, 144];
const STEPS = 660;
const HOLD_MS = 100;

interface Played { track: Track; entries: JsonObject[]; logic: LogicRun }
function play(ev: string, doc: JsonObject, hz: number, planted?: Planted): Played {
  const s = new Script();
  s.present(D, doc);
  const tab = s.key('Tab');
  const presses = [s.pad('south'), s.pad('right', HOLD_MS), s.pad('south'), s.pad('start')];
  const track = s.track(D);
  const logic = s.logic(D, STEPS);
  const r = runShow(scenario(ev, D, s.calls, { hz, ...(planted ? { planted } : {}) }), `AC4 the recorded pad presses at ${hz} frames a second`);
  presented(r[0]!, 'the initials fixture');
  expect(focusOf(r[tab]!, 'after Tab'), 'the fixture: Tab focuses the text control').toBe(CONTROL);
  return { track: trackOf(r[track]!, `the track at ${hz} fps`), entries: presses.flat().flatMap((i) => appendedOf(r[i]!, `input ${i}`)), logic: logicOf(r[logic]!, `the logic run at ${hz} fps`) };
}

function rates(planted?: Planted): { failures: string[]; runs: Map<number, Played>; doc: JsonObject } {
  const ev = temp();
  const doc = padDoc('initials-rates', { control: { rows: LONG_ROWS }, echo: withEcho(ev) });
  const runs = new Map(RATES.map((hz) => [hz, play(ev, doc, hz, planted)]));
  const listed = new Set(LONG_ROWS.flatMap(graphemes));
  const out: string[] = [];
  for (const [hz, run] of runs) {
    const mine = run.track.entries.filter((e) => e['control'] === CONTROL);
    if (mine.length !== 1 || run.entries.length !== 1) out.push(`at ${hz} fps the presses write ${run.entries.length} entries and the track holds ${mine.length} of ${CONTROL}, not one`);
    else if (typeof mine[0]!['value'] !== 'string' || !listed.has(mine[0]!['value'])) out.push(`at ${hz} fps the entry ${entryText(mine[0]!)} is not one grapheme the rows list`);
  }
  const base = runs.get(60)!;
  const baseEntry = base.track.entries.find((e) => e['control'] === CONTROL);
  for (const hz of [30, 144]) {
    const run = runs.get(hz)!;
    const entry = run.track.entries.find((e) => e['control'] === CONTROL);
    const same = entry !== undefined && baseEntry !== undefined && entry['value'] === baseEntry['value'] && entry['t'] === baseEntry['t'];
    if (!same) out.push(`the entry differs at ${hz} fps: ${entry ? entryText(entry) : 'none'}, against ${baseEntry ? entryText(baseEntry) : 'none'} at 60 fps`);
    if (run.track.hash !== base.track.hash) out.push(`the track hash at ${hz} fps, ${run.track.hash}, differs from 60 fps's, ${base.track.hash}`);
  }
  return { failures: out, runs, doc };
}
const honest = once(() => rates());

describe(`${AC4} the grid's entries don't depend on the frame rate`, () => {
  it(`${AC4} the same recorded pad presses give the same entry and the same track hash at 30, 60 and 144 frames a second`, () => {
    none(honest().failures, 'the pad presses at three frame rates');
  }, TIMEOUT);

  it(`${AC4} the recorded track replayed with no pad reaches the same full-state hash`, () => {
    const { failures, runs, doc } = honest();
    const ev = temp();
    withEcho(ev);
    const out = [...failures];
    const played = runs.get(60)!;
    const s = new Script();
    s.present(D, doc);
    const logic = s.logic(D, STEPS, played.track.entries);
    const replay = logicOf(runShow(scenario(ev, D, s.calls, { hz: 60 }), 'AC4 the recorded track replayed with no pad')[logic]!, 'the replay');
    if (played.logic.deep.length === 0) out.push('the run at 60 fps reports no full-state hash (checkpoints[].deep_hash)');
    if (JSON.stringify(replay.deep) !== JSON.stringify(played.logic.deep)) out.push(`the replay's full-state hashes ${JSON.stringify(replay.deep)} differ from the run's ${JSON.stringify(played.logic.deep)}`);
    const parted = played.logic.steps.find((st, i) => replay.steps[i]?.hash !== st.hash);
    if (parted || replay.steps.length !== played.logic.steps.length) out.push(`the replay's step hashes part from the run's at step ${parted?.step ?? replay.steps.length}`);
    for (const hz of [30, 144]) if (JSON.stringify(runs.get(hz)!.logic.deep) !== JSON.stringify(played.logic.deep)) out.push(`the full-state hashes at ${hz} fps differ from 60 fps's`);
    none(out, 'the replay with no pad');
  }, TIMEOUT);

  it(`${AC4} a planted grid that moves its focus once a frame while a direction is held lands on another cell at 144 frames a second and fails, naming the entry`, () => {
    failsNaming(rates('pad_moves_each_frame').failures, [/entry/, /144 fps/, /initials/], 'the planted pad_moves_each_frame');
  }, TIMEOUT);
});
