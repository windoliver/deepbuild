import { describe, expect, it } from 'vitest';
import { AC, DOC, SLOW, admitted, failsNaming, geometryCall, meshRow, none, runShow, scenario, sceneDoc, show, useDir, useShow, type JsonObject, type MeshRow, type ShowPlanted } from './helpers.ts';
import { add, angle, cross, degrees, dist, dot, fmt, fmtV, scale, sub, triAt, triNormal, unit, weld, weldKey, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const DEG = 0.001;
const LEG_A = 4;
const LEG_B = 3;
const DEPTH = 1;
const SIDES = 12;
type Weight = 'area' | 'angle' | 'both';
const WEIGHTS: Weight[] = ['area', 'angle', 'both'];
const ISSUE_DEGREES: Record<Weight, number> = { area: 26.565, angle: 57.067, both: 50.671 };
const CORNER = 'the cap corner between the 4 m leg and the 5 m side';

const prism = (normals: JsonObject): JsonObject => ({
  kind: 'extrude@1',
  params: { outline: [[0, 0], [LEG_A, 0], [0, LEG_B]], depth: DEPTH, shade: 'flat' },
  modifiers: [{ kind: 'mod.normals@1', params: normals }],
});
const latheParams = { outline: [[1, 0], [1, 1]], segments: SIDES, caps: 'flat' };
const latheByModifier = (a: number): JsonObject => ({ kind: 'lathe@1', params: latheParams, modifiers: [{ kind: 'mod.normals@1', params: { mode: 'by_angle', angle: a } }] });
const latheByShade = (a: number): JsonObject => ({ kind: 'lathe@1', params: { ...latheParams, shade: { by_angle: { angle: a } } } });

interface Cap { O: V3; A: V3; B: V3; normal: V3 }
const near = (x: number, y: number): boolean => Math.abs(x - y) < 1e-6;
function capsOf(points: V3[]): Cap[] | string {
  if (points.length !== 6) return `the prism has ${points.length} welded points, not 6`;
  const triples: V3[][] = [];
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) for (let k = j + 1; k < 6; k++) {
    const t = [points[i]!, points[j]!, points[k]!];
    const sides = [dist(t[0]!, t[1]!), dist(t[1]!, t[2]!), dist(t[2]!, t[0]!)].sort((x, y) => x - y);
    if (near(sides[0]!, LEG_B) && near(sides[1]!, LEG_A) && near(sides[2]!, Math.hypot(LEG_A, LEG_B))) triples.push(t);
  }
  if (triples.length !== 2) return `the prism's welded points hold ${triples.length} 3-4-5 caps, not 2`;
  const centre = (t: V3[]): V3 => scale(t.reduce((s, p) => add(s, p), [0, 0, 0] as V3), 1 / 3);
  return triples.map((t, i) => {
    const corner = (a: number, b: number): V3 => t.find((p) => t.filter((q) => q !== p).map((q) => dist(p, q)).sort((x, y) => x - y).every((d, k) => near(d, [a, b][k]!)))!;
    return { O: corner(LEG_B, LEG_A), A: corner(LEG_A, Math.hypot(LEG_A, LEG_B)), B: corner(LEG_B, Math.hypot(LEG_A, LEG_B)), normal: unit(sub(centre(t), centre(triples[1 - i]!))) };
  });
}

function weightedCornerNormal(cap: Cap, weight: Weight): V3 {
  const outward = (from: V3, to: V3, away: V3): V3 => {
    const n = unit(cross(sub(to, from), cap.normal));
    return dot(n, sub(away, from)) > 0 ? scale(n, -1) : n;
  };
  const faces = [
    { normal: cap.normal, area: (LEG_A * LEG_B) / 2, corner: angle(sub(cap.O, cap.A), sub(cap.B, cap.A)) },
    { normal: outward(cap.O, cap.A, cap.B), area: LEG_A * DEPTH, corner: Math.PI / 2 },
    { normal: outward(cap.A, cap.B, cap.O), area: Math.hypot(LEG_A, LEG_B) * DEPTH, corner: Math.PI / 2 },
  ];
  const w = (f: (typeof faces)[number]): number => (weight === 'area' ? f.area : weight === 'angle' ? f.corner : f.area * f.corner);
  return unit(faces.reduce((s, f) => add(s, scale(f.normal, w(f))), [0, 0, 0] as V3));
}

const PRISM_IDS: Record<Weight, string> = { area: 'prism_area', angle: 'prism_angle', both: 'prism_both' };
const sideTurn = 360 / SIDES;
const expectedSideTurn = (a: number): number => (sideTurn > a ? 0 : sideTurn / 2);

function weightProblems(g: MeshRow, weight: Weight): string[] {
  const caps = capsOf(weld(g.positions).points);
  if (typeof caps === 'string') return [`${g.id}: ${caps}`];
  const out: string[] = [];
  for (const cap of caps) {
    const want = degrees(angle(weightedCornerNormal(cap, weight), cap.normal));
    g.positions.forEach((p, i) => {
      if (weldKey(p) !== weldKey(cap.A)) return;
      const got = degrees(angle(g.normals[i]!, cap.normal));
      if (Math.abs(got - want) > DEG) out.push(`${g.id}: ${CORNER} at ${fmtV(p)} has a normal ${fmt(got)}° from the cap's under weight: ${weight}, not ${fmt(want)}° within ${DEG}°`);
    });
  }
  return out;
}

