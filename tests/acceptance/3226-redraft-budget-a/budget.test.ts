import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { ID, LIMIT_MS, MERGE_BASE, type Run, benchmark, buildBase, buildHead, cleanUp, headFindings, timedRun } from './helpers.ts';

const RUNS = 5;
const unit = 'ms per 1,000 parts';

describe(`${ID} the scene audit's budget, on the reference Mac in the local preflight, compared with the merge base`, () => {
  afterAll(cleanUp);

  it(`${ID} the scene audit of a 1,000-part warehouse stays within 500 ms per 1,000 parts, timed beside the merge base on the same scene`, async (ctx: TestContext) => {
    const b = await benchmark();
    const before = b.fingerprint();
    const gate = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: before, idle: [1000, 1000, 1000, 1000, 1000] });
    if (gate.status !== 'PASS') {
      ctx.skip(`INCONCLUSIVE not a fit reference Mac, so nothing is built or timed: ${gate.reason ?? gate.status}`);
      return;
    }
    const head = buildHead();
    const base = buildBase();
    timedRun(b, head, 'this checkout, warm-up', headFindings);
    timedRun(b, base, 'the merge base, warm-up', () => undefined);
    const heads: Run[] = [];
    const bases: Run[] = [];
    for (let k = 1; k <= RUNS; k++) {
      heads.push(timedRun(b, head, `this checkout, run ${k}`, headFindings));
      bases.push(timedRun(b, base, `the merge base, run ${k}`, () => undefined));
    }
    const after = b.fingerprint();
    const judge = (runs: Run[], fingerprint: Record<string, unknown>) =>
      b.judgeLimit({ limit: LIMIT_MS, runs: runs.map((r) => r.reading), fingerprint, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
    const mine = [before, after].map((m) => judge(heads, m));
    const theirs = judge(bases, before);
    const readings = (runs: Run[]): string => runs.map((r) => r.reading.toFixed(2)).join(', ');
    console.log(`this checkout: ${readings(heads)} ${unit}; ${mine.map((v) => `${v.status}${v.reason ? ` (${v.reason})` : ''}`).join(' / ')}`);
    console.log(`the merge base ${MERGE_BASE}: ${readings(bases)} ${unit}; a reading against the same limit: ${theirs.status}${theirs.reason ? ` (${theirs.reason})` : ''}`);
    const ratio = heads.reduce((a, r) => a + r.reading, 0) / Math.max(1e-9, bases.reduce((a, r) => a + r.reading, 0));
    console.log(`this checkout takes ${ratio.toFixed(2)} times the merge base's audit time on the same 1,000 parts`);
    const stopped = mine.find((v) => v.status === 'BLOCKED');
    if (stopped) throw Error(`BLOCKED ${stopped.reason ?? 'the judge read no runs'}`);
    const failed = mine.find((v) => v.status === 'FAIL');
    if (failed) expect.fail(`FAIL the scene audit takes ${readings(heads)} ${unit} against ${LIMIT_MS}: ${failed.reason ?? ''}; the merge base read ${readings(bases)}`);
    const unsure = mine.find((v) => v.status === 'INCONCLUSIVE');
    if (unsure) {
      ctx.skip(`INCONCLUSIVE ${unsure.reason ?? ''}; this checkout read ${readings(heads)} ${unit} against ${LIMIT_MS}`);
      return;
    }
    expect(mine.map((v) => v.status), `the scene audit is within ${LIMIT_MS} ${unit} on all five runs, under the machine read before and after them`).toEqual(['PASS', 'PASS']);
  }, 7_200_000); // deadline: two cold dev builds of deep-show (this checkout and the merge base), then twelve processes of six scene audits each
});
