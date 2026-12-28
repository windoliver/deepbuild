import { describe, expect, it } from 'vitest';
import { AC, SLOW, admitted, builtCounts, checkRefusal, countProblems, docId, facesOf, failsNaming, geometryCall, meshRow, namesField, none, runShow, scenario, sceneDoc, show, useDir, useShow, type ShowPlanted } from './helpers.ts';
import { BUILT, VERTEX_REFUSALS, WIDTH } from './fixtures.ts';
import { fmt, triArea, triAt, volumeOf, weld, weldedTriangles, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const REL = 1e-6;
const VOLUME = 1 - (8 * WIDTH ** 3) / 6;
const SQUARE = 1 - 4 * (WIDTH ** 2 / 2);
const TRIANGLE = (Math.sqrt(3) / 2) * WIDTH ** 2;
const close = (got: number, want: number): boolean => Math.abs(got - want) <= REL * want;

function vertexProblems(planted?: ShowPlanted): string[] {
  const docs = [docId(40), ...VERTEX_REFUSALS.map((_, k) => docId(41 + k))];
  const calls = [
    show(docs[0]!, sceneDoc('A cube with its corners cut', { cube_cut: BUILT['cube_cut']! })), geometryCall(docs[0]!, ['cube_cut']),
    ...VERTEX_REFUSALS.flatMap((r, k) => [show(docs[k + 1]!, sceneDoc(r.what, { [r.id]: r.item })), geometryCall(docs[k + 1]!, [r.id])]),
  ];
  const replies = runShow(bin(), scenario(dir(), docs, calls, planted));
  admitted(replies[0]!, 'the cube with its corners cut');
  const g = meshRow(replies[1]!, 'cube_cut', 'the cube with its corners cut');
  const out = countProblems('cube_cut', builtCounts(g, 'cube_cut'), { V: 24, E: 36, F: 14 }, 'built');
  const w = weld(g.positions);
  const volume = Math.abs(volumeOf(w.points, weldedTriangles(g.indices, w.ids)));
  if (!close(volume, VOLUME)) out.push(`cube_cut: holds ${fmt(volume)} m³, not ${fmt(VOLUME)} m³ within 1e-6 relative`);
  const faces = facesOf(g, 'cube_cut');
  const area = new Map<number, number>();
  faces.forEach((f, t) => area.set(f, (area.get(f) ?? 0) + triArea(...(triAt(g.indices, t).map((i) => g.positions[i]!) as [V3, V3, V3]))));
  const areas = [...area.values()];
  const squares = areas.filter((a) => close(a, SQUARE)).length;
  const triangles = areas.filter((a) => close(a, TRIANGLE)).length;
  if (squares !== 6) out.push(`cube_cut: ${squares} faces of ${fmt(SQUARE)} m², not 6; its face areas are ${areas.map(fmt).join(', ')}`);
  if (triangles !== 8) out.push(`cube_cut: ${triangles} triangles of ${fmt(TRIANGLE)} m², not 8; its face areas are ${areas.map(fmt).join(', ')}`);
  VERTEX_REFUSALS.forEach((r, k) => out.push(...checkRefusal(dir(), replies[2 * k + 2]!, replies[2 * k + 3]!, r.id, r.what, 'bevel.vertices', (i) => namesField(i, r.field), `field ${r.field}`)));
  return out;
}

describe(`${AC[5]} vertex cuts`, () => {
  it(`${AC[5]} affect: vertices cuts the cube's 8 corners into 24 points, 36 edges and 14 faces holding 0.998667 m³, six faces of 0.98 m² and eight triangles of 0.0086603 m², and segments: 2 or limit: angle is refused with bevel.vertices naming the field`, () => {
    expect(VOLUME, '1 − 8 × 0.1³ ÷ 6').toBeCloseTo(0.998667, 6);
    expect(SQUARE, '1 − 4 × 0.1² ÷ 2').toBeCloseTo(0.98, 12);
    expect(TRIANGLE, '(√3 ÷ 2) × 0.01').toBeCloseTo(0.0086603, 7);
    none(vertexProblems(), 'the vertex cuts');
  }, SLOW);

  it(`${AC[5]} the planted bevel_vertices_cut_edges (a bevel that cuts the edges instead) builds 26 faces and fails, naming the count`, () => {
    failsNaming(vertexProblems('bevel_vertices_cut_edges'), ['cube_cut: 26 faces built, not 14'], 'the planted bevel_vertices_cut_edges');
  }, SLOW);
});