function keepSharpProblems(g: MeshRow): string[] {
  const out: string[] = [];
  for (let t = 0; 3 * t < g.indices.length; t++) {
    const tri = triAt(g.indices, t);
    const face = triNormal(...(tri.map((i) => g.positions[i]!) as [V3, V3, V3]));
    for (const i of tri) {
      const off = degrees(angle(g.normals[i]!, face));
      if (off > DEG) out.push(`${g.id}: keep_sharp: true: the corner at ${fmtV(g.positions[i]!)} of triangle ${t} has a normal ${fmt(off)}° from its face's, not its face's normal`);
    }
  }
  return out;
}

function sideProblems(g: MeshRow, a: number): string[] {
  const out: string[] = [];
  const want = expectedSideTurn(a);
  let sides = 0;
  for (let t = 0; 3 * t < g.indices.length; t++) {
    const tri = triAt(g.indices, t);
    const face = unit(triNormal(...(tri.map((i) => g.positions[i]!) as [V3, V3, V3])));
    if (Math.abs(face[1]) > 1e-6) continue;
    sides++;
    for (const i of tri) {
      const n = unit(g.normals[i]!);
      const turn = degrees(angle(n, face));
      const lift = degrees(Math.asin(Math.max(-1, Math.min(1, n[1]))));
      if (Math.abs(turn - want) > DEG || Math.abs(lift) > DEG) out.push(`${g.id}: the side corner at ${fmtV(g.positions[i]!)} of triangle ${t} turns ${fmt(turn)}° from its face's normal and ${fmt(lift)}° out of the ring's plane, not ${fmt(want)}° toward the neighbouring side at angle ${a}° within ${DEG}°`);
    }
  }
  if (sides === 0) out.push(`${g.id}: has no side triangles`);
  return out;
}

function normalsProblems(planted?: ShowPlanted): string[] {
  const doc = sceneDoc('Weighted and by-angle normals', {
    ...Object.fromEntries(WEIGHTS.map((w) => [PRISM_IDS[w], prism({ mode: 'weighted', weight: w, keep_sharp: false })])),
    prism_keep: prism({ mode: 'weighted', weight: 'area', keep_sharp: true }),
    lathe29: latheByModifier(29),
    lathe31: latheByModifier(31),
    shade29: latheByShade(29),
    shade31: latheByShade(31),
  });
  const ids = [...WEIGHTS.map((w) => PRISM_IDS[w]), 'prism_keep', 'lathe29', 'lathe31', 'shade29', 'shade31'];
  const [shownReply, built] = runShow(bin(), scenario(dir(), [DOC.a], [show(DOC.a, doc), geometryCall(DOC.a, ids)], planted));
  admitted(shownReply!, 'the prisms and lathes');
  const row = (id: string): MeshRow => meshRow(built!, id, `the ${id}`);
  return [
    ...WEIGHTS.flatMap((w) => weightProblems(row(PRISM_IDS[w]), w)),
    ...keepSharpProblems(row('prism_keep')),
    ...sideProblems(row('lathe29'), 29),
    ...sideProblems(row('lathe31'), 31),
    ...sideProblems(row('shade29'), 29),
    ...sideProblems(row('shade31'), 31),
  ];
}

describe(`${AC[6]} normals weights, keep_sharp and by_angle`, () => {
  it(`${AC[6]} the prism's cap corner turns 26.565°, 57.067° and 50.671° under area, angle and both, keep_sharp keeps every face normal, and by_angle and shade: by_angle keep the 12-sided lathe's side corners at 29° and turn them 15° at 31°`, () => {
    const cap: Cap = { O: [0, 0, DEPTH], A: [LEG_A, 0, DEPTH], B: [0, LEG_B, DEPTH], normal: [0, 0, 1] };
    for (const w of WEIGHTS) expect(Math.abs(degrees(angle(weightedCornerNormal(cap, w), cap.normal)) - ISSUE_DEGREES[w]), `the ${w} rule gives ${ISSUE_DEGREES[w]}°`).toBeLessThan(DEG);
    expect([expectedSideTurn(29), expectedSideTurn(31)], 'by_angle on 30° sides keeps them at 29° and turns them halfway at 31°').toEqual([0, 15]);
    none(normalsProblems(), 'the prisms and lathes');
  }, SLOW);

  it(`${AC[6]} the planted normals_area_only (weights by area alone) fails, naming the corner`, () => {
    failsNaming(normalsProblems('normals_area_only'), [`prism_angle: ${CORNER} at (`, `prism_both: ${CORNER} at (`], 'the planted normals_area_only');
  }, SLOW);

  it(`${AC[6]} the planted normals_ignore_keep_sharp (keep_sharp ignored) fails, naming the corner`, () => {
    failsNaming(normalsProblems('normals_ignore_keep_sharp'), ['prism_keep: keep_sharp: true: the corner at ('], 'the planted normals_ignore_keep_sharp');
  }, SLOW);

  it(`${AC[6]} the planted normals_split_at_30 (splits at a fixed 30°) fails, naming the corner`, () => {
    failsNaming(normalsProblems('normals_split_at_30'), ['lathe31: the side corner at ('], 'the planted normals_split_at_30');
  }, SLOW);
});
