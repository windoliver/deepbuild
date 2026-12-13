import { describe, it } from 'vitest';
import {
  AC, BLURRED_GROUP, LOOK, PAGE, VIEW, accentCentroid, edgeWidthInU, failsNaming, fixed, liveCall, liveRows, none, pair, pan, requireMetal, runGpu, shownAt,
  upTo, useDeepGpu, useDir, within, writePayload, zoom, type Camera, type Centroid, type Planted, type Xy,
} from './helpers.ts';

const ID = AC[2];
const bin = useDeepGpu();
const dir = useDir();
const FRAMES = 8;
const DRAG_FRAME = 3;
const ZOOM_FRAME = 6;
const DRAG: Xy = [100, 0];
const POINTER: Xy = [200, 120];
const GROUP = 'group soft';
const AT_START: Camera = { pan: [0, 0], zoom: 1 };
const AFTER_ZOOM: Camera = { pan: [POINTER[0] - 2 * (POINTER[0] - DRAG[0]), POINTER[1] - 2 * (POINTER[1] - DRAG[1])], zoom: 2 };
const EDGE_ROWS_U: Xy = [110, 130];
const EDGE_SPAN_U: Xy = [80, 130];

function dragAndZoomOfGroupFailures(out: string, planted?: Planted): string[] {
  const doc = writePayload(out, 'blurred-group.json', BLURRED_GROUP);
  const call = liveCall(LOOK, [{ session: VIEW, doc, size: PAGE }], FRAMES, [pan(DRAG_FRAME, DRAG), zoom(ZOOM_FRAME, 2, POINTER)], { capture: upTo(FRAMES) });
  const [reply] = runGpu(bin(), out, [call], planted);
  const rows = liveRows(reply!, FRAMES, 'the live view of the blurred group');
  const before = shownAt(out, rows, DRAG_FRAME - 1, PAGE, 'before the drag');
  const dragged = shownAt(out, rows, DRAG_FRAME, PAGE, 'after the drag');
  const zoomed = shownAt(out, rows, ZOOM_FRAME, PAGE, 'after the zoom');
  const [c0, c1, c2] = [before, dragged, zoomed].map(accentCentroid) as [Centroid, Centroid, Centroid];
  const edgeBefore = edgeWidthInU(before, AT_START, EDGE_ROWS_U, EDGE_SPAN_U);
  const failures: string[] = [];
  if (c0.area === 0) failures.push(`BLOCKED: frame ${DRAG_FRAME - 1} shows none of the blurred group's pixels`);
  else if (!(edgeBefore >= 3)) failures.push(`BLOCKED: frame ${DRAG_FRAME - 1}: the blurred group's left edge is ${fixed(edgeBefore)} u wide, 10% to 90%, under 3, so its blur didn't run and the frame isn't the compositor's`);
  if (failures.length) return failures;
  if (c1.area === 0) failures.push(`${GROUP}, frame ${DRAG_FRAME}, after the 100 px drag: none of its pixels show in the read-back frame`);
  if (c2.area === 0) failures.push(`${GROUP}, frame ${ZOOM_FRAME}, after the 2× zoom at the pointer (${POINTER.join(', ')}): none of its pixels show in the read-back frame`);
  if (failures.length) return failures;
  const moved: Xy = [c1.x - c0.x, c1.y - c0.y];
  const off: Xy = [c2.x - (2 * c1.x - POINTER[0]), c2.y - (2 * c1.y - POINTER[1])];
  const edgeZoomed = edgeWidthInU(zoomed, AFTER_ZOOM, EDGE_ROWS_U, EDGE_SPAN_U);
  console.log(`${ID}${planted ? ` (${planted})` : ''}: group moved ${pair(moved)}, point under the pointer off ${pair(off)} device px; blurred edge ${fixed(edgeBefore)} u wide at zoom 1, ${fixed(edgeZoomed)} u at zoom 2`);
  if (!within(moved, DRAG, 0.5)) {
    failures.push(`${GROUP}, frame ${DRAG_FRAME}, after the 100 px drag: its pixels moved ${pair(moved)} device px in the read-back frame, not (100, 0) ± 0.5`);
  }
  if (!within(off, [0, 0], 0.5)) {
    failures.push(`${GROUP}, frame ${ZOOM_FRAME}, after the 2× zoom at the pointer (${POINTER.join(', ')}): the point under the pointer moved ${pair(off)} device px in the read-back frame, more than 0.5`);
  }
  if (Number.isNaN(edgeZoomed)) {
    failures.push(`${GROUP}, frame ${ZOOM_FRAME}, after the 2× zoom: no blurred left edge on rows ${EDGE_ROWS_U.join(' to ')} u where the latched pose puts it in the read-back frame`);
  } else if (!(Math.abs(edgeZoomed - edgeBefore) <= 1)) {
    failures.push(`${GROUP}, frame ${ZOOM_FRAME}, after the 2× zoom: its blurred left edge is ${fixed(edgeZoomed)} u wide, 10% to 90%, against ${fixed(edgeBefore)} u before the zoom, more than 1 u apart, so its blur didn't keep its radius in u`);
  }
  return failures;
}

describe(`${ID} a flat view whose marks hold a blended group with a blur draws the camera a drag and a zoom moved`, () => {
  it(`${ID} a 100 px drag moves the blended group's blurred pixels by 100 ± 0.5 device px, a 2× zoom keeps the point under the pointer within 0.5 px, and the blur keeps its radius in u`, () => {
    requireMetal();
    none(dragAndZoomOfGroupFailures(dir()), 'the blurred group in the read-back frames follows the latched camera');
  });

  it(`${ID} planted offsets_marks_not_group_bounds, a compositor that offsets the marks and not the group's bounds, fails naming the group`, () => {
    requireMetal();
    failsNaming(dragAndZoomOfGroupFailures(dir(), 'offsets_marks_not_group_bounds'), `${GROUP}, frame `, 'planted offsets_marks_not_group_bounds');
  });
});
