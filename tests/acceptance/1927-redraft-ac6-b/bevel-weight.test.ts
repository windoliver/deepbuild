import { describe, expect, it } from 'vitest';
import { AC6, SLOW, admitted, failsNaming, fmt, geometryCall, meshRow, none, runShow, scenario, sceneDoc, show, triArea, useDir, useShow, type JsonObject, type MeshRow, type ShowPlanted, type V3 } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const WIDTH = 0.1;
const SIZE = 1;
const ON = 1e-9;
const REL = 1e-9;
const AXES = ['x', 'y', 'z'] as const;

type Rule = 'lesser' | 'larger' | 'unscaled';
type Wear = (y: number) => number;
interface Plane { name: string; axis: number; at: number }

const TOP: Plane = { name: 'top', axis: 1, at: SIZE };
const BOTTOM: Plane = { name: 'bottom', axis: 1, at: 0 };
const SIDES: Plane[] = [
  { name: 'side', axis: 0, at: SIZE / 2 }, { name: 'side', axis: 0, at: -SIZE / 2 },
  { name: 'side', axis: 2, at: SIZE / 2 }, { name: 'side', axis: 2, at: -SIZE / 2 },
];
const ALL: Plane[] = [TOP, BOTTOM, ...SIDES];

const ONE_BELOW: Wear = (y) => (y > 0 ? 1 : 0);
const HALF_BELOW: Wear = (y) => (y > 0 ? 1 : 0.5);

const CORNERS: V3[] = [];
for (const x of [-SIZE / 2, SIZE / 2]) for (const y of [0, SIZE]) for (const z of [-SIZE / 2, SIZE / 2]) CORNERS.push([x, y, z]);
const EDGES: [V3, V3][] = [];
CORNERS.forEach((a, i) => CORNERS.slice(i + 1).forEach((b) => { if (a.filter((v, k) => v !== b[k]).length === 1) EDGES.push([a, b]); }));

function edgeWidth(a: number, b: number, rule: Rule): number {
  const value = rule === 'larger' ? Math.max(a, b) : Math.min(a, b);
  if (!(value > 0)) return 0;
  return rule === 'unscaled' ? WIDTH : WIDTH * Math.min(value, 1);
}

function keptArea(plane: Plane, wear: Wear, rule: Rule): number {
  const inPlane = EDGES.filter(([a, b]) => a[plane.axis] === plane.at && b[plane.axis] === plane.at);
  const [b, c] = [0, 1, 2].filter((k) => k !== plane.axis) as [number, number];
  const shrunk = (along: number): number =>
    SIZE - inPlane.filter(([p, q]) => p[along] !== q[along]).reduce((s, [p, q]) => s + edgeWidth(wear(p[1]), wear(q[1]), rule), 0);
  return shrunk(b) * shrunk(c);
}

const label = (p: Plane): string => `the ${p.name} plane ${AXES[p.axis]} = ${fmt(p.at)}`;

function planeArea(g: MeshRow, p: Plane): number {
  let area = 0;
  for (let t = 0; 3 * t < g.indices.length; t++) {
    const tri = [0, 1, 2].map((k) => g.positions[g.indices[3 * t + k]!]!) as [V3, V3, V3];
    if (tri.every((q) => Math.abs(q[p.axis]! - p.at) <= ON)) area += triArea(...tri);
  }
  return area;
}

function areaProblems(g: MeshRow, planes: Plane[], want: (p: Plane) => number): string[] {
  return planes.flatMap((p) => {
    const area = planeArea(g, p);
    const w = want(p);
    return Math.abs(area - w) <= REL * w ? [] : [`${g.id}: ${label(p)} keeps ${fmt(area)} m², not ${fmt(w)} m² within ${REL} relative`];
  });
}

const store = (field: string): JsonObject => ({ kind: 'mod.store@1', params: { name: 'wear', domain: 'point', type: 'f32', field } });
const bevel: JsonObject = { kind: 'mod.bevel@1', params: { width: WIDTH, limit: 'weight', weight: 'wear' } };

