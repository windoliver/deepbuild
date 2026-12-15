import { describe, expect, it } from 'vitest';
import { AC6, SLOW, admitted, failsNaming, fmt, geometryCall, meshRow, none, pointAttribute, runShow, scenario, sceneDoc, show, triArea, useDir, useShow, type JsonObject, type MeshRow, type ShowPlanted, type V3 } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const WIDTH = 0.1;
const SIZE = 1;
const ON = 1e-9;
const REL = 1e-9;
const TOP = 1;
const LOW = { none: 0, half: 0.5 } as const;
const FIELD = { none: 'y', half: '0.5 + 0.5 * y' } as const;

type Rule = { combine: (a: number, b: number) => number; scaled: boolean };
const RULE: Rule = { combine: Math.min, scaled: true };
const LARGER: Rule = { combine: Math.max, scaled: true };
const UNSCALED: Rule = { combine: Math.min, scaled: false };

function edgeWidth(a: number, b: number, rule: Rule): number {
  const value = rule.combine(a, b);
  if (value <= 0) return 0;
  return rule.scaled ? WIDTH * Math.min(value, 1) : WIDTH;
}

interface Plane { name: string; axis: number; at: number; label: string }
const AXES = 'xyz';
const plane = (name: string, axis: number, at: number): Plane => ({ name, axis, at, label: `the ${name} plane ${AXES[axis]} = ${fmt(at)}` });
const TOP_PLANE = plane('top', 1, SIZE);
const BOTTOM_PLANE = plane('bottom', 1, 0);
const SIDE_PLANES = [plane('side', 0, SIZE / 2), plane('side', 0, -SIZE / 2), plane('side', 2, SIZE / 2), plane('side', 2, -SIZE / 2)];

function keptArea(p: Plane, top: number, low: number, rule: Rule): number {
  const wt = edgeWidth(top, top, rule);
  const wb = edgeWidth(low, low, rule);
  const wv = edgeWidth(top, low, rule);
  if (p.name === 'top') return (SIZE - 2 * wt) ** 2;
  if (p.name === 'bottom') return (SIZE - 2 * wb) ** 2;
  return (SIZE - 2 * wv) * (SIZE - wt - wb);
}

function planeArea(g: MeshRow, p: Plane): number {
  let area = 0;
  for (let t = 0; 3 * t < g.indices.length; t++) {
    const tri = [0, 1, 2].map((j) => g.positions[g.indices[3 * t + j]!]!) as [V3, V3, V3];
    if (tri.every((q) => Math.abs(q[p.axis]! - p.at) <= ON)) area += triArea(...tri);
  }
  return area;
}

const store = (field: string): JsonObject => ({ kind: 'mod.store@1', params: { name: 'wear', domain: 'point', type: 'f32', field } });
const bevel: JsonObject = { kind: 'mod.bevel@1', params: { width: WIDTH, segments: 4, limit: 'weight', weight: 'wear' } };
const slab = (modifiers: JsonObject[]): JsonObject => ({ kind: 'slab@1', params: { size: [SIZE, SIZE, SIZE] }, modifiers });

function attributeProblems(g: MeshRow, low: number): string[] {
  const values = pointAttribute(g, 'wear');
  if (typeof values === 'string') return [values];
  const out: string[] = [];
  g.positions.forEach((q, i) => {
    const want = Math.abs(q[1] - SIZE) <= ON ? TOP : Math.abs(q[1]) <= ON ? low : NaN;
    if (!(Math.abs(values[i]! - want) <= 1e-12)) out.push(`${g.id}: the point (${q.map(fmt).join(', ')}) has wear ${fmt(values[i]!)}, not ${fmt(want)}`);
  });
  return out;
}

interface Measured { failures: string[]; areas: Map<string, number> }

