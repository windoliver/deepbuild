import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DRAW_LIMIT, MASK_EDGE_PX, RECESS, RECESS_CAM, at, blank, contentShows, depthOf, depthOfPlane, fmt, framesOf, none, paintQuad, picture, planeDepthFailures,
  quadArea, recessAt, recessDoc, requireGpu, roleRgb, runGpu, useBins, view3d, windowMaskFailures, writeJson, type Pixels, type RecessShape,
} from './helpers.ts';

const AC1 = 'AC1 #2511.36148636';
const bin = useBins();
const SIZE = RECESS_CAM.size;
const SHAPES: RecessShape[] = Array.from({ length: RECESS.frames }, (_, n) => recessAt(n));
const when = (n: number): string => `frame ${n} (t = ${fmt(SHAPES[n]!.seconds, 3)} s, turned ${fmt(SHAPES[n]!.yaw, 1)}°)`;

interface Drawn { final: Pixels; depth: Float32Array }
let kept = '';
let turn: Drawn[] | undefined;
afterAll(() => { if (kept) rmSync(kept, { recursive: true, force: true }); });
function theTurn(): Drawn[] {
  if (turn) return turn;
  requireGpu();
  kept ||= mkdtempSync(join(tmpdir(), 'deep-2511-turn-'));
  const [reply] = runGpu(bin('deep-gpu'), kept, [view3d({ doc: writeJson(kept, 'recessed', recessDoc()), size: SIZE, fps: RECESS.fps, frames: RECESS.frames, capture: 'every', targets: ['final', 'depth'] })]);
  const frames = framesOf(reply!, 'the recessed screen');
  expect(frames.map((f) => f.frame), 'the recessed screen: one frame per frame of the turn').toEqual(SHAPES.map((_, n) => n));
  turn = frames.map((f) => ({ final: picture(kept, f, when(f.frame)), depth: depthOf(kept, f, SIZE, when(f.frame)) }));
  return turn;
}

function theTurnMovesTheWindow(): void {
  const [first, last] = [SHAPES[0]!, SHAPES[SHAPES.length - 1]!];
  const moved = Math.max(...first.window.map((p, k) => Math.hypot(p[0] - last.window[k]![0], p[1] - last.window[k]![1])));
  expect(moved, 'the fixture: the turn moves a corner of the window at the recess depth by over 10 px').toBeGreaterThan(10);
  for (const [n, s] of SHAPES.entries()) {
    const apart = Math.max(...s.window.map((p, k) => Math.hypot(p[0] - s.flush[k]![0], p[1] - s.flush[k]![1])));
    expect(apart, `the fixture: at ${when(n)} the window at the recess depth lies over 4 px from the same window on the face`).toBeGreaterThan(4);
    expect(quadArea(s.window), `the fixture: at ${when(n)} the window covers thousands of pixels`).toBeGreaterThan(20_000);
  }
}

describe(`${AC1} a recessed inset in a display face, through a turn of the part`, () => {
  it(`${AC1} the content lies on the plane at the recess depth, behind the face, in every frame of the turn`, () => {
    theTurnMovesTheWindow();
    const flat = SHAPES[0]!;
    const onTheFace = planeDepthFailures(depthOfPlane(SIZE, RECESS_CAM, flat.face), SIZE, RECESS_CAM, flat.window, flat.floor, [flat.face], 'content drawn on the face');
    expect(onTheFace.failures.length, 'the judge fails a depth target that holds the face where the window at the recess depth is asked').toBeGreaterThan(0);
    const failures: string[] = [];
    theTurn().forEach((d, n) => {
      const s = SHAPES[n]!;
      const read = planeDepthFailures(d.depth, SIZE, RECESS_CAM, s.window, s.floor, [s.face], `${when(n)}: the window's content, ${RECESS.depth} m behind the face`);
      failures.push(...read.failures);
      if (read.judged < 2000 || read.told < 0.9 * read.judged) failures.push(`${when(n)}: the fixture tells the plane at the recess depth from the face at only ${read.told} of ${read.judged} pixels`);
    });
    none(failures, 'the content at the recess depth through the turn');
  }, DRAW_LIMIT);

  it(`${AC1} the content stays masked to its window at the recess depth in every frame of the turn`, () => {
    theTurnMovesTheWindow();
    const flush = blank(SIZE[0], SIZE[1], [255, 255, 255]);
    paintQuad(flush, SHAPES[0]!.flush, roleRgb('glow'));
    expect(windowMaskFailures(flush, SHAPES[0]!.window, contentShows, 'content drawn on the face').failures.length, 'the judge fails content laid on the face where the window at the recess depth is asked').toBeGreaterThan(0);
    const failures: string[] = [];
    theTurn().forEach((d, n) => failures.push(...windowMaskFailures(d.final, SHAPES[n]!.window, contentShows, when(n)).failures));
    none(failures, `the content masked to its window, within ${MASK_EDGE_PX} px, through the turn`);
  }, DRAW_LIMIT);

  it(`${AC1} the four bezel walls draw from the window at the recess depth out to the opening in the face in every frame of the turn`, () => {
    theTurnMovesTheWindow();
    const flat = SHAPES[0]!;
    for (const [what, plane] of [['a face with no cut', flat.face], ['a window with no walls', flat.floor]] as const) {
      const planted = depthOfPlane(SIZE, RECESS_CAM, plane);
      const caught = flat.walls.filter((w) => planeDepthFailures(planted, SIZE, RECESS_CAM, w.quad, w.plane, [flat.face, flat.floor], what).failures.length > 0);
      expect(caught.map((w) => w.name), `the judge fails ${what} at every wall`).toEqual(flat.walls.map((w) => w.name));
    }
    const failures: string[] = [];
    theTurn().forEach((d, n) => {
      const s = SHAPES[n]!;
      for (const w of s.walls) {
        if (!w.faces) { failures.push(`${when(n)}: the fixture turns the ${w.name} wall away from the camera`); continue; }
        const read = planeDepthFailures(d.depth, SIZE, RECESS_CAM, w.quad, w.plane, [s.face, s.floor], `${when(n)}: the ${w.name} bezel wall, from the window's edge to ${RECESS.bezel} m outside it on the face, corners ${w.quad.map((p) => at(p, 0)).join(' ')}`);
        failures.push(...read.failures);
        if (read.judged < 500 || read.told < 0.5 * read.judged) failures.push(`${when(n)}: the fixture tells the ${w.name} wall from the face and from the window's plane at only ${read.told} of ${read.judged} pixels`);
      }
    });
    none(failures, 'the bezel walls through the turn');
  }, DRAW_LIMIT);
});
