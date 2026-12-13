import { describe, it } from 'vitest';
import {
  AC, MARK, PAGE, PAPER_LOOK, VIEW, accentCentroid, failsNaming, fixed, grainShift, liveCall, liveRows, none, pair, pan, requireMetal, runGpu, shownAt,
  upTo, useDeepGpu, useDir, within, writePayload, zoom, type Centroid, type Planted, type Rect, type Xy,
} from './helpers.ts';

const ID = AC[1];
const bin = useDeepGpu();
const dir = useDir();
const FRAMES = 8;
const DRAG_FRAME = 3;
const ZOOM_FRAME = 6;
const DRAG: Xy = [100, 0];
const POINTER: Xy = [200, 120];
const AROUND_MARK: Rect = { x0: 90, y0: 90, x1: 170, y1: 170 };
const GRAIN_SEARCH: Rect = { x0: -20, y0: -20, x1: 120, y1: 20 };

function dragAndZoomOnPaperFailures(out: string, planted?: Planted): string[] {
  const doc = writePayload(out, 'mark.json', MARK);
  const call = liveCall(PAPER_LOOK, [{ session: VIEW, doc, size: PAGE }], FRAMES, [pan(DRAG_FRAME, DRAG), zoom(ZOOM_FRAME, 2, POINTER)], { capture: upTo(FRAMES) });
  const [reply] = runGpu(bin(), out, [call], planted);
  const rows = liveRows(reply!, FRAMES, 'the live view of the known mark on paper');
  const before = shownAt(out, rows, DRAG_FRAME - 1, PAGE, 'before the drag');
  const dragged = shownAt(out, rows, DRAG_FRAME, PAGE, 'after the drag');
  const zoomed = shownAt(out, rows, ZOOM_FRAME, PAGE, 'after the zoom');
  const grain = grainShift(before, dragged, AROUND_MARK, GRAIN_SEARCH);
  const [c0, c1, c2] = [before, dragged, zoomed].map(accentCentroid) as [Centroid, Centroid, Centroid];
  const failures: string[] = [];
  if (grain.contrast < 2) failures.push(`BLOCKED: frame ${DRAG_FRAME - 1} shows no paper grain around the mark (grey spread ${fixed(grain.contrast)} codes), so the look's paper didn't draw and the frame isn't the compositor's`);
  if (c0.area === 0) failures.push(`BLOCKED: frame ${DRAG_FRAME - 1} shows no mark`);
  if (failures.length) return failures;
  if (c1.area === 0) failures.push(`frame ${DRAG_FRAME}, after the 100 px drag: the read-back frame shows no mark`);
  if (c2.area === 0) failures.push(`frame ${ZOOM_FRAME}, after the 2× zoom at the pointer (${POINTER.join(', ')}): the read-back frame shows no mark`);
  if (failures.length) return failures;
  const moved: Xy = [c1.x - c0.x, c1.y - c0.y];
  const off: Xy = [c2.x - (2 * c1.x - POINTER[0]), c2.y - (2 * c1.y - POINTER[1])];
  console.log(`${ID}${planted ? ` (${planted})` : ''}: mark moved ${pair(moved)}, grain moved ${pair([grain.x, grain.y])} (grey spread ${fixed(grain.contrast)}), point under the pointer off ${pair(off)} device px`);
  if (!within(moved, DRAG, 0.5)) {
    failures.push(`frame ${DRAG_FRAME}, after the 100 px drag: the mark moved ${pair(moved)} device px in the read-back frame, not (100, 0) ± 0.5`);
  }
  if (!within([grain.x, grain.y], DRAG, 0.5)) {
    failures.push(`frame ${DRAG_FRAME}, after the 100 px drag: the paper's grain under the mark moved ${pair([grain.x, grain.y])} device px in the read-back frame, not (100, 0) ± 0.5`);
  }
  if (!within(off, [0, 0], 0.5)) {
    failures.push(`frame ${ZOOM_FRAME}, after the 2× zoom at the pointer (${POINTER.join(', ')}): the point under the pointer moved ${pair(off)} device px in the read-back frame, more than 0.5`);
  }
  return failures;
}

describe(`${ID} a flat view with a drawn look draws the camera a drag and a zoom moved`, () => {
  it(`${ID} on paper a 100 px drag moves the known mark and the paper's grain under it by 100 ± 0.5 device px and a 2× zoom keeps the point under the pointer within 0.5 px`, () => {
    requireMetal();
    none(dragAndZoomOnPaperFailures(dir()), 'the read-back frames on paper follow the latched camera');
  });

  it(`${ID} planted composes_old_camera, a compositor that draws at the old camera, fails naming frame 3`, () => {
    requireMetal();
    failsNaming(dragAndZoomOnPaperFailures(dir(), 'composes_old_camera'), `frame ${DRAG_FRAME}, after the 100 px drag`, 'planted composes_old_camera');
  });
});
