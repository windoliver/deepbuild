import { describe, expect, it } from 'vitest';
import {
  AC, BENCH_PASSES, TIMEOUT, flatDoc, refusalsOf, requireMac, runBench, show, termsOf, useBuiltInCheckout, useTemp, writeDoc,
  type JsonObject,
} from './helpers.ts';

const built = useBuiltInCheckout();
const temp = useTemp();

function flatSceneProblems(report: JsonObject): string[] {
  const problems: string[] = [];
  const refused = refusalsOf(report);
  if (!refused) return [`the report names no refused passes: ${show(report, 800)}`];
  const terms = termsOf(report);
  for (const pass of BENCH_PASSES) {
    if (pass in terms) problems.push(`the bench writes ${pass}'s term ${show(terms[pass])}, measured on a scene of one color`);
    if (!refused.some((r) => r.pass === pass)) problems.push(`the bench doesn't name ${pass} as refused: ${show(refused)}`);
  }
  return problems;
}

function flatSceneReport(planted?: string): JsonObject {
  requireMac();
  built();
  const scene = writeDoc(temp(), 'flat-scene', flatDoc());
  return runBench(['--passes-only', '--scene', scene, ...(planted ? ['--planted', planted] : [])]);
}

describe(`${AC[4]} the coefficient bench writes no term measured on a frame that fails the guard`, () => {
  it(`${AC[4]} given a scene of one color, the bench writes no term for scene3d's passes and names each refused`, () => {
    expect(flatSceneProblems(flatSceneReport())).toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} the bench's shipped scenes pass the guard: both of scene3d's passes get measured terms and none is refused`, () => {
    requireMac();
    built();
    const report = runBench(['--passes-only']);
    expect(refusalsOf(report), `the shipped scenes are refused nothing: ${show(report, 800)}`).toEqual([]);
    const terms = termsOf(report);
    for (const pass of BENCH_PASSES) expect(typeof (terms[pass] as JsonObject | undefined)?.['ns_per_px'], `${pass} has a measured term: ${show(terms[pass])}`).toBe('number');
  }, TIMEOUT);

  it(`${AC[4]} the planted writes_unguarded_terms writes the one-color scene's terms and fails this criterion`, () => {
    expect(flatSceneProblems(flatSceneReport('writes_unguarded_terms')), 'the criterion catches it').not.toEqual([]);
  }, TIMEOUT);
});
