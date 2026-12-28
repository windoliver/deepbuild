import { describe, expect, it } from 'vitest';
import { PERIOD, Script, TIMEOUT, atSeconds, criterion, dist, followingOf, frameName, framesBetween, framesOf, gaps, none, presented, runShow, scenario, useShow, useTemp, type Frame } from './helpers.ts';
import { DISTANCE, EASE, circling, springStep } from './fixtures.ts';

const CRITERION = "Switching mid to close eases the distance over 0.55 s with no frame-to-frame jump of more than the spring's step allows, and under reduced motion the switch lands in one frame";
const AC = criterion(3, CRITERION);

const bin = useShow();
const temp = useTemp();
const FOLLOW_AT = atSeconds(0.5);
const SWITCH_AT = atSeconds(4);
const END_AT = SWITCH_AT + atSeconds(1.5);
const SETTLED = 0.02;
const CHANGE = DISTANCE.mid - DISTANCE.close;
const reach = (f: Frame): number => dist(f.pose.position, f.pose.target);

function switched(n: number, reducedMotion: boolean): { frames: Frame[]; held: ReturnType<typeof followingOf> } {
  const f = circling(n);
  const s = new Script();
  const shown = s.present(f.id, f.document);
  s.follow('mid', FOLLOW_AT);
  s.follow('close', SWITCH_AT);
  const scope = s.scope(SWITCH_AT + atSeconds(0.2));
  const read = s.presented(END_AT + atSeconds(0.1));
  const what = `AC3 the follow switched from mid to close${reducedMotion ? ' under reduced motion' : ''}`;
  const r = runShow(bin(), scenario(temp(), f.id, f.size, s.calls, { reducedMotion }), what);
  presented(r[shown], 'the circling truck');
  const frames = framesBetween(framesOf(r[read], `${what}: the presented frames`), SWITCH_AT - atSeconds(0.5), END_AT);
  none(gaps(frames, SWITCH_AT - atSeconds(0.5), END_AT, what), `${what}: every frame is presented`);
  return { frames, held: followingOf(r[scope], `${what}: 0.2 s after the switch`) };
}

describe(`${AC} switching the follow from mid to close`, () => {
  it(`${AC} the distance eases from mid to close over 0.55 s and no frame-to-frame change is larger than the spring's step, naming the frame`, () => {
    const { frames, held } = switched(3, false);
    expect(held, 'state.following holds the truck at close after the switch').toEqual({ entity: 'truck', distance: 'close' });
    const failures: string[] = [];
    const before = frames.filter((f) => f.t < SWITCH_AT);
    for (const f of before) if (Math.abs(reach(f) - DISTANCE.mid) > 0.01 * DISTANCE.mid) failures.push(`${frameName(f)}: before the switch the camera is ${reach(f).toFixed(4)} m from its target, want mid's ${DISTANCE.mid.toFixed(4)} m`);
    const after = frames.filter((f) => f.t >= SWITCH_AT);
    const left = (f: Frame): number => (reach(f) - DISTANCE.close) / CHANGE;
    const first = after[0];
    if (first && left(first) < 0.9) failures.push(`${frameName(first)}: the first frame after the switch is already ${(100 * (1 - left(first))).toFixed(1)}% of the way to close, a jump, not an ease`);
    const midway = after.find((f) => f.t >= SWITCH_AT + atSeconds(EASE / 2));
    if (midway && !(left(midway) > SETTLED && left(midway) < 1 - SETTLED)) failures.push(`${frameName(midway)}: halfway through the 0.55 s ease the camera is ${reach(midway).toFixed(4)} m from its target, not on its way between ${DISTANCE.mid.toFixed(4)} m and ${DISTANCE.close.toFixed(4)} m`);
    for (const f of after.filter((x) => x.t >= SWITCH_AT + atSeconds(EASE) + PERIOD)) if (!(Math.abs(left(f)) <= SETTLED)) failures.push(`${frameName(f)}: 0.55 s after the switch the camera is ${reach(f).toFixed(4)} m from its target, more than 2% of the change from close's ${DISTANCE.close.toFixed(4)} m`);
    const step = springStep(CHANGE, 1 / 60, SETTLED) + 1e-6;
    for (let k = 1; k < frames.length; k++) {
      const jump = Math.abs(reach(frames[k]!) - reach(frames[k - 1]!));
      if (jump > step) failures.push(`${frameName(frames[k]!)}: the distance changes by ${jump.toFixed(5)} m from the frame before, more than the spring's step of ${step.toFixed(5)} m`);
    }
    none(failures, 'AC3 the distance through the switch');
  }, TIMEOUT);

  it(`${AC} under reduced motion the switch from mid to close lands in the first frame after it`, () => {
    const { frames, held } = switched(4, true);
    expect(held, 'state.following holds the truck at close after the switch under reduced motion').toEqual({ entity: 'truck', distance: 'close' });
    const failures: string[] = [];
    const after = frames.filter((f) => f.t >= SWITCH_AT);
    expect(after.length, 'frames are presented after the switch').toBeGreaterThan(0);
    for (const f of after) if (Math.abs(reach(f) - DISTANCE.close) > 1e-4) failures.push(`${frameName(f)}: under reduced motion the camera is ${reach(f).toFixed(5)} m from its target after the switch, want close's ${DISTANCE.close.toFixed(5)} m from the first frame on`);
    none(failures, 'AC3 the switch under reduced motion');
  }, TIMEOUT);
});
