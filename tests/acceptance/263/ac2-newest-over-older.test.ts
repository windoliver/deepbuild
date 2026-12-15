import { describe, expect, it } from 'vitest';
import {
  AC, FLOOR_TOP, KEY, coverageOf, failsNaming, floorDoc, layerOf, requireGpu, run, stampOf, useBin, useOut, view3dCall, view3dFrames, writeJson,
  type Planted, type Stamp,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SIDE = 2048;
const AT = 400;
const A: Stamp = { step: 100, seat: 0, team: 0, tone: 0.5, pos: [0, FLOOR_TOP, 0], radius: 0.6, shape: 0 };
const B: Stamp = { step: 200, seat: 1, team: 1, tone: 0.5, pos: [0, FLOOR_TOP, 0], radius: 0.4, shape: 0 };

function overlapProblems(planted?: Planted): string[] {
  const dir = out();
  const docs = [[A], [B], [A, B]].map((s, i) => writeJson(dir, `overlap-${i}.json`, floorDoc(`overlap-${i}-263`, s, 10)));
  const replies = run(bin(), dir, docs.map((doc) => view3dCall({ doc, fps: 60, from: AT, frames: 1, capture: [AT], read: [KEY] })), planted);
  const [onlyA, onlyB, both] = replies.map((r, i) => {
    const what = ['team A alone', 'team B alone', 'team B over team A'][i]!;
    const f = view3dFrames(r, what).find((x) => x.frame === AT);
    expect(f, `${what} drew step ${AT}`).toBeDefined();
    return layerOf(dir, f!, what);
  });
  const problems: string[] = [];
  let pastEdge = 0;
  let underB = 0;
  for (let i = 0; i < both!.keys.length; i++) {
    const b = onlyB!.keys[i]!;
    if (b === 0) continue;
    pastEdge++;
    const a = onlyA!.keys[i]!;
    const k = both!.keys[i]!;
    const at = `texel (${i % SIDE}, ${Math.floor(i / SIDE)})`;
    if (coverageOf(a) >= 254 && Math.abs(coverageOf(b) / 255 - 0.6) <= 0.05) underB++;
    if (stampOf(k) !== 2) problems.push(`${at}: shows stamp ${stampOf(k)} (team ${stampOf(k) === 1 ? 'A' : stampOf(k)}) where team B's coverage is ${(coverageOf(b) / 255).toFixed(3)} and team A's ${(coverageOf(a) / 255).toFixed(3)}`);
  }
  expect(pastEdge, 'team B\'s stamp is past its edge somewhere').toBeGreaterThan(100);
  expect(underB, 'some texels hold team A at coverage 1 and team B at 0.6').toBeGreaterThan(0);
  return problems;
}

describe(`${AC[2]} the newest stamp past its edge shows over older paint`, () => {
  it(`${AC[2]} a team B stamp at step 200 over the centre of a team A stamp from step 100 shows team B wherever B is past one half, A's coverage 1 and B's 0.6 included`, () => {
    requireGpu();
    expect(overlapProblems()).toEqual([]);
  }, 3_600_000);

  it(`${AC[2]} a planted key that compares coverage before stamp order (--planted paint_coverage_before_order) shows team A there and fails, naming the texel`, () => {
    requireGpu();
    failsNaming(overlapProblems('paint_coverage_before_order'), [/texel \(\d+, \d+\): shows stamp 1 \(team A\)/], 'the planted paint_coverage_before_order');
  }, 3_600_000);
});
