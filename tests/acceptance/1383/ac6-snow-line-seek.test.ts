import { describe, expect, it } from 'vitest';
import { AC, FPS, TIMEOUT, blankness, checkerAsset, finalOf, fixtureDoc, frameAt, framesOf, hashOf, none, requireMetal, runGpu, useGpu, useOut, view3d, writeJson } from './helpers.ts';

const gpu = useGpu();
const out = useOut();
const SIZE: [number, number] = [320, 180];
const LAST = 40;
const SOUGHT = [0, 20, 10, 30, 3, 39, 15, 33];

describe(`${AC[6]} a snow line falling 300 m over 10 s, sought and played`, () => {
  it(`${AC[6]} every sought frame of the falling snow line has the played frame's pixel hash, and the line moves`, () => {
    requireMetal();
    const dir = out();
    const assets = checkerAsset(dir);
    const doc = writeJson(dir, 'snow', fixtureDoc({ shot: 'snow', size: SIZE }));
    const [played] = runGpu(gpu(), dir, [view3d({ doc, size: SIZE, frames: LAST + 1, capture: [0, 20, LAST], assets })]);
    const seeks = [LAST, ...SOUGHT].slice(0, -1).map((after, i) => ({ after, to: SOUGHT[i]! }));
    const [sought] = runGpu(gpu(), dir, [view3d({ doc, size: SIZE, from: LAST, frames: SOUGHT.length + 1, seeks, assets })]);
    const play = framesOf(played!, 'the snow line played');
    const seek = framesOf(sought!, 'the snow line sought');
    expect(seek.map((f) => f['frame']), 'the sought call draws frame 40, then each frame it seeks to, in order').toEqual([LAST, ...SOUGHT]);

    const moving: string[] = [];
    for (const n of [0, 20, LAST]) {
      const why = blankness(finalOf(dir, frameAt(play, n, 'the snow line played'), 'the snow line played'));
      if (why) moving.push(`played frame ${n} is blank by #1399's guard: ${why}`);
    }
    const [h0, h20, h40] = [0, 20, LAST].map((n) => hashOf(frameAt(play, n, 'the snow line played'), 'the snow line played'));
    if (h0 === h20 || h20 === h40 || h0 === h40) moving.push(`the played frames at 0 s, 5 s and 10 s don't all differ (${h0}, ${h20}, ${h40}): the snow line doesn't move`);
    none(moving, 'the snow line is drawn and falls');

    const failures: string[] = [];
    for (const f of seek) {
      const n = f['frame'] as number;
      const p = hashOf(frameAt(play, n, 'the snow line played'), 'the snow line played');
      const s = hashOf(f, 'the snow line sought');
      if (s !== p) failures.push(`frame ${n} (${(n / FPS).toFixed(2)} s): sought ${s}, played ${p}`);
    }
    console.log(`${AC[6]}: ${seek.length} sought frames against the played ones, ${failures.length} differ`);
    none(failures, 'seeking and playing the snow line match by pixel hash');
  }, TIMEOUT);
});
