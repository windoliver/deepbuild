import { describe, expect, it } from 'vitest';
import {
  AC, KEY, LIST, failsNaming, firstDifference, floorDoc, floorStamps, layerOf, requireGpu, run, stampRows, useBin, useOut, view3dCall, view3dFrames, writeJson,
  type JsonObject, type Planted, type Stamp,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SIDE = 2048;
const BEHIND = 8;
const LATE_STEP = 300;
const ARRIVES = LATE_STEP + 4;
const END = 400;
const REMOVED: Stamp = { step: LATE_STEP, seat: 1, team: 1, tone: 0.9, pos: [1, 0.125, 1], radius: 0.5, shape: 0 };

function rollbackProblems(planted?: Planted): string[] {
  const dir = out();
  const rest = floorStamps(200, END, 2, 551).filter((s) => s.step !== LATE_STEP);
  const predicted = writeJson(dir, 'predicted.json', floorDoc('predicted-263', [...rest, REMOVED], 8));
  const straight = writeJson(dir, 'straight.json', floorDoc('straight-263', rest, 8));
  const late: JsonObject = { arrives: ARRIVES, step: LATE_STEP, occurrences: { [LIST]: stampRows(rest) } };
  const match = (more: JsonObject = {}): JsonObject => ({ seats: 2, behind: BEHIND, ...more });
  const calls = [
    view3dCall({ doc: predicted, fps: 60, frames: END + 1, match: match({ late: [late] }), capture: [END], read: [KEY] }),
    view3dCall({ doc: straight, fps: 60, frames: END + 1, match: match(), capture: [END], read: [KEY] }),
    view3dCall({ doc: predicted, fps: 60, frames: END + 1, match: match(), capture: [END], read: [KEY] }),
  ];
  const [rolled, straightRun, kept] = run(bin(), dir, calls, planted).map((r, i) => {
    const what = ['the match after the rollback', 'the straight run', 'the match that confirmed the stamp'][i]!;
    const f = view3dFrames(r, what).find((x) => x.frame === END);
    expect(f, `${what} drew step ${END}`).toBeDefined();
    return layerOf(dir, f!, what);
  });
  expect(kept!.hash, `the stamp at step ${LATE_STEP} changes the layer when it is confirmed`).not.toBe(straightRun!.hash);
  return rolled!.hash === straightRun!.hash ? [] : [`the late entry removed the stamp at step ${LATE_STEP}, past confirmed, and the layer after the rollback differs from the straight run's: ${firstDifference(rolled!, straightRun!, SIDE)}`];
}

describe(`${AC[3]} a rollback leaves the layer as a straight run's`, () => {
  it(`${AC[3]} in a two-seat match a late entry removes a stamp from a step past confirmed, and the layer after the rollback equals the straight run's by hash`, () => {
    requireGpu();
    expect(rollbackProblems()).toEqual([]);
  }, 3_600_000);

  it(`${AC[3]} a planted layer that folded the unconfirmed stamp (--planted paint_folds_unconfirmed) keeps it and fails, naming the step`, () => {
    requireGpu();
    failsNaming(rollbackProblems('paint_folds_unconfirmed'), [`at step ${LATE_STEP}`], 'the planted paint_folds_unconfirmed');
  }, 3_600_000);
});
