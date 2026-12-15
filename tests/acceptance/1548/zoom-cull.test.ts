import { describe, it } from 'vitest';
import {
  AC, BOARD_SIZE, VIEW, benchBoard, boardMark, cameraOf, cameraText, failsNaming, liveCall, liveRows, none, num, pan, requireMetal, runGpu, sameCamera,
  useDeepGpu, useDir, writePayload, zoom, type Camera, type Planted, type Xy,
} from './helpers.ts';

const ID = AC[3];
const bin = useDeepGpu();
const dir = useDir();
const ITEMS = 10_000;
const FRAMES = 6;
const ZOOM_FRAME = 2;
const POINTER: Xy = [BOARD_SIZE[0] / 2, BOARD_SIZE[1] / 2];
const STEP: Xy = [5, 3];
const GROUND = 1;

const cameraAt = (k: number): Camera => ({
  pan: [POINTER[0] - 8 * POINTER[0] + STEP[0] * (k - ZOOM_FRAME), POINTER[1] - 8 * POINTER[1] + STEP[1] * (k - ZOOM_FRAME)],
  zoom: 8,
});

function marksMeeting(c: Camera, marginPx: number, inclusive: boolean): number {
  const m = marginPx / c.zoom;
  const l = -c.pan[0] / c.zoom - m; const r = (BOARD_SIZE[0] - c.pan[0]) / c.zoom + m;
  const t = -c.pan[1] / c.zoom - m; const b = (BOARD_SIZE[1] - c.pan[1]) / c.zoom + m;
  let n = 0;
  for (let i = 0; i < ITEMS; i++) {
    const k = boardMark(i);
    const meets = inclusive
      ? k.x <= r && k.x + k.w >= l && k.y <= b && k.y + k.h >= t
      : k.x < r && k.x + k.w > l && k.y < b && k.y + k.h > t;
    if (meets) n += 1;
  }
  return n;
}

function cullFailures(out: string, planted?: Planted): string[] {
  const doc = writePayload(out, 'board.json', benchBoard(ITEMS));
  const events = [zoom(ZOOM_FRAME, 8, POINTER), ...Array.from({ length: FRAMES - ZOOM_FRAME }, (_, i) => pan(ZOOM_FRAME + 1 + i, STEP))];
  const [reply] = runGpu(bin(), out, [liveCall([{ session: VIEW, doc, size: BOARD_SIZE }], FRAMES, events)], planted);
  const rows = liveRows(reply!, FRAMES, `the ${ITEMS}-mark board at 8×`);
  const failures: string[] = [];
  for (let k = ZOOM_FRAME; k <= FRAMES; k++) {
    const row = rows.get(k)!;
    const want = cameraAt(k);
    const got = cameraOf(row, `frame ${k}`);
    if (!sameCamera(got, want)) { failures.push(`frame ${k} at 8× reports camera ${cameraText(got)}, not ${cameraText(want)}`); continue; }
    if (row['drawn'] !== true) { failures.push(`frame ${k} at 8× drew nothing`); continue; }
    const margin = num(row['margin'], `frame ${k}: margin`);
    const encoded = num(row['encoded'], `frame ${k}: encoded`);
    const bound = marksMeeting(want, margin, true) + GROUND;
    const inView = marksMeeting(want, 0, false);
    if (bound >= ITEMS + GROUND) failures.push(`BLOCKED: frame ${k}'s view and its margin of ${margin} px meet every mark on the board, so it proves no culling`);
    else if (encoded > bound) failures.push(`frame ${k} at 8× encoded ${encoded} marks, more than the ${bound} meeting the view and its margin of ${margin} px`);
    if (encoded < inView) failures.push(`frame ${k} at 8× encoded ${encoded} marks, fewer than the ${inView} meeting the view: it doesn't draw what's in view`);
  }
  return failures;
}

describe(`${ID} a zoom culls to the view and a margin`, () => {
  it(`${ID} at 8× on the 10,000-mark board each frame encodes at most the marks meeting the view and its margin`, () => {
    requireMetal();
    none(cullFailures(dir()), 'every frame at 8× encodes only the marks meeting the view and its margin');
  });

  it(`${ID} planted culls_nothing fails naming the count it encoded`, () => {
    requireMetal();
    failsNaming(cullFailures(dir(), 'culls_nothing'), /encoded \d+ marks, more than the \d+ meeting the view and its margin/, 'planted culls_nothing');
  });
});
