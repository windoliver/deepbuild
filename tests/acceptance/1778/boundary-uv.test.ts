import { describe, expect, it } from 'vitest';
import { AC, DOC, SLOW, admitted, failsNaming, geometryCall, meshRow, none, pointAttribute, runShow, scenario, sceneDoc, show, uv0Of, useDir, useShow, type JsonObject, type MeshRow, type ShowPlanted } from './helpers.ts';
import { creaseVertexValue, dist, fmt, fmtV, smoothEdgeValue, smoothVertexValue, weld, weldKey, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const POS = 1e-9;
const VAL = 1e-6;
const RADIUS = 0.5;
const HEIGHTS = [0, 1, 3] as const;
const MODES = ['linear', 'keep_corners', 'smooth'] as const;
type Mode = (typeof MODES)[number];
const TUBE = (mode: Mode): string => `tube_${mode}`;

const subdivide = (params: JsonObject): JsonObject => ({ kind: 'mod.subdivide@1', params: { levels: 1, ...params } });
const plate = (modifiers: JsonObject[]): JsonObject => ({ kind: 'plate@1', params: { grid: [3, 3], size: [3, 3] }, modifiers });
const tube = (mode: Mode): JsonObject => ({
  kind: 'lathe@1',
  params: { outline: HEIGHTS.map((y) => [RADIUS, y, true]), caps: 'none', uv0: { cylinder: { axis: 'y' } } },
  modifiers: [
    { kind: 'mod.store@1', params: { name: 'distance', domain: 'point', type: 'f32', field: 'distance' } },
    subdivide({ uv: mode }),
  ],
});

const mean2 = (a: number, b: number): number => (a + b) / 2;
function middleRing(f: (y: number) => number): { vertex: number; edge: number } {
  const [f0, f1, f3] = HEIGHTS.map(f) as [number, number, number];
  const below = mean2(f0, f1); const above = mean2(f1, f3);
  return {
    vertex: smoothVertexValue(f1, [below, below, above, above], [f1, f1, below, above]),
    edge: smoothEdgeValue(f1, f1, below, above),
  };
}
const height = (y: number): number => y;
const distance = (y: number): number => Math.hypot(RADIUS, y);
const SMOOTH_V = middleRing(height);
const SMOOTH_D = middleRing(distance);
const WANT: Record<Mode, { v: number; d: number; seam: number }> = {
  linear: { v: height(1), d: distance(1), seam: 0 },
  keep_corners: { v: SMOOTH_V.vertex, d: SMOOTH_D.vertex, seam: 0 },
  smooth: { v: SMOOTH_V.vertex, d: SMOOTH_D.vertex, seam: creaseVertexValue(0, 0, height(1)) },
};

function plateProblems(ref: MeshRow, sharp: MeshRow, smooth: MeshRow): string[] {
  const out: string[] = [];
  const points = weld(ref.positions).points;
  const lo = [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k]!))) as V3;
  const hi = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k]!))) as V3;
  const inPlane = [0, 1, 2].filter((k) => hi[k]! - lo[k]! > POS) as [number, number];
  const spacing = (k: number): number => (hi[k]! - lo[k]!) / 3;
  const sharpPoints = weld(sharp.positions).points;
  const smoothPoints = weld(smooth.positions).points;
  for (const ca of [0, 1]) for (const cb of [0, 1]) {
    const corner = [...lo] as V3;
    const [a, b] = inPlane;
    corner[a] = ca ? hi[a]! : lo[a]!;
    corner[b] = cb ? hi[b]! : lo[b]!;
    const towardA = [...corner] as V3; towardA[a] = corner[a]! + (ca ? -1 : 1) * spacing(a);
    const towardB = [...corner] as V3; towardB[b] = corner[b]! + (cb ? -1 : 1) * spacing(b);
    const moved = [0, 1, 2].map((k) => creaseVertexValue(towardA[k]!, corner[k]!, towardB[k]!)) as V3;
    const kept = Math.min(...sharpPoints.map((p) => dist(p, corner)));
    if (kept > POS) out.push(`boundary: sharp_corners: plate_sharp's corner ${fmtV(corner)} moved; the nearest point is ${fmt(kept)} m away`);
    const to = Math.min(...smoothPoints.map((p) => dist(p, moved)));
    if (to > POS) out.push(`boundary: smooth: plate_smooth's corner ${fmtV(corner)} should move 0.125 m in along both sides to ${fmtV(moved)}, but the nearest point is ${fmt(to)} m away`);
  }
  return out;
}

