import { describe, expect, it } from 'vitest';
import { AC, DOC, SLOW, admitted, failsNaming, geometryCall, meshRow, none, runShow, scenario, sceneDoc, show, useDir, useShow, type MeshRow, type ShowPlanted } from './helpers.ts';
import { AXES, fmt, fmtV, slabBounds, triArea, triAt, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const WIDTH = 0.1;
const ON = 1e-9;
const REL = 1e-9;
const CUBE: V3 = [1, 1, 1];
const THIN: V3 = [1, 0.04, 1];

const insetArea = (a: number, b: number, width: number): number => (a - 2 * width) * (b - 2 * width);
const clampedWidth = (width: number, size: V3): number => Math.min(width, Math.min(...size) / 2);

function planeArea(g: MeshRow, axis: number, at: number): number {
  let area = 0;
  for (let t = 0; 3 * t < g.indices.length; t++) {
    const tri = triAt(g.indices, t).map((i) => g.positions[i]!) as [V3, V3, V3];
    if (tri.every((p) => Math.abs(p[axis]! - at) <= ON)) area += triArea(...tri);
  }
  return area;
}

function areaProblem(g: MeshRow, name: string, axis: number, at: number, want: number): string[] {
  const area = planeArea(g, axis, at);
  return Math.abs(area - want) <= REL * want ? [] : [`${g.id}: the ${name} plane ${AXES[axis]} = ${fmt(at)} keeps ${fmt(area)} m², not ${fmt(want)} m² within ${REL} relative`];
}

function limitProblems(planted?: ShowPlanted): string[] {
  const doc = sceneDoc('Bevels limited to parts and clamped', {
    cube_top: { kind: 'slab@1', params: { size: CUBE }, modifiers: [{ kind: 'mod.bevel@1', params: { width: WIDTH, segments: 4, limit: 'parts', parts: ['top'] } }] },
    thin: { kind: 'slab@1', params: { size: THIN }, modifiers: [{ kind: 'mod.bevel@1', params: { width: WIDTH, segments: 4, clamp: true } }] },
  });
  const [shownReply, built] = runShow(bin(), scenario(dir(), [DOC.a], [show(DOC.a, doc), geometryCall(DOC.a, ['cube_top', 'thin'])], planted));
  admitted(shownReply!, 'the limited and clamped bevels');
  const cube = meshRow(built!, 'cube_top', 'the cube beveled on its top part');
  const thin = meshRow(built!, 'thin', 'the thin slab beveled with clamp');
  const out: string[] = [];
  out.push(...areaProblem(cube, 'top', 1, CUBE[1], insetArea(CUBE[0], CUBE[2], WIDTH)));
  out.push(...areaProblem(cube, 'bottom', 1, 0, CUBE[0] * CUBE[2]));
  const w = clampedWidth(WIDTH, THIN);
  out.push(...areaProblem(thin, 'top', 1, THIN[1], insetArea(THIN[0], THIN[2], w)));
  out.push(...areaProblem(thin, 'bottom', 1, 0, insetArea(THIN[0], THIN[2], w)));
  const box = slabBounds(THIN);
  const outside = thin.positions.filter((p) => p.some((x, k) => x < box.lo[k]! - ON || x > box.hi[k]! + ON));
  if (outside.length) out.push(`thin: ${outside.length} vertices lie outside its 1 × 0.04 × 1 m box, such as ${fmtV(outside[0]!)}`);
  return out;
}

describe(`${AC[2]} bevel limit: parts and clamp`, () => {
  it(`${AC[2]} limit: parts [top] keeps 0.64 m² in the cube's top plane and 1 m² in its bottom plane, and clamp keeps 0.9216 m² in each of the thin slab's 1 × 1 m planes with no vertex outside its box`, () => {
    expect(insetArea(1, 1, WIDTH), '(1 − 0.2)²').toBeCloseTo(0.64, 12);
    expect(insetArea(1, 1, clampedWidth(WIDTH, THIN)), '(1 − 0.04)²').toBeCloseTo(0.9216, 12);
    none(limitProblems(), 'the limited and clamped bevels');
  }, SLOW);

  it(`${AC[2]} the planted bevel_ignores_parts (a bevel that ignores parts) fails, naming the bottom plane and its area`, () => {
    failsNaming(limitProblems('bevel_ignores_parts'), ['cube_top: the bottom plane y = 0 keeps', 'm², not 1 m²'], 'the planted bevel_ignores_parts');
  }, SLOW);

  it(`${AC[2]} the planted bevel_ignores_clamp (a bevel that ignores clamp) fails, naming the slab's plane and its area`, () => {
    failsNaming(limitProblems('bevel_ignores_clamp'), ['thin: the top plane y = 0.04 keeps', 'm², not 0.9216 m²'], 'the planted bevel_ignores_clamp');
  }, SLOW);
});
