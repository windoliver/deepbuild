import { describe, expect, it } from 'vitest';
import {
  AC11, HAND_DOC, MATH_DOC, REPO, RUNS, TIMEOUT, bench, documentsPair, evalAt, inconclusive, load, mergeBase, mergeBaseShow, packsIn, present,
  presentedClean, quantile, ranNodes, run, scenario, timedRun, useFolders, useReleaseShow, workBeyond, type JsonObject, type Side,
} from './helpers.ts';

const show = useReleaseShow();
const folder = useFolders();
const TIMES = [0, 1 / 60, 1, 2.5, 5];
const PLANTED = 'math_expands_each_frame';
const EQUAL_WITHIN = 1.05;
const REGRESSION = 1.5;

function beyondPerFrame(bin: string, docs: { math: JsonObject; hand: JsonObject }, planted?: string): string[] {
  const calls = [present(MATH_DOC, docs.math), present(HAND_DOC, docs.hand), ...TIMES.flatMap((s) => [evalAt(MATH_DOC, s), evalAt(HAND_DOC, s)])];
  const replies = run(bin, scenario(folder(), calls, { packs: packsIn(REPO), ...(planted ? { planted } : {}) }));
  presentedClean(replies[0]!, 'the math@1 document');
  presentedClean(replies[1]!, 'its expansion written by hand');
  return TIMES.flatMap((s, k) => {
    const math = ranNodes(replies[2 + 2 * k]!, `the math@1 document's frame at ${s.toFixed(3)} s`);
    const hand = ranNodes(replies[3 + 2 * k]!, `the hand-written expansion's frame at ${s.toFixed(3)} s`);
    return workBeyond(math, hand).map((w) => `at ${s.toFixed(3)} s: ${w}`);
  });
}

const median = (v: number[]): number => quantile(v, 0.5);

describe(`${AC11} a math@1 document costs nothing per frame beyond the items it expands into`, () => {
  it(`${AC11} each frame of a math@1 document runs no operator its expansion written by hand doesn't, and a planted pack that expands again each frame fails naming the recipe`, () => {
    const bin = show();
    const { math, hand } = documentsPair(bin, folder(), REPO);
    const clean = beyondPerFrame(bin, { math, hand });
    expect(clean, `the math@1 document's frames run only what its expansion written by hand runs:\n  ${clean.slice(0, 30).join('\n  ')}`).toEqual([]);
    const planted = beyondPerFrame(bin, { math, hand }, PLANTED);
    expect(planted.length, `the planted ${PLANTED} pack's frames run work beyond the expansion, which the judgment sees`).toBeGreaterThan(0);
    expect(planted.some((w) => w.includes('math.axes')), `the planted pack's extra work is named by its recipe, math.axes: ${planted.slice(0, 10).join(' | ')}`).toBe(true);
  }, TIMEOUT); // deadline: covers the release build and eleven deep-show runs

  it(`${AC11} on the reference Mac, compared with the merge base, a math@1 document's frame time at p95 equals its hand-written expansion's under the frame-budget rule`, async () => {
    const bin = show();
    const b = await bench();
    const docs = documentsPair(bin, folder(), REPO);
    timedRun(bin, folder(), REPO, docs, true);
    const ours: Side[] = [];
    const idle: (number | null)[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 0; k < RUNS; k++) {
      const mark = b.idleMark();
      const start = load();
      ours.push(timedRun(bin, folder(), REPO, docs, k % 2 === 0));
      idle.push(b.idleSince(mark));
      loads.push({ start, end: load() });
    }
    const ratios = ours.map((r) => quantile(r.math, 0.95) / quantile(r.hand, 0.95));
    const verdict = b.judgeLimit({ limit: EQUAL_WITHIN, runs: ratios, fingerprint: b.fingerprint(), loads, idle });
    const reading = `p95 frame time a run, math@1 against hand-written (ms): ${ours.map((r) => `${quantile(r.math, 0.95).toFixed(4)}/${quantile(r.hand, 0.95).toFixed(4)}`).join(', ')}; ratios ${ratios.map((r) => r.toFixed(3)).join(', ')}; idle ${JSON.stringify(idle)}; load ${load().toFixed(1)}; ${String(verdict['status'])}${verdict['reason'] ? `: ${String(verdict['reason'])}` : ''}`;
    console.log(`${AC11}: ${reading}`);
    expect(verdict['status'], `a math@1 document's p95 frame time is not over its hand-written expansion's by more than the margin: ${reading}`).not.toBe('FAIL');
    expect(verdict['status'], reading).not.toBe('BLOCKED');

    const sha = mergeBase();
    const base = mergeBaseShow(sha);
    expect(base.error, `the merge base ${sha.slice(0, 12)} builds deep-show`).toBe('');
    const baseDocs = documentsPair(base.bin, folder(), base.root);
    timedRun(base.bin, folder(), base.root, baseDocs, true);
    const theirs: Side[] = Array.from({ length: RUNS }, (_, k) => timedRun(base.bin, folder(), base.root, baseDocs, k % 2 === 0));
    const p50 = (sides: Side[], which: keyof Side): number => median(sides.flatMap((s) => s[which]));
    const against = (['math', 'hand'] as const).map((w) => ({ w, mine: p50(ours, w), base: p50(theirs, w) }));
    const compared = against.map((a) => `${a.w === 'math' ? 'the math@1 document' : 'its hand-written expansion'} p50 ${a.mine.toFixed(4)} ms, the merge base ${sha.slice(0, 12)} ${a.base.toFixed(4)} ms`).join('; ');
    console.log(`${AC11}: ${compared}`);
    for (const a of against) expect(a.mine <= a.base * REGRESSION, `no regression over the merge base (p50 no more than 50% above): ${compared}`).toBe(true);
    if (verdict['status'] !== 'PASS') inconclusive(reading);
  }, 3 * TIMEOUT); // deadline: two release builds, ours and the merge base's, and twelve timed deep-show runs a side
});
