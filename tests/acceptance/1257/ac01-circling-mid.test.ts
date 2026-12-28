import { describe, expect, it } from 'vitest';
import { Script, TIMEOUT, atSeconds, criterion, followingOf, frameName, framesBetween, framesOf, gaps, none, presented, runShow, scenario, useShow, useTemp } from './helpers.ts';
import { circling, midRadiusPx, offCenterPx, radiusPx } from './fixtures.ts';

const CRITERION = "An entity moving at 12 m/s around a 50 m circle, followed at mid: over 30 s at 60 fps its drawn center stays within 2% of the view's height of the view's center after the first 2 s, and its bounding radius projects within 10% of the mid distance's size. A planted follow that reads the entity's pose a frame late is off center by more than 2% at 12 m/s and fails, naming the frame";
const AC = criterion(1, CRITERION);

const bin = useShow();
const temp = useTemp();
const FOLLOW_AT = atSeconds(0.5);
const SETTLED_AT = FOLLOW_AT + atSeconds(2);
const END_AT = FOLLOW_AT + atSeconds(30);

describe(`${AC} a 12 m/s entity on a 50 m circle followed at mid`, () => {
  it(`${AC} every 60 fps frame of 30 s after the first 2 s draws the entity within 2% of the view's height of the center, its bounding radius within 10% of the mid size, naming any frame that is not`, () => {
    const f = circling(1);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.follow('mid', FOLLOW_AT);
    const held = s.scope(FOLLOW_AT + atSeconds(1));
    const read = s.presented(END_AT + atSeconds(0.1));
    const r = runShow(bin(), scenario(temp(), f.id, f.size, s.calls), 'AC1 the circling truck followed at mid for 30 s');
    presented(r[shown], 'the circling truck');
    expect(followingOf(r[held], 'AC1 1 s into the follow'), 'state.following holds the truck at mid').toEqual({ entity: 'truck', distance: 'mid' });
    const frames = framesBetween(framesOf(r[read], 'AC1 the presented frames'), SETTLED_AT, END_AT);
    const failures = gaps(frames, SETTLED_AT, END_AT, 'AC1');
    const limit = 0.02 * f.size[1];
    for (const fr of frames) {
      const off = offCenterPx(fr, f.size);
      if (!(off <= limit)) failures.push(`${frameName(fr)}: the truck's drawn center is ${off.toFixed(2)} px from the view's center, more than 2% of the view's ${f.size[1]} px height (${limit.toFixed(2)} px)`);
      const want = midRadiusPx(fr.pose, f.size);
      const got = radiusPx(fr, f.size);
      if (!(Math.abs(got - want) <= 0.1 * want)) failures.push(`${frameName(fr)}: the truck's bounding radius projects to ${got.toFixed(2)} px, more than 10% from the mid distance's ${want.toFixed(2)} px`);
    }
    none(failures, 'AC1 the frames after the first 2 s of the follow');
  }, TIMEOUT);
});
