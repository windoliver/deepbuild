import { describe, expect, it } from 'vitest';
import {
  CONVEX_EDGE, CRITERION, SLIDERS, SPEED, STEPS, STEP_HEIGHT, TIMEOUT, activeEdgesCall, bakeCall, depthIntoGround, edgeAt, meshShape,
  none, physics, prebuild, shapeEdgesOf, slidingWorld, statesOf, stepMesh, type JsonObject, type Slider, type State,
} from './helpers.ts';

prebuild();

const SINK = 0.02;

function cleanStopFailures(s: Slider, states: State[]): string[] {
  const failures: string[] = [];
  states.forEach((st, k) => {
    if (![...st.pos, ...st.rot, ...st.linear, ...st.angular].every(Number.isFinite)) failures.push(`${s.id} step ${k}: a non-finite state`);
    const depth = depthIntoGround(s, st.pos, st.rot, STEP_HEIGHT);
    if (depth > SINK) failures.push(`${s.id} step ${k}: ${depth.toFixed(4)} m inside the step or the floor at ${st.pos.map((x) => x.toFixed(3)).join(', ')}`);
    const speed = Math.hypot(...st.linear);
    if (speed > SPEED * 1.01) failures.push(`${s.id} step ${k}: speed ${speed.toFixed(3)} m/s, above the ${SPEED} m/s it was launched at`);
  });
  const slowest = Math.min(...states.map((st) => st.linear[0]));
  if (slowest > SPEED / 2) failures.push(`${s.id}: its forward speed never fell below ${slowest.toFixed(3)} m/s, so the step neither blocked nor deflected it`);
  return failures;
}

describe(`${CRITERION} a 90-degree convex step edge stays active and stops or deflects a sliding body cleanly`, () => {
  it(`${CRITERION} the step's convex edge is listed active at 90 degrees, and a 1 m cube and a 0.5 m sphere sliding into it at 10 m/s, discrete and ccd, are blocked or deflected without entering the step`, () => {
    const w = slidingWorld(meshShape(stepMesh(), { active_edge_angle_deg: 5, enhanced_internal_edge_removal: true }), -3);
    const [answer, baked] = physics([activeEdgesCall(w), bakeCall(w)]) as [JsonObject, JsonObject];
    const edge = edgeAt(shapeEdgesOf(answer, 'ground', 'the step mesh').edges, CONVEX_EDGE, 'the step mesh');
    expect(edge.faces, 'the convex step edge joins two triangles').toBe(2);
    expect(Math.abs(edge.angle - 90), `the convex step edge turns 90 degrees, not ${edge.angle}`).toBeLessThan(1e-3);
    expect(edge.active, 'the convex step edge, past the 5 degree threshold, stays active').toBe(true);
    none(SLIDERS.flatMap((s) => cleanStopFailures(s, statesOf(baked, s.id, STEPS + 1, 'the bake of the step world'))), 'the bodies sliding into the step');
  }, TIMEOUT);
});
