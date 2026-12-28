import { describe, expect, it } from 'vitest';
import {
  CONCAVE_EDGE, CONVEX_EDGE, CRITERIA, ISSUE_FIELDS, NON_MANIFOLD_EDGE, SPEED, STEP_HEIGHT, TIMEOUT, activeEdgesCall, ask, bakeCall,
  edgeFailures, expectedEdges, halfHeight, meshShape, none, nonManifoldFloor, shapesOf, show, shuffledAndRotated, slideStates,
  prebuild, slideWorld, stepHashesOf, stepUp, type JsonObject,
} from './helpers.ts';

prebuild();

const STEP_RUN = 120;
const DEFLECTED = 9;
const PENETRATION = 0.02;

const sameEnds = (e: { a: number[]; b: number[] }, ends: number[][]): boolean =>
  [...e.a, ...e.b].every((x, i) => x === Math.fround([...ends[0]!, ...ends[1]!][i]!));

function intoTheStep(x: number, y: number): number {
  if (x < 0 && y <= STEP_HEIGHT) return -x;
  if (x >= 0 && y > STEP_HEIGHT) return y - STEP_HEIGHT;
  if (x < 0) return Math.hypot(x, y - STEP_HEIGHT);
  return -Math.min(x, STEP_HEIGHT - y);
}

describe(`${CRITERIA[2]} a 90-degree convex step edge stays active and a non-manifold edge degrades safely`, () => {
  it(`${CRITERIA[2]} the step's 90-degree convex edge is active, its concave foot inactive, and a 0.5 m sphere sliding at 10 m/s is deflected by the edge without passing into the step`, () => {
    const step = stepUp();
    const shape = meshShape(step, ISSUE_FIELDS);
    const runs = [false, true].map((ccd) => slideWorld(shape, 'sphere', ccd, -5));
    const [edges, ...baked] = ask([activeEdgesCall(runs[0]!), ...runs.map((w) => bakeCall(w, STEP_RUN))]);
    const flags = shapesOf(edges, 'active_edges on the step world');
    expect(Object.keys(flags), 'active_edges answers the one mesh shape the world defines').toEqual(['floor']);
    const got = flags['floor']!;
    none(edgeFailures(got, expectedEdges(step), 'the step mesh'), 'the step mesh\'s edges');
    const convex = got.edges.find((e) => sameEnds(e, CONVEX_EDGE));
    const concave = got.edges.find((e) => sameEnds(e, CONCAVE_EDGE));
    expect([convex?.active, convex && Math.round(convex.angle)], `the step's top edge is active at +90 degrees: ${show(convex as never)}`).toEqual([true, 90]);
    expect([concave?.active, concave && Math.round(concave.angle)], `the step's foot is inactive at -90 degrees: ${show(concave as never)}`).toEqual([false, -90]);

    const failures = baked.flatMap((reply, i) => {
      const what = `the 0.5 m sphere into the 0.1 m step (${i === 0 ? 'discrete stepping' : 'CCD linear cast'})`;
      const states = slideStates(reply, what, STEP_RUN);
      const f: string[] = [];
      if (!states.every((s) => [...s.pos, ...s.linear].every(Number.isFinite))) f.push(`${what}: a state isn't finite`);
      const hit = states.findIndex((s) => Math.hypot(s.linear[0], s.linear[2]) < DEFLECTED);
      if (hit < 0) f.push(`${what}: its horizontal speed never drops under ${DEFLECTED} m/s: the step's edge neither blocks nor deflects it`);
      else if (Math.abs(states[hit]!.pos[0]) > 0.5) f.push(`${what}: it slows at x = ${states[hit]!.pos[0].toFixed(3)} m, away from the step at x = 0`);
      const deepest = states.reduce((m, s, k) => {
        const d = intoTheStep(s.pos[0], s.pos[1]);
        return d < m.d ? { d, k } : m;
      }, { d: Infinity, k: -1 });
      if (deepest.d < halfHeight('sphere') - PENETRATION) f.push(`${what}: at step ${deepest.k} its centre is ${deepest.d.toFixed(4)} m from the step's solid, under its radius less ${PENETRATION} m`);
      return f;
    });
    none(failures, `the sphere at ${SPEED} m/s into the step`);
  }, TIMEOUT);

  it(`${CRITERIA[2]} a mesh edge shared by three triangles is active with no panic, and its flags, hash and a cube's slide over it repeat bit for bit`, () => {
    const mesh = nonManifoldFloor();
    const w = slideWorld(meshShape(mesh, ISSUE_FIELDS), 'cube', false, -5);
    const shuffled = slideWorld(meshShape(shuffledAndRotated(mesh, 4037), ISSUE_FIELDS), 'cube', false, -5);
    const replies: JsonObject[] = ask([activeEdgesCall(w), activeEdgesCall(w), activeEdgesCall(shuffled), bakeCall(w, STEP_RUN), bakeCall(w, STEP_RUN)]);
    const [first, again, reordered] = replies.slice(0, 3).map((r, i) => shapesOf(r, `active_edges on the non-manifold floor, call ${i + 1}`)['floor']!);
    none(edgeFailures(first!, expectedEdges(mesh), 'the non-manifold floor'), 'the non-manifold floor\'s edges');
    const shared = first!.edges.find((e) => sameEnds(e, NON_MANIFOLD_EDGE));
    expect([shared?.faces, shared?.active, shared?.angle], `the edge three triangles share is listed with faces 3, active, angle 0: ${show(shared as never)}`).toEqual([3, true, 0]);
    expect([again!.hash, reordered!.hash], 'the flags hash the same on a second call and with the triangles shuffled and rotated').toEqual([first!.hash, first!.hash]);
    expect(reordered!.raw, 'the shuffled, rotated mesh lists the same edges').toEqual(first!.raw);
    const runs = replies.slice(3).map((r, i) => {
      const what = `the 1 m cube over the non-manifold floor, bake ${i + 1}`;
      const states = slideStates(r, what, STEP_RUN);
      expect(states.every((s) => [...s.pos, ...s.linear].every(Number.isFinite)), `${what}: every state is finite`).toBe(true);
      return stepHashesOf(r, STEP_RUN, what);
    });
    expect(runs[1], 'the second bake\'s step hashes equal the first\'s').toEqual(runs[0]);
  }, TIMEOUT);
});
