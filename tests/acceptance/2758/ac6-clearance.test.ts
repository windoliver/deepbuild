import { describe, expect, it } from 'vitest';
import { BALL, CRATE, INSIDE, drawing, insideBall } from './fixtures.ts';
import { AC, failsNaming, framing, none, requireMetal, runGpu, shotsOf, shown, useBin, useDir, type Framed } from './helpers.ts';

const show = useBin('deep-show');
const gpu = useBin('deep-gpu');
const dir = useDir();
const failsOnBall = (b: Framed): string[] =>
  (b.result === 'FAIL' && b.failed('clearance').includes(BALL.id) ? [] : [`camera B, at the centre of the ${BALL.id} it doesn't leave out, fails no clearance naming the ${BALL.id}: ${b.result}, ${shown(b.row, 900)}`]);
const passesClear = (a: Framed): string[] => {
  const near = a.clearances.filter((c) => c.item === BALL.id || c.value < INSIDE.clearance);
  return [
    ...(a.result === 'PASS' ? [] : [`camera A, at the centre of the ${BALL.id} it leaves out, is ${a.result}, not PASS: ${shown(a.row, 900)}`]),
    ...(a.clearances.length > 0 ? [] : ['camera A\'s row lists no clearance it measured']),
    ...near.map((c) => `camera A's clearance measures ${c.value} m to ${c.item}`),
  ];
};

describe(`${AC[6]} two cameras at the centre of a 0.3 m ball`, () => {
  it(`${AC[6]} camera A, which leaves the ball out, passes camera.framing's clearance and draws the scene as it is with the ball removed; camera B, which doesn't, fails its clearance, naming the ball`, () => {
    requireMetal();
    const out = dir();
    const { inside, bare } = shotsOf(out, { inside: drawing(out, insideBall('cam_a')), bare: drawing(out, insideBall('cam_a', false)) }, (calls) => runGpu(gpu(), out, calls));
    none([
      ...passesClear(framing(show(), out, insideBall('cam_a'), INSIDE)),
      ...failsOnBall(framing(show(), out, insideBall('cam_b'), INSIDE)),
      ...(inside.held(BALL.id) === 0 ? [] : [`camera A draws ${inside.held(BALL.id)} pixels of the ${BALL.id} it stands in`]),
      ...(bare.held(CRATE) > 0 && inside.held(CRATE) === bare.held(CRATE) ? [] : [`camera A draws ${inside.held(CRATE)} pixels of the ${CRATE}, and ${bare.held(CRATE)} with the ball removed`]),
    ], 'the two cameras at the centre of the ball');
  });

  it(`${AC[6]} a planted check that skips every item any camera leaves out passes camera B, and the check above fails on it, naming the ball`, () => {
    const planted = framing(show(), dir(), insideBall('cam_b'), INSIDE, 'leaves_out_by_any_camera');
    expect(planted.result, `the planted check passes camera B: ${shown(planted.row, 900)}`).toBe('PASS');
    failsNaming(failsOnBall(planted), BALL.id, 'a check that skips every item any camera leaves out');
  });
});
