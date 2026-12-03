import { describe, expect, it } from 'vitest';
import {
  FLICKS, MS, PERIOD, Script, TIMEOUT, atSeconds, cameraOf, criterion, fmt, framesOf, latch, none, onScreen, presented, runShow, scenario, selectionOf,
  show, useShow, useTemp, vsync, type Frame, type JsonObject,
} from './helpers.ts';
import { CONTROLS, FOLLOW, MOVER, SIZE, followPiece, moverClick } from './fixtures.ts';

const CRITERION = "Switching mid to close eases the distance over 0.55 s with no frame-to-frame jump of more than the spring's step allows, and under reduced motion the switch lands in one frame";
const AC = criterion(3, CRITERION);

const bin = useShow();
const temp = useTemp();

const RADIUS = Math.hypot(MOVER.size[0] / 2, MOVER.size[1] / 2, MOVER.size[2] / 2);
const MID = FOLLOW.radii[1] * RADIUS;
const CLOSE = FOLLOW.radii[0] * RADIUS;
const GAP = MID - CLOSE;
const OMEGA = (2 * Math.PI) / FOLLOW.ease;
const STEP_S = PERIOD / FLICKS;
const settled = (s: number): number => (s <= 0 ? 0 : 1 - (1 + OMEGA * s) * Math.exp(-OMEGA * s));
const PEAK_AT = (STEP_S * Math.exp(-OMEGA * STEP_S)) / (1 - Math.exp(-OMEGA * STEP_S));
const MAX_STEP = GAP * (settled(PEAK_AT + STEP_S) - settled(PEAK_AT));
const CLICK = moverClick(0);
const K = 180;
const SWITCH_AT = latch(K) - MS;
const READ_THROUGH = K + 100;
const elapsed = (k: number): number => (vsync(k) - SWITCH_AT) / FLICKS;

interface Switched { replies: JsonObject[]; selected: number; last: number; frames: Frame[] }
function switchMidToClose(reducedMotion: boolean): Switched {
  const evidence = temp();
  const piece = followPiece(1, { moving: false, session: false });
  const s = new Script();
  const shown = s.present(piece.id, piece.document);
  s.click(CLICK, atSeconds(0.5));
  const selected = s.scope(atSeconds(0.8));
  s.control(CONTROLS.mid, 1, atSeconds(1));
  s.scope(latch(K - 1));
  s.control(CONTROLS.close, 1, SWITCH_AT);
  for (let k = K; k < READ_THROUGH; k++) s.scope(latch(k));
  const last = s.scope(latch(READ_THROUGH));
  const read = s.presented(vsync(READ_THROUGH) + MS);
  const what = `the still block followed at mid, switched to close at ${fmt(SWITCH_AT / FLICKS)} s${reducedMotion ? ' under reduced motion' : ''}`;
  const replies = runShow(bin(), scenario(evidence, piece.id, SIZE, s.calls, { reducedMotion }), what);
  presented(replies[shown]!, 'the still block');
  return { replies, selected, last, frames: framesOf(replies[read]!, what) };
}
function distanceAt(frames: Frame[], k: number): number {
  const f = onScreen(frames, vsync(k));
  expect(f, `a frame is on screen at vsync ${k} (${fmt(vsync(k) / FLICKS)} s)`).toBeDefined();
  return f!.pose.distance;
}
function fixtureHolds(x: Switched): void {
  expect(selectionOf(x.replies[x.selected]!, 'after the click on the block'), `the click at ${show(CLICK)} px picks the block`).toEqual([MOVER.id]);
  expect(RADIUS, 'the block\'s bounding radius, half the diagonal of its 4 × 2 × 4 m box').toBe(3);
  expect(Math.abs(distanceAt(x.frames, K - 1) - MID), `the frame before the switch shows the mid distance, ${FOLLOW.radii[1]} × ${RADIUS} m = ${MID} m: it shows ${fmt(distanceAt(x.frames, K - 1))} m`).toBeLessThanOrEqual(1e-3);
}

describe(`${AC} switching the follow distance from mid to close`, () => {
  it(`${AC} switching mid to close eases the distance from ${MID} m to ${CLOSE} m over 0.55 s, no frame-to-frame step larger than the critically damped spring's largest 1/60 s step`, () => {
    expect(MAX_STEP, 'the spring\'s largest 1/60 s step over a 15 m change, ω0 = 2π ÷ 0.55 s at ζ = 1').toBeGreaterThan(1);
    expect(MAX_STEP, 'the spring\'s largest 1/60 s step over a 15 m change, ω0 = 2π ÷ 0.55 s at ζ = 1').toBeLessThan(1.1);
    const x = switchMidToClose(false);
    fixtureHolds(x);
    const failures: string[] = [];
    let before = distanceAt(x.frames, K - 1);
    for (let k = K; k <= READ_THROUGH; k++) {
      const d = distanceAt(x.frames, k);
      const t = elapsed(k);
      const at = `frame ${k} (${fmt(t)} s after the switch)`;
      if (Math.abs(d - before) > MAX_STEP * (1 + 1e-6) + 1e-9) failures.push(`${at} shows the distance ${fmt(d)} m, ${fmt(Math.abs(d - before))} m from the frame before; the spring's step allows at most ${fmt(MAX_STEP)} m`);
      if (d - before > 1e-9) failures.push(`${at} shows the distance ${fmt(d)} m, farther than the frame before (${fmt(before)} m): a critically damped ease never turns back`);
      if (t >= 0.1 && t <= 0.45 && !(d > CLOSE + 0.01 && d < MID - 0.01)) failures.push(`${at} shows the distance ${fmt(d)} m; the ease is still under way then, strictly between ${CLOSE} m and ${MID} m`);
      if (t >= FOLLOW.ease && t < FOLLOW.ease + STEP_S && d - CLOSE > 0.02 * GAP) failures.push(`${at}, the first frame 0.55 s on, shows the distance ${fmt(d)} m; the ease is within 2% of the ${GAP} m change of ${CLOSE} m by then`);
      if (t >= 1.5 && Math.abs(d - CLOSE) > 1e-3) failures.push(`${at} shows the distance ${fmt(d)} m; the close distance is ${FOLLOW.radii[0]} × ${RADIUS} m = ${CLOSE} m`);
      before = d;
    }
    none(failures, 'the switch from mid to close');
  }, TIMEOUT);

  it(`${AC} under reduced motion the switch from mid to close lands in one frame: the first frame after it shows ${CLOSE} m`, () => {
    const x = switchMidToClose(true);
    fixtureHolds(x);
    const failures: string[] = [];
    for (let k = K; k <= READ_THROUGH; k++) {
      const d = distanceAt(x.frames, k);
      if (Math.abs(d - CLOSE) > 1e-6) failures.push(`under reduced motion frame ${k}, ${k === K ? 'the first frame latched after the switch' : `${k - K} frames after the first one latched after the switch`}, shows the distance ${fmt(d)} m; want ${CLOSE} m`);
    }
    none(failures, 'the switch from mid to close under reduced motion');
    expect(cameraOf(x.replies[x.last]!, `the scope at frame ${READ_THROUGH}'s latch`).distance, 'the scope after the switch reads the close distance too').toBeCloseTo(CLOSE, 6);
  }, TIMEOUT);
});
