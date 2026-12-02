import { describe, expect, it } from 'vitest';
import { AC, DOC, SLOW, admitted, arr, buildsOf, declaredOf, facesOf, failsNaming, geometryCall, isObject, meshRow, none, refusalProblems, runShow, scenario, sceneDoc, show, shown, useDir, useShow, type JsonObject, type ShowPlanted } from './helpers.ts';
import { dist, faceEdges, fmt, fmtV, loopOnce, onSurface, quadCounts, scale, slabBounds, weld, type Tri, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const TETRA: V3[] = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
const TETRA_TRIS: Tri[] = [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]];
const CUBE: V3 = [1, 1, 1];
const subdivide = (params: JsonObject): JsonObject => ({ kind: 'mod.subdivide@1', params });
const simpleCube = (levels: number): JsonObject => ({ kind: 'slab@1', params: { size: CUBE }, modifiers: [subdivide({ scheme: 'simple', levels })] });
const SIMPLE_LEVELS: Record<string, number> = { cube1: 1, cube3: 3 };

function countProblems(id: string, got: { V: number; E: number; F: number }, want: { V: number; E: number; F: number }, when: string): string[] {
  const out: string[] = [];
  if (got.V !== want.V) out.push(`${id}: ${got.V} welded points ${when}, not ${want.V}`);
  if (got.E !== want.E) out.push(`${id}: ${got.E} edges ${when}, not ${want.E}`);
  if (got.F !== want.F) out.push(`${id}: ${got.F} faces ${when}, not ${want.F}`);
  return out;
}

function schemeProblems(planted?: ShowPlanted): string[] {
  const doc = sceneDoc('Loop and simple subdivision', {
    tetra: { kind: 'hull@1', params: { points: TETRA }, modifiers: [subdivide({ scheme: 'loop', levels: 1 })] },
    cube1: simpleCube(1),
    cube3: simpleCube(3),
  });
  const ids = ['tetra', ...Object.keys(SIMPLE_LEVELS)];
  const [shownReply, estimate, built] = runShow(bin(), scenario(dir(), [DOC.a], [
    show(DOC.a, doc), geometryCall(DOC.a, Object.keys(SIMPLE_LEVELS), { estimate_only: true }), geometryCall(DOC.a, ids),
  ], planted));
  admitted(shownReply!, 'the subdivided tetrahedron and cubes');
  const out: string[] = [];

  const tetra = meshRow(built!, 'tetra', 'the Loop tetrahedron');
  const tw = weld(tetra.positions);
  const tFaces = facesOf(tetra, 'the Loop tetrahedron');
  out.push(...countProblems('tetra', { V: tw.points.length, E: faceEdges(tetra.positions, tetra.indices, tFaces).size, F: new Set(tFaces).size }, { V: 10, E: 24, F: 16 }, 'after one loop level'));
  const want = loopOnce(TETRA, TETRA_TRIS);
  for (const q of want) {
    const near = Math.min(...tw.points.map((p) => dist(p, q)));
    if (near > 1e-9) out.push(`tetra: no point at ${fmtV(q)} (the nearest is ${fmt(near)} m away)`);
  }
  for (const p of tw.points) {
    const near = Math.min(...want.map((q) => dist(p, q)));
    if (near > 1e-9) out.push(`tetra: point ${fmtV(p)} is ${fmt(near)} m from every point one loop level gives`);
  }

  expect(buildsOf(estimate!, 'the estimate'), 'estimate_only builds nothing').toBe(0);
  const box = slabBounds(CUBE);
  for (const [id, levels] of Object.entries(SIMPLE_LEVELS)) {
    const counts = quadCounts(8, 12, 6, 24, levels);
    const d = declaredOf(estimate!, id, 'the estimate');
    out.push(...countProblems(id, { V: d.points, E: d.edges, F: d.faces }, counts, 'declared before the build'));
    const g = meshRow(built!, id, `the simple cube at level ${levels}`);
    const w = weld(g.positions);
    const faces = facesOf(g, id);
    out.push(...countProblems(id, { V: w.points.length, E: faceEdges(g.positions, g.indices, faces).size, F: new Set(faces).size }, counts, 'built'));
    const off = w.points.filter((p) => !onSurface(p, box, 1e-12));
    if (off.length) out.push(`${id}: ${off.length} points are off the cube's surface by more than 1e-12 m, such as ${off.slice(0, 3).map(fmtV).join(' ')}`);
  }
  return out;
}

describe(`${AC[3]} loop and simple subdivision and the level cap`, () => {
  it(`${AC[3]} one loop level gives the tetrahedron hull 10 points, 24 edges and 16 faces, its corners at a quarter and new points 0.5 m out on the axes, and simple declares then builds 26/48/24 and 386/768/384 on the cube's surface`, () => {
    const want = loopOnce(TETRA, TETRA_TRIS);
    expect(Math.max(...want.slice(0, 4).map((p, i) => dist(p, scale(TETRA[i]!, 0.25)))), 'the loop rule puts each old corner at a quarter of its coordinates').toBeLessThan(1e-12);
    const onAxes = new Set(want.slice(4).map((p) => p.findIndex((x) => Math.abs(Math.abs(x) - 0.5) < 1e-12) * 2 + (p.some((x) => x < -0.25) ? 1 : 0)));
    expect(want.slice(4).every((p) => p.filter((x) => Math.abs(x) < 1e-12).length === 2), 'the loop rule puts each new point on an axis').toBe(true);
    expect(onAxes.size, 'the loop rule puts the six new points 0.5 m out on the six half-axes').toBe(6);
    expect(quadCounts(8, 12, 6, 24, 1), 'level 1 counts').toEqual({ V: 26, E: 48, F: 24 });
    expect(quadCounts(8, 12, 6, 24, 3), 'level 3 counts').toEqual({ V: 386, E: 768, F: 384 });
    none(schemeProblems(), 'loop and simple subdivision');
  }, SLOW);

  it(`${AC[3]} levels: 4 is refused at check, naming the item and levels, with 0 builds`, () => {
    const doc = sceneDoc('Four levels', { deep4: simpleCube(4) });
    const [reply, geometry] = runShow(bin(), scenario(dir(), [DOC.b], [show(DOC.b, doc), geometryCall(DOC.b, ['deep4'])]));
    const problems = refusalProblems(dir(), reply!, 'deep4', 'levels: 4', { text: /levels/, label: 'levels' });
    const builds = geometry!['builds'];
    if (builds !== undefined && builds !== 0) problems.push(`deep4: the geometry call after the refusal reports ${shown(builds)} builds, not 0`);
    const rows = Array.isArray(geometry!['items']) ? arr(geometry!['items'], 'items') : [];
    if (rows.some((r) => isObject(r) && Array.isArray(r['positions']) && r['positions'].length > 0)) problems.push(`deep4: the refused document still built a mesh: ${shown(geometry)}`);
    none(problems, 'levels: 4');
  }, SLOW);

  it(`${AC[3]} the planted subdivide_always_catmull_clark (a subdivider that runs Catmull-Clark for every scheme) gives the tetrahedron 14 points, pulls the cube's corners in, and fails both`, () => {
    failsNaming(schemeProblems('subdivide_always_catmull_clark'), ['tetra: 14 welded points', 'cube1:', "off the cube's surface"], 'the planted subdivide_always_catmull_clark');
  }, SLOW);
});
