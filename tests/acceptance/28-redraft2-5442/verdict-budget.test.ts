import { describe, expect, it } from 'vitest';
import { verdict, type ClaimInput, type Run } from '../../../packages/verdicts/src/index.ts';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { check, claim, COMMIT, requirement, reqId, run } from '../28/helpers.ts';

function claimOfThousandRuns(): ClaimInput {
  const checks = Array.from({ length: 20 }, (_, i) => check(`check${i}`, { covers: [reqId(1 + (i % 5))], accept: '10%' }));
  const runs: Run[] = checks.flatMap((c, i) => Array.from({ length: 50 }, (_, k) => run(c, COMMIT, (i === 3 && k === 7) || (i === 5 && k < 3) ? 'failed' : 'passed')));
  return claim({ requirements: [1, 2, 3, 4, 5].map((n) => requirement(n)), checks, runs });
}

function readingsOf(input: ClaimInput) {
  for (let i = 0; i < 50; i++) verdict(input);
  const runs: number[] = [], idle: (number | null)[] = [];
  for (let i = 0; i < 5; i++) {
    const mark = idleMark();
    const start = performance.now();
    verdict(input);
    runs.push(performance.now() - start);
    idle.push(idleSince(mark));
  }
  return { runs, idle };
}

describe('#28.2ab958de a verdict from 1,000 runs within 10 ms', () => {
  it('#28.2ab958de a verdict from 1,000 runs, two of its checks flaky, is INCONCLUSIVE and each of five timed verdicts passes the 10 ms limit on a reference Mac', (ctx) => {
    const input = claimOfThousandRuns();
    expect(input.runs).toHaveLength(1000);
    expect(verdict(input).outcome).toBe('INCONCLUSIVE');
    const { runs, idle } = readingsOf(input);
    const judged = judgeLimit({ limit: 10, runs, idle, fingerprint: fingerprint() });
    if (judged.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: readings ${runs.map((ms) => ms.toFixed(2)).join(', ')} ms: ${judged.reason ?? ''}`);
    expect(judged, `readings ${runs.map((ms) => ms.toFixed(2)).join(', ')} ms: ${judged.reason ?? ''}`).toMatchObject({ status: 'PASS', limit: 10 });
  });
});
