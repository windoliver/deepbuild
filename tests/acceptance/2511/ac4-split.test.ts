import { describe, expect, it } from 'vitest';
import {
  DRAW_LIMIT, STAGE, VIEW_CODES, blank, differing, frameAt, framesOf, none, pasted, picture, ramp, rectFailures, requireGpu, runGpu, stageDoc, stageFrom, stageRect,
  useBins, useDir, view3d, viewOverlay, writeJson,
} from './helpers.ts';

const AC4 = 'AC4 #2511.5277379a';
const bin = useBins();
const dir = useDir();
const SIDES = [{ id: 'left', camera: 'left-cam', anchor: 'w' }, { id: 'right', camera: 'right-cam', anchor: 'e' }] as const;

describe(`${AC4} two view overlays on opposite edges`, () => {
  it(`${AC4} two overlay.view@1 anchored to the west and the east edge at half the frame's width each draw their own camera's render in their rect`, () => {
    const rects = SIDES.map((s) => stageRect(STAGE.half, s.anchor));
    const [west, east] = [rects[0]!, rects[1]!];
    expect([west[0], west[0] + west[2], east[0] + east[2]], 'the fixture: the two rects are the left and the right half of the safe frame').toEqual([STAGE.safe, east[0], STAGE.size[0] - STAGE.safe]);
    const [one, other] = [ramp(west[2], west[3], 0), ramp(west[2], west[3], 2)];
    const throughOneCamera = pasted(pasted(blank(STAGE.size[0], STAGE.size[1], [0, 0, 0]), one, west), one, east);
    expect(rectFailures(throughOneCamera, other, east, 'two views drawn through one camera').failures.length, 'the judge fails a rect that holds the other view\'s camera').toBeGreaterThan(0);
    expect(rectFailures(throughOneCamera, one, west, 'a view in its rect').failures, 'the judge passes a rect that holds its own camera\'s render').toEqual([]);

    requireGpu();
    const out = dir();
    const views = Object.fromEntries(SIDES.map((s) => [s.id, viewOverlay(s.camera, { size: [...STAGE.half], anchor: s.anchor })]));
    const sampled = { fps: STAGE.fps, frames: Math.max(...STAGE.sampled) + 1, capture: [...STAGE.sampled] };
    const replies = runGpu(bin('deep-gpu'), out, [
      view3d({ doc: writeJson(out, 'split', stageDoc(views)), size: STAGE.size, ...sampled }),
      ...SIDES.map((s, k) => view3d({ doc: writeJson(out, `from-${s.camera}`, stageFrom(s.camera)), size: [rects[k]![2], rects[k]![3]], ...sampled })),
    ]);
    const split = framesOf(replies[0]!, 'the split screen');
    const alone = SIDES.map((s, k) => framesOf(replies[k + 1]!, `the stage from ${s.camera}`));
    const failures: string[] = [];
    for (const n of STAGE.sampled) {
      const frame = picture(out, frameAt(split, n, 'the split screen'), `the split screen at frame ${n}`);
      const renders = SIDES.map((s, k) => picture(out, frameAt(alone[k]!, n, `from ${s.camera}`), `the stage from ${s.camera} at frame ${n}`));
      const apart = differing(renders[0]!, renders[1]!, 3);
      expect(apart, `the fixture: at frame ${n} the two cameras' renders differ over a fifth of the rect`).toBeGreaterThan(0.2 * west[2] * west[3]);
      SIDES.forEach((s, k) => {
        const read = rectFailures(frame, renders[k]!, rects[k]!, `frame ${n} (t = ${n / STAGE.fps} s): the view ${s.id}, anchored ${s.anchor}, from ${s.camera}`);
        failures.push(...read.failures);
        if (read.judged < 50_000) failures.push(`frame ${n}: the rect of ${s.id} holds only ${read.judged} judged pixels`);
      });
    }
    none(failures, `each view's rect equals its camera's own render within ${VIEW_CODES} code value`);
  }, DRAW_LIMIT);
});
