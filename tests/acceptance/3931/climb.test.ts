import { describe, it } from 'vitest';
import {
  AC1, failsNaming, none, rungsDrawnOtherThan, runStillShowpiece, said, useDir, useTestMeterBuild,
  type BatteryReading, type Charge, type Live,
} from './helpers.ts';

const bin = useTestMeterBuild();
const dir = useDir();

const UNDER_LIMIT: Charge[] = [{ from: 1, gpu_ms: 7 }];
const LOW = 60;
const BACK = 200;
const BATTERY_FRAMES = 360;

const lowThenHealthy: BatteryReading[] = [
  { frame: 1, percent: 80, state: 'discharging' },
  { frame: LOW, percent: 25, state: 'discharging' },
  { frame: BACK, percent: 80, state: 'discharging' },
];
const lowThenMains: BatteryReading[] = [
  { frame: 1, percent: 80, state: 'discharging' },
  { frame: LOW, percent: 25, state: 'discharging' },
  { frame: BACK, percent: 25, state: 'charging' },
];

function batteryClimbProblems(l: Live, back: string): string[] {
  const [down, up, ...rest] = l.changes;
  if (!down || down.frame !== LOW || down.from !== 'base' || down.to !== 'effects_off' || down.reason !== 'battery') {
    return [`at frame ${LOW} the 25% discharging reading should step base → effects_off for the battery; the first change is ${down ? said(down) : 'missing'}`];
  }
  if (!up) return [`after the battery read ${back} at frame ${BACK} it never climbed back from effects_off with its view unchanged`];
  const out: string[] = [];
  if (up.frame < BACK + 119) out.push(`it climbed at frame ${up.frame}, before 120 clean frames after the battery read ${back} at frame ${BACK}: ${said(up)}`);
  else if (up.frame > BACK + 121 || up.from !== 'effects_off' || up.to !== 'base' || up.reason !== 'headroom') out.push(`120 clean frames after the battery read ${back} at frame ${BACK} it should climb effects_off → base for headroom; it moved ${said(up)}`);
  for (const c of rest) out.push(`an unexpected change, ${said(c)}`);
  out.push(...rungsDrawnOtherThan(l, down.effective, up.effective - 1, 'effects_off', 'after the battery step and before the climb'));
  out.push(...rungsDrawnOtherThan(l, up.effective, BATTERY_FRAMES, 'base', 'after the climb'));
  return out;
}

const HEALTH_CHARGES: Charge[] = [{ from: 1, to: 100, gpu_ms: 7 }, { from: 101, to: 130, gpu_ms: 12 }, { from: 131, gpu_ms: 7 }];
const PLUGGED = 250;
const MOVE = 450;
const HEALTH_FRAMES = 600;
const healthyThenMains: BatteryReading[] = [
  { frame: 1, percent: 80, state: 'discharging' },
  { frame: PLUGGED, percent: 80, state: 'charging' },
];

function healthHoldProblems(l: Live): string[] {
  const [down, again, ...rest] = l.changes;
  if (!down || down.frame < 130 || down.frame > 131 || down.from !== 'base' || down.to !== 'effects_off' || down.reason !== 'frame_health') {
    return [`30 frames over the limit (101–130) should step base → effects_off for frame health; the first change is ${down ? said(down) : 'missing'}`];
  }
  if (!again) return [`after the camera moved at frame ${MOVE} it never climbed again`];
  const out: string[] = [];
  if (again.frame < MOVE) out.push(`it climbed again at frame ${again.frame} with its view unchanged after the frame-health drop: ${said(again)}`);
  else if (again.frame < MOVE + 119 || again.frame > MOVE + 121 || again.from !== 'effects_off' || again.to !== 'base' || again.reason !== 'headroom') out.push(`120 clean frames after the camera moved at frame ${MOVE} it should climb effects_off → base for headroom; it moved ${said(again)}`);
  for (const c of rest) out.push(`an unexpected change, ${said(c)}`);
  const held = again.frame >= MOVE ? again.effective - 1 : MOVE;
  out.push(...rungsDrawnOtherThan(l, down.effective, held, 'effects_off', 'with its view unchanged after the frame-health drop'));
  if (again.frame >= MOVE) out.push(...rungsDrawnOtherThan(l, again.effective, HEALTH_FRAMES, 'base', 'after the climb'));
  return out;
}

function healthRun(planted?: 'reclimbs_without_view_change'): Live {
  return runStillShowpiece(bin(), dir(), {
    frames: HEALTH_FRAMES, charges: HEALTH_CHARGES, battery: healthyThenMains,
    events: [{ frame: MOVE, camera: { session: 's', azimuth: 10 } }], ...(planted ? { planted } : {}),
  });
}

describe(`${AC1} a battery drop on a still view climbs back once the battery recovers; a frame-health drop still waits for the view to change`, () => {
  it(`${AC1} a still view stepped down for a 25% discharging battery climbs back to base 120 clean frames after the battery reads 80% or the Mac is on mains, with no view change`, () => {
    const healthy = batteryClimbProblems(runStillShowpiece(bin(), dir(), { frames: BATTERY_FRAMES, charges: UNDER_LIMIT, battery: lowThenHealthy }), '80% discharging');
    const mains = batteryClimbProblems(runStillShowpiece(bin(), dir(), { frames: BATTERY_FRAMES, charges: UNDER_LIMIT, battery: lowThenMains }), '25% charging');
    none([...healthy.map((p) => `back to 80%: ${p}`), ...mains.map((p) => `on mains: ${p}`)], 'the battery drop climbs back without a view change');
  }, 1_800_000);

  it(`${AC1} a still view stepped down for frame health stays down through a mains reading until the camera moves, then climbs back 120 clean frames later`, () => {
    none(healthHoldProblems(healthRun()), 'the frame-health drop held until the camera moved');
  }, 1_800_000);

  it(`${AC1} a ladder that climbs a frame-health drop again without a view change fails, naming the climb`, () => {
    failsNaming(healthHoldProblems(healthRun('reclimbs_without_view_change')), 'with its view unchanged', '--planted reclimbs_without_view_change');
  }, 1_800_000);
});
