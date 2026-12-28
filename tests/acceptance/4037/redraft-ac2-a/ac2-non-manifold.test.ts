import { describe, expect, it } from 'vitest';
import {
  CRITERION, SEAM_EDGE, SLIDERS, STEPS, TIMEOUT, activeEdgesCall, bakeCall, depthIntoGround, edgeAt, hashOfEdges, meshShape, none,
  nonManifoldSeamMesh, physics, prebuild, shapeEdgesOf, slidingWorld, statesOf, stepHashesOf, type JsonObject, type Slider, type State,
} from './helpers.ts';

prebuild();

const SINK = 0.02;

function safeSlideFailures(s: Slider, states: State[]): string[] {
  const failures: string[] = [];
  states.forEach((st, k) => {
    if (![...st.pos, ...st.rot, ...st.linear, ...st.angular].every(Number.isFinite)) failures.push(`${s.id} step ${k}: a non-finite state`);
    const depth = depthIntoGround(s, st.pos, st.rot, 0);
    if (depth > SINK) failures.push(`${s.id} step ${k}: ${depth.toFixed(4)} m through the floor`);
  });
  return failures;
}

describe(`${CRITERION} a non-manifold mesh edge degrades safely with 0 panics and deterministic flags`, () => {
  it(`${CRITERION} an edge three triangles share is listed active with 3 faces and angle 0, and its flags, hash and a bake of a cube and a sphere sliding across it at 10 m/s, discrete and ccd, answer the same in two runs without a panic or a body through the floor`, () => {
    const w = slidingWorld(meshShape(nonManifoldSeamMesh()), -3);
    const runs = [1, 2].map(() => physics([activeEdgesCall(w), bakeCall(w)]) as [JsonObject, JsonObject]);
    const [first, second] = runs.map(([answer], n) => shapeEdgesOf(answer, 'ground', `run ${n + 1}: the non-manifold mesh`));
    const seam = edgeAt(first!.edges, SEAM_EDGE, 'the non-manifold mesh');
    expect(seam.faces, 'the seam edge is shared by three triangles').toBe(3);
    expect(seam.angle, 'a non-manifold edge has angle 0').toBe(0);
    expect(seam.active, 'a non-manifold edge is always active').toBe(true);
    expect(first!.hash, 'the hash is SHA-256 over the listed edges and their flags').toBe(hashOfEdges(first!.edges));
    expect(second, 'a second run lists the same edges, flags and hash').toEqual(first);
    const [hashesA, hashesB] = runs.map(([, baked], n) => stepHashesOf(baked, `run ${n + 1}: the bake across the seam`));
    expect(hashesA!.length, 'the bake has a hash as built and one per step').toBe(STEPS + 1);
    expect(hashesB, 'a second bake steps bit for bit as the first').toEqual(hashesA);
    none(SLIDERS.flatMap((s) => safeSlideFailures(s, statesOf(runs[0]![1], s.id, STEPS + 1, 'the bake across the seam'))), 'the bodies sliding across the non-manifold seam');
  }, TIMEOUT);
});
