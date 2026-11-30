import { describe, expect, it } from 'vitest';
import {
  AC, angle, around, document, expectClean, fl, line, none, play, ramp, rampAt, rebuildFailures, rebuildJudgeFailsItsPlants, rect, useRender,
  type JsonObject,
} from './helpers.ts';

const bins = useRender();
const MOVE: [number, number][] = [[0, 0], [1, 100]];
const SLIDE: [number, number][] = [[0, 0], [1, 20]];
const SECONDS = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const movedIn = (keys: [number, number][]): boolean[] => SECONDS.map((s, k) => k === 0 || rampAt(keys, s) !== rampAt(keys, SECONDS[k - 1]!));
const TARGET_MOVED = movedIn(MOVE);
const ANNOTATIONS = ['brace', 'frame-box', 'mark'] as const;

const stillAndMoving = (): JsonObject => document('still-and-moving', 'Targets that move for a second, then stay', [960, 540], [
  rect('a', 'a1', [100, 100, 80, 40]),
  rect('b', 'a2', [220, 160, 60, 90]),
  line('line-a', 'a3', [250, 400], [480, 400]),
  line('line-b', 'a4', [375, 400 + 75 * Math.sqrt(3)], [525, 400 - 75 * Math.sqrt(3)]),
  line('dot', 'a5', [800, 60], [804, 60]),
  around('brace', 'a6', { target: ['a', 'b'], shape: 'brace' }),
  around('frame-box', 'a7', { target: ['a', 'b'], shape: 'box', gap: 8, radius: 6 }),
  angle('mark', 'a8', { a: 'line-a', b: 'line-b' }),
], {
  channels: {
    'b-x': ramp('items/b/at/pos/0', MOVE),
    'line-b-x': ramp('items/line-b/at/pos/0', SLIDE),
    'dot-x': ramp('items/dot/at/pos/0', [[0, 0], [2, 100]]),
  },
});

describe(`${AC[5]} annotations rebuild only in frames where a target moves`, () => {
  it(`${AC[5]} a brace, a box and an angle mark rebuild only in frames where a target moves, so a still frame gains no work; one that rebuilds every frame fails, naming the item`, () => {
    rebuildJudgeFailsItsPlants();
    expect(TARGET_MOVED, 'the fixture\'s targets move in frames 1 to 4 and stay from frame 5 on, while a dot beside them keeps moving').toEqual([true, true, true, true, true, false, false, false, false]);
    expect(movedIn(SLIDE), 'the fixture\'s line slides in the frames where its rect moves').toEqual(TARGET_MOVED);
    const doc = stillAndMoving();
    expectClean(bins.debug(), [doc], bins.dir());
    const failures: string[] = [];
    for (const id of ANNOTATIONS) {
      const frames = play(bins.debug(), bins.dir(), doc, id, SECONDS.map(fl));
      frames.forEach((f, k) => expect(f.outline.some((s) => s.points.length > 1), `${id} draws an outline in frame ${k}`).toBe(true));
      failures.push(...rebuildFailures(frames, TARGET_MOVED, id));
    }
    none(failures, 'each annotation is rebuilt in the frames where a target of its moved, and in no other');
  });
});
