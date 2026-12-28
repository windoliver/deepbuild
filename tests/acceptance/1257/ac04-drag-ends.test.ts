import { describe, expect, it } from 'vitest';
import { Script, TIMEOUT, atSeconds, criterion, dist, fmt, followingOf, frameName, framesBetween, framesOf, none, poseOf, at, presented, runShow, scenario, useShow, useTemp, type JsonObject, type Pose, type V2 } from './helpers.ts';
import { circling } from './fixtures.ts';

const CRITERION = "A scripted drag at 5 s ends the follow: every pose after it equals the orbit's for the same drag";
const AC = criterion(4, CRITERION);

const bin = useShow();
const temp = useTemp();
const FOLLOW_AT = atSeconds(0.5);
const DRAG_AT = atSeconds(5);
const DRAG_SPAN = atSeconds(0.25);
const END_AT = atSeconds(8);
const FROM: V2 = [480, 270];
const BY: V2 = [60, -20];
const BOUND = 1e-6;

function dragged(n: number, follow: boolean, camera?: Pose): { r: JsonObject[]; read: number; before: number; after: number } {
  const f = circling(n, camera ? { camera: { target: camera.target, azimuth: camera.azimuth!, elevation: camera.elevation!, distance: camera.distance! } } : {});
  const s = new Script();
  const shown = s.present(f.id, f.document);
  if (follow) s.follow('mid', FOLLOW_AT);
  const before = s.scope(DRAG_AT - 1);
  s.drag(FROM, BY, DRAG_AT, DRAG_SPAN);
  const after = s.scope(DRAG_AT + DRAG_SPAN + atSeconds(0.1));
  const read = s.presented(END_AT + atSeconds(0.1));
  const r = runShow(bin(), scenario(temp(), f.id, f.size, s.calls), `AC4 the drag at 5 s ${follow ? 'during the follow' : 'on the orbit camera left where the follow was'}`);
  presented(r[shown], 'the circling truck');
  return { r, read, before, after };
}

describe(`${AC} a drag at 5 s during the follow`, () => {
  it(`${AC} the drag ends the follow, and every pose after it equals the orbit camera's under the same drag from the same pose, naming the frame`, () => {
    const followed = dragged(5, true);
    expect(followingOf(followed.r[followed.after], 'AC4 after the drag'), 'state.following is null after the drag').toBeNull();
    const frames = framesOf(followed.r[followed.read], 'AC4 the followed run\'s frames');
    const start = poseOf(at(followed.r[followed.before], 'state', 'camera'), 'AC4 state.camera just before the drag');
    expect(start.azimuth !== null && start.elevation !== null && start.distance !== null, `AC4 the camera just before the drag gives the orbit's azimuth, elevation and distance: ${JSON.stringify(start)}`).toBe(true);
    expect(followingOf(followed.r[followed.before], 'AC4 just before the drag'), 'state.following holds the truck at mid just before the drag').toEqual({ entity: 'truck', distance: 'mid' });

    const orbit = dragged(6, false, start);
    const plain = new Map(framesOf(orbit.r[orbit.read], 'AC4 the orbit run\'s frames').map((f) => [f.vsync, f]));
    const after = framesBetween(frames, DRAG_AT + DRAG_SPAN, END_AT);
    expect(after.length, 'AC4 frames are presented after the drag').toBeGreaterThan(100);
    const failures: string[] = [];
    for (const f of after) {
      const o = plain.get(f.vsync);
      if (!o) { failures.push(`${frameName(f)}: the orbit run presents no frame at this vsync`); continue; }
      const dp = dist(f.pose.position, o.pose.position);
      const dt = dist(f.pose.target, o.pose.target);
      if (dp > BOUND || dt > BOUND) failures.push(`${frameName(f)}: after the drag the camera is at ${fmt(f.pose.position)} looking at ${fmt(f.pose.target)}, the orbit's at ${fmt(o.pose.position)} looking at ${fmt(o.pose.target)} (${dp.toExponential(2)} m, ${dt.toExponential(2)} m apart)`);
    }
    none(failures, 'AC4 every pose after the drag against the orbit\'s for the same drag');
  }, TIMEOUT);
});
