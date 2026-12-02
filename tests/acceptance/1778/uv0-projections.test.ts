import { describe, expect, it } from 'vitest';
import { AC, DOC, SLOW, admitted, failsNaming, geometryCall, meshRow, none, runShow, scenario, sceneDoc, show, uv0Of, useDir, useShow, type JsonObject, type MeshRow, type ShowPlanted } from './helpers.ts';
import { fmt, triAt, triNormal, unit, uvStretch, type V2, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const SLAB: V3 = [2, 0.5, 3];
const SPAN = 1e-9;
const DENSITY = 0.03;
const RADIUS = 0.5;

interface SpanCase { id: string; uv0: JsonObject; uvScale: number; unitMetres: number; want: [number, number] }
const SPANS: SpanCase[] = [
  { id: 'planar', uv0: { planar: { axis: 'y' } }, uvScale: 0.5, unitMetres: 0.5, want: [4, 6] },
  { id: 'boxed', uv0: { box: { size: 0.25 } }, uvScale: 1, unitMetres: 0.25 * 1, want: [8, 12] },
];
const topSpans = (c: SpanCase): [number, number] => [SLAB[0] / c.unitMetres, SLAB[2] / c.unitMetres];

function topFaceSpanProblems(g: MeshRow, c: SpanCase): string[] {
  const uv = uv0Of(g, `the ${g.id} slab`);
  const top = new Set<number>();
  for (let t = 0; 3 * t < g.indices.length; t++) {
    const tri = triAt(g.indices, t);
    if (tri.every((i) => Math.abs(g.positions[i]![1] - SLAB[1]) <= 1e-9)) tri.forEach((i) => top.add(i));
  }
  if (top.size === 0) return [`${g.id}: has no top face at y = ${SLAB[1]}`];
  const span = (k: 0 | 1): number => Math.max(...[...top].map((i) => uv[i]![k])) - Math.min(...[...top].map((i) => uv[i]![k]));
  const got = [span(0), span(1)].sort((a, b) => a - b) as [number, number];
  const want = [...c.want].sort((a, b) => a - b) as [number, number];
  return got.every((x, k) => Math.abs(x - want[k]!) <= SPAN) ? [] : [`${g.id}: its top face spans ${fmt(got[0])} by ${fmt(got[1])} UV units, not ${want[0]} by ${want[1]} within ${SPAN}`];
}

function densityProblems(g: MeshRow, picks: (tri: [V3, V3, V3]) => boolean, what: string): string[] {
  const uv = uv0Of(g, `the ${g.id}`);
  let checked = 0; const off: string[] = [];
  for (let t = 0; 3 * t < g.indices.length; t++) {
    const tri = triAt(g.indices, t);
    const p = tri.map((i) => g.positions[i]!) as [V3, V3, V3];
    if (!picks(p)) continue;
    checked++;
    const s = uvStretch(p, tri.map((i) => uv[i]!) as [V2, V2, V2]);
    if (s.some((x) => Math.abs(x - 1) > DENSITY)) off.push(`triangle ${t} stretches ${fmt(s[0])} and ${fmt(s[1])} UV units per metre`);
  }
  if (checked === 0) return [`${g.id}: has no ${what}`];
  return off.length ? [`${g.id}: ${off.length} of its ${checked} ${what} are off one UV unit per metre by more than 3%, such as ${off[0]}`] : [];
}

function projectionProblems(planted?: ShowPlanted): string[] {
  const doc = sceneDoc('uv0 projections in metres', {
    ...Object.fromEntries(SPANS.map((c) => [c.id, { kind: 'slab@1', params: { size: SLAB, uv0: c.uv0, uv_scale: c.uvScale } }])),
    can: { kind: 'lathe@1', params: { outline: [[RADIUS, 0], [RADIUS, 1]], segments: 32, uv0: 'natural' } },
    globe: { kind: 'ball@1', params: { radius: RADIUS, segments: 32, uv0: 'sphere' } },
  });
  const ids = [...SPANS.map((c) => c.id), 'can', 'globe'];
  const [shownReply, built] = runShow(bin(), scenario(dir(), [DOC.a], [show(DOC.a, doc), geometryCall(DOC.a, ids)], planted));
  admitted(shownReply!, 'the uv0 projections');
  const row = (id: string): MeshRow => meshRow(built!, id, `the ${id}`);
  const globe = row('globe');
  const ys = globe.positions.map((p) => p[1]);
  const equator = (Math.max(...ys) + Math.min(...ys)) / 2;
  return [
    ...SPANS.flatMap((c) => topFaceSpanProblems(row(c.id), c)),
    ...densityProblems(row('can'), (p) => Math.abs(unit(triNormal(...p))[1]) < 1e-6, 'side triangles'),
    ...densityProblems(globe, (p) => p.some((q) => Math.abs(q[1] - equator) <= 1e-9), 'triangles with a corner on the equator'),
  ];
}

describe(`${AC[7]} uv0 planar, box size, natural and sphere in metres`, () => {
  it(`${AC[7]} planar at uv_scale 0.5 spans 4 by 6 and box size 0.25 spans 8 by 12 across the slab's top, and natural on the lathe and sphere on the ball keep one UV unit per metre within 3%`, () => {
    for (const c of SPANS) expect(topSpans(c), `${c.id}: the rule's spans`).toEqual(c.want);
    none(projectionProblems(), 'the uv0 projections');
  }, SLOW);

  it(`${AC[7]} the planted uv0_normalized_per_part (uv0 normalized to 0..1 on each part) fails every span and density, naming the part`, () => {
    failsNaming(projectionProblems('uv0_normalized_per_part'), ['planar: its top face spans', 'boxed: its top face spans', 'can: ', 'globe: '], 'the planted uv0_normalized_per_part');
  }, SLOW);
});
