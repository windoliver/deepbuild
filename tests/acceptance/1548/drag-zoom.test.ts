import { describe, it } from 'vitest';
import {
  AC, MARK, PAGE, VIEW, accentCentroid, cameraOf, cameraText, failsNaming, fixed, liveCall, liveRows, none, pan, requireMetal, runGpu, sameCamera,
  shownAt, upTo, useDeepGpu, useDir, writePayload, zoom, type Camera, type Planted, type Xy,
} from './helpers.ts';

const ID = AC[1];
const bin = useDeepGpu();
const dir = useDir();
const FRAMES = 8;
const DRAG_FRAME = 3;
const ZOOM_FRAME = 6;
const DRAG: Xy = [100, 0];
const POINTER: Xy = [200, 120];
const AFTER_DRAG: Camera = { pan: [100, 0], zoom: 1 };
const AFTER_ZOOM: Camera = { pan: [POINTER[0] - 2 * (POINTER[0] - 100), POINTER[1] - 2 * POINTER[1]], zoom: 2 };

function dragAndZoomFailures(out: string, planted?: Planted): string[] {
  const doc = writePayload(out, 'mark.json', MARK);
  const call = liveCall([{ session: VIEW, doc, size: PAGE }], FRAMES, [pan(DRAG_FRAME, DRAG), zoom(ZOOM_FRAME, 2, POINTER)], { capture: upTo(FRAMES) });
  const [reply] = runGpu(bin(), out, [call], planted);
  const rows = liveRows(reply!, FRAMES, 'the live view of the known mark');
  const failures: string[] = [];
  for (const [k, want] of [[DRAG_FRAME, AFTER_DRAG], [ZOOM_FRAME, AFTER_ZOOM]] as const) {
    const got = cameraOf(rows.get(k)!, `frame ${k}`);
    if (!sameCamera(got, want)) failures.push(`frame ${k} reports camera ${cameraText(got)}, not the latched ${cameraText(want)}`);
  }
  const before = accentCentroid(shownAt(out, rows, DRAG_FRAME - 1, PAGE, 'before the drag'));
  const dragged = accentCentroid(shownAt(out, rows, DRAG_FRAME, PAGE, 'after the drag'));
  const zoomed = accentCentroid(shownAt(out, rows, ZOOM_FRAME, PAGE, 'after the zoom'));
  for (const [k, c] of [[DRAG_FRAME - 1, before], [DRAG_FRAME, dragged], [ZOOM_FRAME, zoomed]] as const) {
    if (c.area === 0) failures.push(`BLOCKED: frame ${k} shows no mark`);
  }
  if (failures.some((f) => f.startsWith('BLOCKED'))) return failures;
  const moved: Xy = [dragged.x - before.x, dragged.y - before.y];
  if (Math.abs(moved[0] - DRAG[0]) > 0.5 || Math.abs(moved[1] - DRAG[1]) > 0.5) {
    failures.push(`frame ${DRAG_FRAME}, after the 100 px drag: the mark moved (${fixed(moved[0])}, ${fixed(moved[1])}) device px in the read-back frame, not (100, 0) ± 0.5`);
  }
  const off: Xy = [zoomed.x - (2 * dragged.x - POINTER[0]), zoomed.y - (2 * dragged.y - POINTER[1])];
  if (Math.abs(off[0]) > 0.5 || Math.abs(off[1]) > 0.5) {
    failures.push(`frame ${ZOOM_FRAME}, after the 2× zoom at the pointer (${POINTER.join(', ')}): the point under the pointer moved (${fixed(off[0])}, ${fixed(off[1])}) device px in the read-back frame, more than 0.5`);
  }
  return failures;
}

describe(`${ID} a flat view draws the camera a drag and a zoom moved`, () => {
  it(`${ID} a 100 px drag moves the known mark by 100 ± 0.5 device px and a 2× zoom keeps the point under the pointer within 0.5 px`, () => {
    requireMetal();
    none(dragAndZoomFailures(dir()), 'the read-back frames follow the latched camera');
  });

  it(`${ID} planted draws_old_camera, which reports the camera and draws the old one, fails naming frame 3`, () => {
    requireMetal();
    failsNaming(dragAndZoomFailures(dir(), 'draws_old_camera'), `frame ${DRAG_FRAME}, after the 100 px drag`, 'planted draws_old_camera');
  });
});
