import { describe, it } from 'vitest';
import {
  AC, PAGE, THREE_KINDS, differingByItem, failsNaming, holdsInk, liveCall, liveRows, none, pan, requireMetal, runGpu, shownAt, upTo, useDeepGpu, useDir,
  writePayload, type Box, type Planted, type Xy,
} from './helpers.ts';

const ID = AC[4];
const bin = useDeepGpu();
const dir = useDir();
const FRAMES = 7;
const ODD: Xy = [37, 23];
const STEPS: readonly Xy[] = [[12.5, 7.5], [12.25, 7.75], [12.25, 7.75]];
const PAGE_BOXES: readonly Box[] = [
  { id: 'wash', x0: 60, y0: 40, x1: 220, y1: 130 },
  { id: 'title', x0: 250, y0: 50, x1: 410, y1: 78 },
  { id: 'arc', x0: 40, y0: 162.5, x1: 340, y1: 200 },
];
const AT_POSE: readonly Box[] = PAGE_BOXES.map((b) => ({ id: b.id, x0: b.x0 + ODD[0] - 3, y0: b.y0 + ODD[1] - 3, x1: b.x1 + ODD[0] + 3, y1: b.y1 + ODD[1] + 3 }));

function settledPanFailures(out: string, planted?: Planted): string[] {
  const doc = writePayload(out, 'three-kinds.json', THREE_KINDS);
  const events = [...STEPS.map((by, i) => pan(2 + i, by, 'panned')), pan(1, ODD, 'fresh')];
  const call = liveCall([{ session: 'panned', doc, size: PAGE }, { session: 'fresh', doc, size: PAGE }], FRAMES, events, { capture: upTo(FRAMES) });
  const [reply] = runGpu(bin(), out, [call], planted);
  const panned = liveRows(reply!, FRAMES, 'the view panned in three steps', 'panned');
  const fresh = liveRows(reply!, FRAMES, 'the view opened at the pose', 'fresh');
  const start = shownAt(out, panned, 1, PAGE, 'the panned view before its pan');
  const settled = shownAt(out, panned, FRAMES, PAGE, 'the panned view settled');
  const fromScratch = shownAt(out, fresh, FRAMES, PAGE, 'the fresh render at the pose');
  const failures: string[] = [];
  if (fromScratch.blank) failures.push('BLOCKED: the fresh render at the pose is blank');
  for (const box of AT_POSE) if (!holdsInk(fromScratch, box)) failures.push(`BLOCKED: item ${box.id} isn't in view in the fresh render at the pose`);
  if (settled.hash === start.hash) failures.push(`frame ${FRAMES}, settled at pan (${ODD.join(', ')}), shows the picture from before the pan: the view didn't move`);
  if (settled.hash !== fromScratch.hash) {
    for (const [id, d] of differingByItem(settled, fromScratch, AT_POSE)) {
      failures.push(`frame ${FRAMES}, settled at pan (${ODD.join(', ')}), isn't byte-equal to a fresh render at that pose: ${d.count} px differ on item ${id}, first at (${d.first.join(', ')})`);
    }
  }
  return failures;
}

describe(`${ID} a settled pan at an odd pixel offset is the fresh render at its pose`, () => {
  it(`${ID} a pan settled at (37, 23) px is byte-equal to a fresh render at that pose with a stroke, a glyph run and a gradient in view`, () => {
    requireMetal();
    none(settledPanFailures(dir()), 'the settled pan is byte-equal to the fresh render');
  });

  it(`${ID} planted reuses_moved_raster fails at the stroke's edge, naming item arc`, () => {
    requireMetal();
    failsNaming(settledPanFailures(dir(), 'reuses_moved_raster'), 'px differ on item arc', 'planted reuses_moved_raster');
  });
});
