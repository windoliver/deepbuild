import { describe, expect, it } from 'vitest';
import {
  BALL_RADIUS, CRITERION, CUBE_HALF, NON_MANIFOLD_EDGE, SPEED, STEP_EDGE, THRESHOLD_DEG, TIMEOUT, activeEdgesCall, answeredAll, bakeCall,
  edgeListFailures, expectedEdges, findEdge, finite, moverStates, none, nonManifoldMesh, prebuild, runPhysics, shapeEdgesOf, show, slideWorld,
  slider, stepMesh,
} from './helpers.ts';

prebuild();

const STEP_STEPS = 120;
const CROSS_STEPS = 120;
const WALL_X = 0;
const PENETRATION_TOL = 0.02;
const LIFT_TOL = 1e-3;
const REBOUND_TOL = 0.1;
const REST_SPEED = 0.05;

describe(`${CRITERION} a convex step edge stays active and a non-manifold edge degrades safely`, () => {
  it(`${CRITERION} a 90-degree convex step edge is listed active at the ${THRESHOLD_DEG}-degree threshold and blocks a ${2 * BALL_RADIUS} m sphere sliding into it at ${SPEED} m/s cleanly, discrete and CCD`, () => {
    const worldWith = (ccd: boolean) => slideWorld(stepMesh(), { active_edge_angle_deg: THRESHOLD_DEG, enhanced_internal_edge_removal: true }, slider('ball', [-3, BALL_RADIUS, 0], ccd));
    const replies = answeredAll(runPhysics([activeEdgesCall(worldWith(false)), bakeCall(worldWith(false), STEP_STEPS), bakeCall(worldWith(true), STEP_STEPS)]), 3, 'the step world');
    const listed = shapeEdgesOf(replies[0], 'ground', 'active_edges on the step mesh');
    const step = findEdge(listed.edges, STEP_EDGE);
    expect(step, `the convex step edge ${show(STEP_EDGE)} is listed`).toBeDefined();
    expect([step!.faces, Math.round(step!.angle_deg), step!.active], `the step edge is interior, turns +90 degrees and is active: ${show(step as never)}`).toEqual([2, 90, true]);
    none(edgeListFailures(listed, expectedEdges(stepMesh(), THRESHOLD_DEG), 'active_edges on the step mesh'), 'every edge of the step mesh carries its faces, angle and flag');
    const failures: string[] = [];
    for (const [i, ccd] of [[1, false], [2, true]] as const) {
      const what = `the sphere into the step, ccd ${ccd}`;
      const states = moverStates(replies[i], STEP_STEPS, what);
      const bad = states.findIndex((s) => !finite(s));
      if (bad >= 0) failures.push(`${what}: state ${bad} is not finite: ${show(states[bad] as never)}`);
      const maxX = Math.max(...states.map((s) => s.pos[0]));
      const maxY = Math.max(...states.map((s) => s.pos[1]));
      const minVx = Math.min(...states.map((s) => s.linear[0]));
      const last = states.at(-1)!;
      if (maxX > WALL_X - BALL_RADIUS + PENETRATION_TOL) failures.push(`${what}: its centre reached x ${maxX}, past the step face less its radius by more than ${PENETRATION_TOL} m: not blocked`);
      if (maxY > BALL_RADIUS + LIFT_TOL) failures.push(`${what}: its centre rose to y ${maxY}, above ${BALL_RADIUS} by more than ${LIFT_TOL} m: lifted at the edge`);
      if (minVx < -REBOUND_TOL) failures.push(`${what}: it rebounded at ${minVx} m/s with restitution 0`);
      if (Math.abs(last.linear[0]) > REST_SPEED || Math.abs(last.pos[0] - (WALL_X - BALL_RADIUS)) > PENETRATION_TOL) failures.push(`${what}: after ${STEP_STEPS} steps it is at x ${last.pos[0]} moving ${last.linear[0]} m/s, not held against the step`);
    }
    none(failures, 'the active convex edge blocks the sliding sphere cleanly');
  }, TIMEOUT);

  it(`${CRITERION} a non-manifold edge shared by three triangles is listed active at angle 0 with the same flags and hash on every call and process, and a ${2 * CUBE_HALF} m cube sliding across it at ${SPEED} m/s bakes with 0 panics, discrete and CCD`, () => {
    const worldWith = (ccd: boolean) => slideWorld(nonManifoldMesh(), {}, slider('cube', [-2.5, CUBE_HALF, 0], ccd));
    const calls = [activeEdgesCall(worldWith(false)), bakeCall(worldWith(false), CROSS_STEPS), bakeCall(worldWith(true), CROSS_STEPS), activeEdgesCall(worldWith(true))];
    const runs = [1, 2].map((n) => answeredAll(runPhysics(calls), calls.length, `the non-manifold world, process ${n}`));
    const want = expectedEdges(nonManifoldMesh(), THRESHOLD_DEG);
    const listings = runs.flatMap((r, n) => [0, 3].map((i) => ({ what: `active_edges call ${i} of process ${n + 1}`, edges: shapeEdgesOf(r[i], 'ground', `active_edges call ${i} of process ${n + 1}`) })));
    const fin = findEdge(listings[0]!.edges.edges, NON_MANIFOLD_EDGE);
    expect(fin, `the non-manifold edge ${show(NON_MANIFOLD_EDGE)} is listed`).toBeDefined();
    expect([fin!.faces, fin!.angle_deg, fin!.active], `the non-manifold edge has 3 faces, angle 0 and stays active: ${show(fin as never)}`).toEqual([3, 0, true]);
    const failures: string[] = listings.flatMap((l) => edgeListFailures(l.edges, want, l.what));
    for (const l of listings.slice(1)) {
      if (JSON.stringify(l.edges) !== JSON.stringify(listings[0]!.edges)) failures.push(`${l.what}'s edges and hash differ from the first call's`);
    }
    for (const [i, ccd] of [[1, false], [2, true]] as const) {
      const hashes = runs.map((r, n) => {
        const what = `the cube across the non-manifold edge, ccd ${ccd}, process ${n + 1}`;
        const states = moverStates(r[i], CROSS_STEPS, what);
        const bad = states.findIndex((s) => !finite(s));
        if (bad >= 0) failures.push(`${what}: state ${bad} is not finite: ${show(states[bad] as never)}`);
        const maxX = Math.max(...states.map((s) => s.pos[0]));
        if (maxX < CUBE_HALF) failures.push(`${what}: its centre got no further than x ${maxX}, so it never slid wholly across the non-manifold edge at x 0`);
        return JSON.stringify(r[i]!['step_hashes']);
      });
      if (hashes[0] !== hashes[1]) failures.push(`the cube across the non-manifold edge, ccd ${ccd}: step_hashes differ between the two processes`);
    }
    none(failures, 'the non-manifold edge degrades safely with deterministic flags');
  }, TIMEOUT);
});
