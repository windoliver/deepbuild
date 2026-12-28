import { describe, expect, it } from 'vitest';
import { AC, DOC, SLOW, admitted, failsNaming, geometryCall, meshRow, none, runShow, scenario, sceneDoc, show, useDir, useShow, type JsonObject, type ShowPlanted } from './helpers.ts';
import { boxEdgeName, creaseSharpness, dist, edgeKey, fmt, fmtV, nearestBoxEdge, onSurface, semiSharpCatmullClark, slabBounds, slabBox, weld, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const TOL = 1e-9;
const CUBE: V3 = [1, 1, 1];
const BOX = slabBounds(CUBE);
const { mesh: CAGE, top: TOP } = slabBox(CUBE);
const TOP_EDGES = TOP.map((a, i) => [a, TOP[(i + 1) % TOP.length]!] as [number, number]);
const cube = (params: JsonObject): JsonObject => ({ kind: 'slab@1', params: { size: CUBE }, modifiers: [{ kind: 'mod.subdivide@1', params }] });

const side = (p: V3, k: number): 0 | 1 => (p[k]! > (BOX.lo[k]! + BOX.hi[k]!) / 2 ? 1 : 0);
function cageEdgeName(a: number, b: number): string {
  const [p, q] = [CAGE.points[a]!, CAGE.points[b]!];
  const along = [0, 1, 2].find((k) => p[k] !== q[k])!;
  const [k1, k2] = [0, 1, 2].filter((k) => k !== along) as [number, number];
  return boxEdgeName(along, k1, side(p, k1), k2, side(p, k2));
}
const sideFaceAxis = (a: number, b: number): number => {
  const [p, q] = [CAGE.points[a]!, CAGE.points[b]!];
  return [0, 2].find((k) => p[k] === q[k])!;
};

const TOP_CREASE = semiSharpCatmullClark(CAGE, new Map(TOP_EDGES.map(([a, b]) => [edgeKey(a, b), creaseSharpness(0.2)])), 1);
const SMOOTH = semiSharpCatmullClark(CAGE, new Map(), 1);
const TOP_CORNERS = [2, 3, 6, 7];

function nearestTo(q: V3, points: V3[]): number {
  return Math.min(...points.map((p) => dist(p, q)));
}

function creaseProblems(planted?: ShowPlanted): string[] {
  const doc = sceneDoc('Semi-sharp creases and crease angles', {
    top02: cube({ levels: 1, creases: { top: 0.2 } }),
    angle60: cube({ levels: 2, crease_angle: 60 }),
    angle120: cube({ levels: 1, crease_angle: 120 }),
  });
  const ids = ['top02', 'angle60', 'angle120'];
  const [shownReply, built] = runShow(bin(), scenario(dir(), [DOC.a], [show(DOC.a, doc), geometryCall(DOC.a, ids)], planted));
  admitted(shownReply!, 'the creased cubes');
  const out: string[] = [];

  const top02 = weld(meshRow(built!, 'top02', 'the cube creased 0.2 on top').positions).points;
  for (const [a, b] of TOP_EDGES) {
    const q = TOP_CREASE.points[TOP_CREASE.edgePoint.get(edgeKey(a, b))!]!;
    const d = nearestTo(q, top02);
    if (d > TOL) out.push(`top02: ${cageEdgeName(a, b)}: its new point should be at ${fmtV(q)}, 0.075 m below the top and 0.075 m in from its side face, but the nearest point is ${fmt(d)} m away`);
  }
  for (const c of TOP_CORNERS) {
    const q = TOP_CREASE.points[c]!;
    const d = nearestTo(q, top02);
    if (d > TOL) out.push(`top02: the top corner ${fmtV(CAGE.points[c]!)} should move to ${fmtV(q)}, 2/15 m below the top and 11/60 m in from both side faces, but the nearest point is ${fmt(d)} m away`);
  }

  const angle60 = weld(meshRow(built!, 'angle60', 'the cube creased at 60°').positions).points;
  const off = angle60.filter((p) => !onSurface(p, BOX, TOL));
  const byEdge = new Map<string, V3[]>();
  for (const p of off) byEdge.set(nearestBoxEdge(p, BOX), [...(byEdge.get(nearestBoxEdge(p, BOX)) ?? []), p]);
  for (const [edge, points] of byEdge) out.push(`angle60: ${points.length} points by ${edge} are off the cube's surface, such as ${fmtV(points[0]!)}: the edge rounds though its faces meet at 90°, more than 60°`);

  const angle120 = weld(meshRow(built!, 'angle120', 'the cube creased at 120°').positions).points;
  for (let c = 0; c < 8; c++) {
    const q = SMOOTH.points[c]!;
    const d = nearestTo(q, angle120);
    if (d > TOL) out.push(`angle120: the corner ${fmtV(CAGE.points[c]!)} should move to ${fmtV(q)}, 2/9 m in from its three faces, but the nearest point is ${fmt(d)} m away`);
  }
  return out;
}

describe(`${AC[4]} semi-sharp creases and crease_angle`, () => {
  it(`${AC[4]} a 0.2 crease on top puts each top edge's new point 0.075 m below and in and each top corner 2/15 m below and 11/60 m in; crease_angle 60° keeps two levels on the surface and 120° moves each corner 2/9 m in`, () => {
    for (const [a, b] of TOP_EDGES) {
      const q = TOP_CREASE.points[TOP_CREASE.edgePoint.get(edgeKey(a, b))!]!;
      const k = sideFaceAxis(a, b);
      expect(BOX.hi[1] - q[1], `the rule's new point on ${cageEdgeName(a, b)} lies 0.075 m below the top`).toBeCloseTo(0.075, 12);
      expect(BOX.hi[k]! - Math.abs(q[k]!), `the rule's new point on ${cageEdgeName(a, b)} lies 0.075 m in from its side face`).toBeCloseTo(0.075, 12);
    }
    for (const c of TOP_CORNERS) {
      const q = TOP_CREASE.points[c]!;
      expect(BOX.hi[1] - q[1], 'the rule moves a top corner 2/15 m below the top').toBeCloseTo(2 / 15, 12);
      expect(0.5 - Math.abs(q[0]), 'the rule moves a top corner 11/60 m in along x').toBeCloseTo(11 / 60, 12);
      expect(0.5 - Math.abs(q[2]), 'the rule moves a top corner 11/60 m in along z').toBeCloseTo(11 / 60, 12);
    }
    for (let c = 0; c < 8; c++) {
      const q = SMOOTH.points[c]!;
      expect([0, 1, 2].map((k) => Math.min(q[k]! - BOX.lo[k]!, BOX.hi[k]! - q[k]!)), 'the smooth rule moves each corner 2/9 m in from its three faces').toEqual([0, 1, 2].map(() => expect.closeTo(2 / 9, 12)));
    }
    none(creaseProblems(), 'the creased cubes');
  }, SLOW);

  it(`${AC[4]} the planted subdivide_crease_fraction_sharp (every crease above 0 treated as sharp) leaves the edge point on the top edge and fails, naming the edge`, () => {
    failsNaming(creaseProblems('subdivide_crease_fraction_sharp'), [`top02: ${cageEdgeName(TOP_EDGES[0]![0], TOP_EDGES[0]![1])}: its new point`], 'the planted subdivide_crease_fraction_sharp');
  }, SLOW);

  it(`${AC[4]} the planted subdivide_ignores_crease_angle (crease_angle ignored) rounds the 60° cube and fails, naming the edge`, () => {
    failsNaming(creaseProblems('subdivide_ignores_crease_angle'), ['angle60:', 'by the edge along', "off the cube's surface"], 'the planted subdivide_ignores_crease_angle');
  }, SLOW);
});