function weightProblems(planted?: ShowPlanted): Measured {
  const doc = sceneDoc('Bevel widths from a point weight', {
    bare_none: slab([store(FIELD.none)]),
    bare_half: slab([store(FIELD.half)]),
    wear_none: slab([store(FIELD.none), bevel]),
    wear_half: slab([store(FIELD.half), bevel]),
  });
  const ids = ['bare_none', 'bare_half', 'wear_none', 'wear_half'];
  const [shownReply, built] = runShow(bin(), scenario(dir(), [show(doc), geometryCall(ids)], planted));
  admitted(shownReply!, 'the weighted bevels');
  const failures: string[] = [];
  const areas = new Map<string, number>();
  failures.push(...attributeProblems(meshRow(built!, 'bare_none', 'wear 1 on top and 0 below, unbeveled'), LOW.none));
  failures.push(...attributeProblems(meshRow(built!, 'bare_half', 'wear 1 on top and 0.5 below, unbeveled'), LOW.half));
  const checks: [string, number, Plane[]][] = [
    ['wear_none', LOW.none, [TOP_PLANE, BOTTOM_PLANE]],
    ['wear_half', LOW.half, [TOP_PLANE, BOTTOM_PLANE, ...SIDE_PLANES]],
  ];
  for (const [id, low, planes] of checks) {
    const g = meshRow(built!, id, `the cube beveled by wear 1 on top and ${low} below`);
    for (const p of planes) {
      const area = planeArea(g, p);
      const want = keptArea(p, TOP, low, RULE);
      areas.set(`${id}: ${p.label}`, area);
      if (!(Math.abs(area - want) <= REL * want)) failures.push(`${id}: ${p.label} keeps ${fmt(area)} m², not ${fmt(want)} m² within ${REL} relative`);
    }
  }
  return { failures, areas };
}

function keeps(m: Measured, key: string, want: number): void {
  const area = m.areas.get(key);
  expect(area, `${key} was measured`).toBeDefined();
  expect(Math.abs(area! - want) <= REL * want, `${key} keeps ${fmt(area!)} m², the planted program's ${fmt(want)} m²`).toBe(true);
}

describe(`${AC6} bevel limit: weight reads a point attribute`, () => {
  it(`${AC6} wear 1 on top and 0 below keeps 0.64 m² in the top plane and 1 m² in the bottom plane; wear 1 on top and 0.5 below keeps 0.64 m² on top, 0.81 m² below and 0.765 m² in each side plane, within 1e-9 relative`, () => {
    expect(keptArea(TOP_PLANE, TOP, LOW.none, RULE), '(1 − 2 × 0.1)²').toBeCloseTo(0.64, 12);
    expect(keptArea(BOTTOM_PLANE, TOP, LOW.none, RULE), 'no bottom edge beveled').toBeCloseTo(1, 12);
    expect(keptArea(TOP_PLANE, TOP, LOW.half, RULE), '(1 − 2 × 0.1)²').toBeCloseTo(0.64, 12);
    expect(keptArea(BOTTOM_PLANE, TOP, LOW.half, RULE), '(1 − 2 × 0.05)²').toBeCloseTo(0.81, 12);
    for (const p of SIDE_PLANES) expect(keptArea(p, TOP, LOW.half, RULE), '(1 − 2 × 0.05) × (1 − 0.1 − 0.05) = 0.9 × 0.85').toBeCloseTo(0.765, 12);
    none(weightProblems().failures, 'the weighted bevels');
  }, SLOW);

  it(`${AC6} the planted bevel_weight_larger (an edge takes the larger of its two values) leaves 0.68 m² in each side plane and fails, naming the plane`, () => {
    for (const p of SIDE_PLANES) expect(keptArea(p, TOP, LOW.half, LARGER), '(1 − 2 × 0.1) × 0.85').toBeCloseTo(0.68, 12);
    const m = weightProblems('bevel_weight_larger');
    failsNaming(m.failures, SIDE_PLANES.map((p) => `wear_half: ${p.label} keeps`), 'the planted bevel_weight_larger');
    for (const p of SIDE_PLANES) keeps(m, `wear_half: ${p.label}`, 0.68);
  }, SLOW);

  it(`${AC6} the planted bevel_weight_unscaled (an edge above 0 is beveled at the full width) leaves 0.64 m² in the bottom plane and fails, naming the plane`, () => {
    expect(keptArea(BOTTOM_PLANE, TOP, LOW.half, UNSCALED), '(1 − 2 × 0.1)²').toBeCloseTo(0.64, 12);
    const m = weightProblems('bevel_weight_unscaled');
    failsNaming(m.failures, [`wear_half: ${BOTTOM_PLANE.label} keeps`], 'the planted bevel_weight_unscaled');
    keeps(m, `wear_half: ${BOTTOM_PLANE.label}`, 0.64);
  }, SLOW);
});