function weightProblems(planted?: ShowPlanted): string[] {
  const doc = sceneDoc('Bevels sized by a stored point weight', {
    wear_top: { kind: 'slab@1', params: { size: [SIZE, SIZE, SIZE] }, modifiers: [store('y'), bevel] },
    wear_half: { kind: 'slab@1', params: { size: [SIZE, SIZE, SIZE] }, modifiers: [store('0.5 + 0.5 * y'), bevel] },
  });
  const [shownReply, built] = runShow(bin(), scenario(dir(), [show(doc), geometryCall(['wear_top', 'wear_half'])], planted));
  admitted(shownReply!, 'the weighted bevels');
  const top = meshRow(built!, 'wear_top', 'the cube with wear 1 on top and 0 below');
  const half = meshRow(built!, 'wear_half', 'the cube with wear 1 on top and 0.5 below');
  return [
    ...areaProblems(top, [TOP, BOTTOM], (p) => keptArea(p, ONE_BELOW, 'lesser')),
    ...areaProblems(half, ALL, (p) => keptArea(p, HALF_BELOW, 'lesser')),
  ];
}

describe(`${AC6} bevel limit: weight reads a stored point attribute`, () => {
  it(`${AC6} wear 1 on top and 0 below keeps 0.64 m² in the top plane and 1 m² in the bottom plane; wear 1 on top and 0.5 below keeps 0.64 m² on top, 0.81 m² below and 0.765 m² in each side plane, each within 1e-9 relative`, () => {
    expect(EDGES.length, 'the cube has 12 edges').toBe(12);
    expect(keptArea(TOP, ONE_BELOW, 'lesser'), '(1 − 2 × 0.1)²').toBeCloseTo(0.64, 12);
    expect(keptArea(BOTTOM, ONE_BELOW, 'lesser'), 'no bottom edge beveled').toBeCloseTo(1, 12);
    expect(keptArea(TOP, HALF_BELOW, 'lesser'), '(1 − 2 × 0.1)²').toBeCloseTo(0.64, 12);
    expect(keptArea(BOTTOM, HALF_BELOW, 'lesser'), '(1 − 2 × 0.05)²').toBeCloseTo(0.81, 12);
    for (const s of SIDES) expect(keptArea(s, HALF_BELOW, 'lesser'), `${label(s)}: (1 − 0.1 − 0.05) × (1 − 2 × 0.05)`).toBeCloseTo(0.85 * 0.9, 12);
    expect(0.85 * 0.9).toBeCloseTo(0.765, 12);
    none(weightProblems(), 'the weighted bevels');
  }, SLOW);

  it(`${AC6} the planted bevel_weight_larger (an edge takes the larger of its two values) leaves 0.68 m² in each side plane and fails, naming each side plane`, () => {
    for (const s of SIDES) expect(keptArea(s, HALF_BELOW, 'larger'), `${label(s)}: (1 − 0.1 − 0.05) × (1 − 2 × 0.1)`).toBeCloseTo(0.68, 12);
    failsNaming(weightProblems('bevel_weight_larger'), [...SIDES.map((s) => `wear_half: ${label(s)} keeps`), 'not 0.765 m²'], 'the planted bevel_weight_larger');
  }, SLOW);

  it(`${AC6} the planted bevel_weight_unscaled (an edge whose value is above 0 bevels at the full width) leaves 0.64 m² in the bottom plane and fails, naming the bottom plane`, () => {
    expect(keptArea(BOTTOM, HALF_BELOW, 'unscaled'), '(1 − 2 × 0.1)²').toBeCloseTo(0.64, 12);
    failsNaming(weightProblems('bevel_weight_unscaled'), [`wear_half: ${label(BOTTOM)} keeps`, 'not 0.81 m²'], 'the planted bevel_weight_unscaled');
  }, SLOW);
});
