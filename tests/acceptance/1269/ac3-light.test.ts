import { describe, expect, it } from 'vitest';
import { TIMEOUT, checkCall, logicBin, onHost, prebuild, type JsonObject } from '../190/helpers.ts';
import { AC, AT_LIGHT, alive, alongLane, framesOf, judgeCall, nose, passes, piece, playbackCall, roadsOf, tail, type Frame, type Lane, type Roads } from './helpers.ts';
import { BRAKING, CAR, FIFTY, RATE, approach, type Scene } from './scenes.ts';

prebuild(() => { logicBin(); });

const laneOf = (roads: Roads, line: string, to: string | null): Lane => {
  const found = roads.lanes.filter((l) => l.line === line && l.to === to);
  expect(found.length, `check lists one lane of ${line} to ${to ?? 'the boundary'}`).toBe(1);
  return found[0]!;
};
interface Drive { arriving: Lane; leaving: Lane; frames: Frame[]; gap: (k: number) => number; judged: JsonObject }
function drive(scene: Scene, before: number, steps: number): Drive {
  const roads = roadsOf(onHost([checkCall(piece(scene))])[0]!);
  const [arriving, leaving] = [laneOf(roads, 'west', 'cross'), laneOf(roads, 'east', null)];
  const p = piece(scene, [{ lane: roads.lanes.indexOf(arriving), before, speed: FIFTY, class: CAR }]);
  const at = Array.from({ length: steps }, (_, k) => k);
  const [played, judged] = onHost([playbackCall(p, steps, at), judgeCall(p, steps)]);
  const frames = [...framesOf(played!).values()];
  expect(frames.map((f) => alive(f).length), 'the one car is there at every step').toEqual(at.map(() => 1));
  const car = alive(frames[0]!)[0]!;
  const gap = (k: number): number => -alongLane(arriving, arriving.end, nose(frames[k]!, car));
  expect([gap(0), frames[0]!.speed[car]], 'the car starts at 50 km/h, its front that far before the stop line').toEqual([expect.closeTo(before, 3), expect.closeTo(FIFTY, 3)]);
  return { arriving, leaving, frames, gap, judged: judged! };
}
const NEXT = { green: 30, amber: 4, all_red: 2 };
const ROUNDING = 1e-6;

describe(`${AC[3]} one car and one light`, () => {
  it(`${AC[3]} a car approaching a red light from 50 km/h stops with its front within 0.5 m before the stop line`, () => {
    const RED = 66 * RATE;
    const { frames, gap } = drive(approach(false, [{ green: 60, amber: 4, all_red: 2 }, NEXT]), 120, RED);
    const gaps = frames.map((_, k) => gap(k));
    const stopped = gaps.at(-1)!;
    expect(Math.min(...gaps), 'the least gap while the light is red, m').toBeGreaterThanOrEqual(-ROUNDING);
    expect(stopped, 'the gap it stops at, m').toBeLessThanOrEqual(0.5);
    expect(gaps[RED - 1 - 10 * RATE]! - stopped, 'how far it still moves in the red\'s last 10 s, m').toBeLessThan(0.01);
    const last = frames.at(-1)!;
    expect(last.state[alive(last)[0]!], 'it waits at a light').toBe(AT_LIGHT);
  }, TIMEOUT);

  it(`${AC[3]} a car past the point where it can stop when the light turns amber goes on and clears the junction in amber or all-red`, () => {
    const [GREEN, AMBER, ALL_RED] = [5, 4, 4];
    const { leaving, frames, gap, judged } = drive(approach(true, [{ green: GREEN, amber: AMBER, all_red: ALL_RED }, NEXT]), 50 + GREEN * FIFTY, (GREEN + AMBER + ALL_RED) * RATE + 1);
    const turns = GREEN * RATE;
    const speed = frames[turns]!.speed[alive(frames[turns]!)[0]!]!;
    expect([gap(turns) > 0, gap(turns) < speed ** 2 / (2 * BRAKING)], `at amber the car is ${gap(turns)} m before the line at ${speed} m/s, too near to stop at ${BRAKING} m/s²`).toEqual([true, true]);
    expect(gap((GREEN + AMBER) * RATE), 'its front is past the stop line by the end of amber: the gap, m').toBeLessThan(0);
    const cleared = frames.at(-1)!;
    expect(alongLane(leaving, leaving.start, tail(cleared, alive(cleared)[0]!)), 'its rear is past the junction by the end of all-red, m').toBeGreaterThanOrEqual(0);
    passes(judged, ['roads.red'], frames.length);
  }, TIMEOUT);
});
