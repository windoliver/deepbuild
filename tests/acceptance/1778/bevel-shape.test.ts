import { describe, expect, it } from 'vitest';
import { AC, DOC, SLOW, admitted, failsNaming, geometryCall, meshRow, none, runShow, scenario, sceneDoc, show, useDir, useShow, type JsonObject, type MeshRow, type ShowPlanted } from './helpers.ts';
import { AXES, boxEdgeName, fmt, fmtV, profileExponent, sideSign, slabBounds, weldKey, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const WIDTH = 0.1;
const ON = 1e-9;
const CUBE: V3 = [1, 1, 1];

const beveledCube = (shape: number, segments: number): JsonObject => ({
  kind: 'slab@1',
  params: { size: CUBE },
  modifiers: [{ kind: 'mod.bevel@1', params: { width: WIDTH, segments, shape, limit: 'all', angle: 100 } }],
});

function cubeBuilt(id: string, shape: number, segments: number, planted?: ShowPlanted): MeshRow {
  const doc = sceneDoc(`A cube beveled at shape ${shape}`, { [id]: beveledCube(shape, segments) });
  const [shownReply, built] = runShow(bin(), scenario(dir(), [DOC.a], [show(DOC.a, doc), geometryCall(DOC.a, [id])], planted));
  admitted(shownReply!, `the cube beveled at shape ${shape}`);
  return meshRow(built!, id, `the cube beveled at shape ${shape}`);
}

type ProfilePointCheck = (p: V3, offsets: [number, number], outside: [number, number]) => string | null;

function profileProblems(g: MeshRow, segments: number, check: ProfilePointCheck): string[] {
  const out: string[] = [];
  const box = slabBounds(CUBE);
  const centre = [0, 1, 2].map((k) => (box.lo[k]! + box.hi[k]!) / 2) as V3;
  const half = [0, 1, 2].map((k) => (box.hi[k]! - box.lo[k]!) / 2) as V3;
  const perEnd = new Map<string, Set<string>>();
  g.positions.forEach((p, i) => {
    if (p.some((x, k) => x < box.lo[k]! - ON || x > box.hi[k]! + ON)) { out.push(`${g.id}: vertex ${i} ${fmtV(p)} lies outside the cube`); return; }
    const reach = [0, 1, 2].map((k) => (Math.abs(p[k]! - centre[k]!) - (half[k]! - WIDTH)) / WIDTH);
    const outside = [0, 1, 2].filter((k) => reach[k]! * WIDTH > ON);
    if (outside.length !== 2) return;
    const [a, b] = outside as [number, number];
    const along = 3 - a - b;
    const side = (k: number): 0 | 1 => (p[k]! > centre[k]! ? 1 : 0);
    const end = side(along);
    const edge = boxEdgeName(along, a, side(a), b, side(b));
    const key = `${edge}|${end}`;
    const seen = perEnd.get(key) ?? new Set<string>();
    seen.add(weldKey(p));
    perEnd.set(key, seen);
    const wrong = check(p, [reach[a]!, reach[b]!], [a, b]);
    if (wrong) out.push(`${g.id}: ${edge}, at its ${sideSign(end)}${AXES[along]} end: profile point ${fmtV(p)} ${wrong}`);
  });
  for (let along = 0; along < 3; along++) {
    const [a, b] = [0, 1, 2].filter((k) => k !== along) as [number, number];
    for (const sa of [0, 1] as const) for (const sb of [0, 1] as const) for (const end of [0, 1] as const) {
      const edge = boxEdgeName(along, a, sa, b, sb);
      const n = perEnd.get(`${edge}|${end}`)?.size ?? 0;
      if (n < segments - 1) out.push(`${g.id}: ${edge} has ${n} profile points at its ${sideSign(end)}${AXES[along]} end, fewer than segments − 1 = ${segments - 1}: it isn't round`);
    }
  }
  return out;
}

const R_QUARTER = profileExponent(0.25);

function quarterProblems(planted?: ShowPlanted): string[] {
  const g = cubeBuilt('cube_quarter', 0.25, 4, planted);
  return profileProblems(g, 4, (_p, [u, v]) => {
    const sum = u ** R_QUARTER + v ** R_QUARTER;
    return Math.abs(sum - 1) <= 1e-9 ? null : `has u = ${fmt(u)}, v = ${fmt(v)} and u^r + v^r = ${fmt(sum)} with r = 2/3, not 1 within 1e-9`;
  });
}

describe(`${AC[1]} bevel shape and limit: all`, () => {
  it(`${AC[1]} at shape 0.25 every edge of the cube is round and every profile point at both ends lies on u^r + v^r = 1 with r = 2/3`, () => {
    expect(R_QUARTER, 'r = 2 × s ÷ (1 − s) at s = 0.25').toBeCloseTo(2 / 3, 15);
    none(quarterProblems(), 'the cube beveled at shape 0.25');
  }, SLOW);

  it(`${AC[1]} at shape 1 with 2 segments each edge's one profile point lies on the cube's original edge`, () => {
    const g = cubeBuilt('cube_square', 1, 2);
    const box = slabBounds(CUBE);
    none(profileProblems(g, 2, (p, _o, [a, b]) => {
      const off = Math.hypot(...[a, b].map((k) => Math.min(Math.abs(p[k]! - box.lo[k]!), Math.abs(p[k]! - box.hi[k]!))));
      return off <= 1e-9 ? null : `is ${fmt(off)} m off the cube's original edge (shape 1 is the square corner)`;
    }), 'the cube beveled at shape 1');
  }, SLOW);

  it(`${AC[1]} the planted bevel_always_round (a bevel that is always round) fails the shape 0.25 case, naming the edge`, () => {
    failsNaming(quarterProblems('bevel_always_round'), [`cube_quarter: ${boxEdgeName(2, 0, 1, 1, 1)}`, 'u^r + v^r'], 'the planted bevel_always_round');
  }, SLOW);
});
