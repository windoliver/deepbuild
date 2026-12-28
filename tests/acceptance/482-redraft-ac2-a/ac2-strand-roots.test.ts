import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, framesOf, requireMetal, useBin, useDir } from '../526/gpu/helpers.ts';
import { head, TURN_DEGREES, TURN_SECONDS } from './head.ts';
import { AC2, ORDER, PLANTED, SEEKS, STRANDS, TIMES, hashFailures, hashOf, rootFailures, runGpu, shownFailures, turnCall } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const withHair = head({ hair: true });
const bald = head({ hair: false });
const captured = { capture: 'every', targets: ['final'] };

describe(`${AC2} strands rooted on a skinned head turning ${TURN_DEGREES}° in ${TURN_SECONDS} s`, () => {
  it(`${AC2} at 50 sampled times of the turn, from 0 s to 0.5 s, every strand root read from the item is on its own scalp triangle, as the clip skins it in f64, within 0.1 mm`, () => {
    requireMetal();
    const out = dir();
    const [played] = runGpu(gpu(), out, [turnCall(out, withHair, true, { frames: TIMES, capture: [], evaluate: [STRANDS] })]);
    const failures = rootFailures(framesOf(played!, 'the turn played'), withHair, 'the turn played');
    expect(failures, shownFailures(failures, 'strand roots off their triangles')).toEqual([]);
  }, TIMEOUT);

  it(`${AC2} the strands at each of the 50 times draw the same pixel hash sought in a scrambled order as played, and that hash differs from the head drawn without its strands`, () => {
    requireMetal();
    const out = dir();
    const [played, sought, plain] = runGpu(gpu(), out, [
      turnCall(out, withHair, true, { frames: TIMES, ...captured }),
      turnCall(out, withHair, true, { from: ORDER[0]!, frames: TIMES, seeks: SEEKS, ...captured }),
      turnCall(out, bald, false, { frames: TIMES, ...captured }),
    ]);
    const play = framesOf(played!, 'played'); const seek = framesOf(sought!, 'sought'); const without = framesOf(plain!, 'the head without strands');
    const unseen = Array.from({ length: TIMES }, (_, n) => n).flatMap((n) => {
      const h = hashOf(play, n, 'played');
      return h === hashOf(without, n, 'the head without strands') ? [`frame ${n}: the strands leave the pixel hash ${h} as the head without strands draws it`] : [];
    });
    expect(unseen, shownFailures(unseen, 'strands missing from the picture')).toEqual([]);
    const differ = hashFailures(play, seek);
    expect(differ, shownFailures(differ, 'sought against played')).toEqual([]);
  }, TIMEOUT);

  it(`${AC2} the planted program that roots each strand on the scalp as posed at the previous evaluated time puts roots off their triangles and draws a different pixel hash sought than played`, () => {
    requireMetal();
    const out = dir();
    const [played, sought] = runGpu(gpu(), out, [
      turnCall(out, withHair, true, { frames: TIMES, evaluate: [STRANDS], ...captured }),
      turnCall(out, withHair, true, { from: ORDER[0]!, frames: TIMES, seeks: SEEKS, ...captured }),
    ], PLANTED);
    const play = framesOf(played!, `played under ${PLANTED}`);
    failsNaming(rootFailures(play, withHair, `played under ${PLANTED}`), ['strand', 'off its triangle'], `${PLANTED}'s roots`);
    failsNaming(hashFailures(play, framesOf(sought!, `sought under ${PLANTED}`)), ['frame', 'sought'], `${PLANTED}'s pixel hash`);
  }, TIMEOUT);
});