function tubeProblems(g: MeshRow, mode: Mode): string[] {
  const out: string[] = [];
  const want = WANT[mode];
  const uv = uv0Of(g, `the tube under uv ${mode}`);
  const middle = g.positions.map((p, i) => [p, i] as const).filter(([p]) => p[1] > 0.75 && p[1] < 1.5).map(([, i]) => i);
  if (middle.length === 0) out.push(`uv: ${mode}: ${g.id} has no middle ring between y = 0.75 and 1.5 m`);
  const offV = middle.filter((i) => Math.abs(uv[i]![1] - want.v) > VAL);
  if (offV.length) out.push(`uv: ${mode}: ${g.id}'s middle ring reads v = ${fmt(uv[offV[0]!]![1])} at ${fmtV(g.positions[offV[0]!]!)} (${offV.length} of ${middle.length} vertices off), not ${fmt(want.v)} within ${VAL}`);
  const values = pointAttribute(g, 'distance');
  if (typeof values === 'string') out.push(`under uv ${mode}: ${g.id} lost the point attribute distance through subdivide: ${values}`);
  else {
    const offD = middle.filter((i) => Math.abs(values[i]! - want.d) > VAL);
    if (offD.length) out.push(`under uv ${mode}: ${g.id}'s point attribute distance reads ${fmt(values[offD[0]!]!)} on its middle ring at ${fmtV(g.positions[offD[0]!]!)} (${offD.length} of ${middle.length} vertices off), not ${fmt(want.d)} within ${VAL}`);
  }
  const byPoint = new Map<string, number[]>();
  g.positions.forEach((p, i) => byPoint.set(weldKey(p), [...(byPoint.get(weldKey(p)) ?? []), i]));
  const seam = [...byPoint.values()].filter((vs) => new Set(vs.map((i) => weldKey(uv[i]!))).size > 1);
  if (seam.length === 0) { out.push(`uv: ${mode}: ${g.id} has no UV seam`); return out; }
  const bottom = seam.reduce((lowest, vs) => (g.positions[vs[0]!]![1] < g.positions[lowest[0]!]![1] ? vs : lowest));
  for (const i of bottom) {
    if (Math.abs(uv[i]![1] - want.seam) > VAL) out.push(`uv: ${mode}: the bottom end of ${g.id}'s UV seam at ${fmtV(g.positions[i]!)} reads v = ${fmt(uv[i]![1])}, not ${fmt(want.seam)} within ${VAL}`);
  }
  return out;
}

function ruleProblems(planted?: ShowPlanted): string[] {
  const doc = sceneDoc('Boundary and UV rules', {
    plate_ref: plate([]),
    plate_sharp: plate([subdivide({ boundary: 'sharp_corners' })]),
    plate_smooth: plate([subdivide({ boundary: 'smooth' })]),
    ...Object.fromEntries(MODES.map((m) => [TUBE(m), tube(m)])),
  });
  const ids = ['plate_ref', 'plate_sharp', 'plate_smooth', ...MODES.map(TUBE)];
  const [shownReply, built] = runShow(bin(), scenario(dir(), [DOC.a], [show(DOC.a, doc), geometryCall(DOC.a, ids)], planted));
  admitted(shownReply!, 'the plates and tubes');
  const row = (id: string): MeshRow => meshRow(built!, id, `the ${id}`);
  return [
    ...plateProblems(row('plate_ref'), row('plate_sharp'), row('plate_smooth')),
    ...MODES.flatMap((m) => tubeProblems(row(TUBE(m)), m)),
  ];
}

describe(`${AC[5]} boundary and uv rules`, () => {
  it(`${AC[5]} sharp_corners keeps the plate's corners and smooth moves them 0.125 m in; the tube reads v = 1 and 1.118034 on its middle ring under linear, 1.125 and 1.281198 under keep_corners and smooth, and v = 0, 0 and 0.125 at its seam's bottom end`, () => {
    expect(creaseVertexValue(0.5, 1.5, 1.5) - 1.5,'the edge-only rule moves a plate corner 0.125 m in along a side').toBeCloseTo(-0.125, 12);
    expect(WANT.linear.v, 'linear').toBeCloseTo(1, 12);
    expect(Math.abs(WANT.linear.d - 1.118034), 'linear keeps the attribute at 1.118034').toBeLessThan(VAL);
    expect(WANT.keep_corners.v, 'the smooth rule on the middle ring').toBeCloseTo(1.125, 12);
    expect(SMOOTH_V.edge, 'the smooth rule on the middle ring\'s edge points').toBeCloseTo(1.125, 12);
    expect(Math.abs(SMOOTH_D.vertex - 1.281198), 'the smooth rule gives the attribute 1.281198').toBeLessThan(VAL);
    expect(Math.abs(SMOOTH_D.edge - 1.281198), 'the smooth rule gives the attribute 1.281198 on the edge points').toBeLessThan(VAL);
    expect(WANT.smooth.seam, 'the edge-only rule on the seam\'s bottom corner').toBeCloseTo(0.125, 12);
    none(ruleProblems(), 'the plates and tubes');
  }, SLOW);

  it(`${AC[5]} the planted subdivide_ignores_boundary (boundary ignored) fails, naming the field`, () => {
    failsNaming(ruleProblems('subdivide_ignores_boundary'), ['boundary: '], 'the planted subdivide_ignores_boundary');
  }, SLOW);

  it(`${AC[5]} the planted subdivide_ignores_uv (uv ignored) fails, naming the field`, () => {
    failsNaming(ruleProblems('subdivide_ignores_uv'), ['uv: '], 'the planted subdivide_ignores_uv');
  }, SLOW);

  it(`${AC[5]} the planted subdivide_drops_point_attribute (the point attribute dropped) fails, naming the field`, () => {
    failsNaming(ruleProblems('subdivide_drops_point_attribute'), ['point attribute distance'], 'the planted subdivide_drops_point_attribute');
  }, SLOW);
});
