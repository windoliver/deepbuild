import { loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  CRITERION, HD, LINEAR, ROUNDS, WITHIN, bench, castleFrameP50, castleWith, median, offReference, takeGpuLease, tilde, useDir, useSides,
} from './helpers.ts';

const sides = useSides();
const dir = useDir();
type Side = 'merge base, exp' | 'change, linear';

const leastIdle = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : Math.min(a, b));

describe(`${CRITERION} linear fog's cost on the castle against exp at the merge base`, () => {
  it(`${CRITERION} the castle with fog_curve linear holds its p50 frame time within 2% of the castle with exp at the merge base, over five alternated rounds on the reference Mac, each round judged by the cores it left idle`, async (ctx) => {
    const off = await offReference();
    if (off) return ctx.skip(`INCONCLUSIVE: ${off}; this is not a pass`);
    const perf = await bench();
    const bins = sides();
    const out = dir();
    const docs: Record<Side, string> = { 'merge base, exp': castleWith(out, 'exp'), 'change, linear': castleWith(out, LINEAR) };
    const binOf: Record<Side, string> = { 'merge base, exp': bins.base, 'change, linear': bins.change };
    const lease = takeGpuLease();
    if (!lease.ok) return ctx.skip(`INCONCLUSIVE: ${lease.reason}; this is not a pass`);
    const p50: Record<Side, number[]> = { 'merge base, exp': [], 'change, linear': [] };
    const idle: (number | null)[] = [];
    const loads: { start: number; end: number }[] = [];
    try {
      for (const side of Object.keys(docs) as Side[]) castleFrameP50(binOf[side], out, docs[side], `warm-up, ${side}`);
      for (let round = 1; round <= ROUNDS; round++) {
        const order: Side[] = round % 2 === 1 ? ['merge base, exp', 'change, linear'] : ['change, linear', 'merge base, exp'];
        const seen: Partial<Record<Side, number | null>> = {};
        const start = loadavg()[0]!;
        for (const side of order) {
          const mark = perf.idleMark();
          p50[side].push(castleFrameP50(binOf[side], out, docs[side], `round ${round}, ${side}`));
          seen[side] = perf.idleSince(mark);
        }
        loads.push({ start, end: loadavg()[0]! });
        idle.push(leastIdle(seen['merge base, exp'] ?? null, seen['change, linear'] ?? null));
        if (!lease.ours()) return ctx.skip(`INCONCLUSIVE: another job took the machine's GPU lease during round ${round}; this is not a pass`);
      }
    } finally { lease.release(); }
    const exp = median(p50['merge base, exp']);
    const limit = exp * (1 + WITHIN);
    const verdict = perf.judgeLimit({ limit, runs: p50['change, linear'], fingerprint: perf.fingerprint(), loads, idle });
    console.log(`${CRITERION}: the castle at ${HD.join(' × ')}, frame GPU time p50 by round: exp at the merge base ${bins.baseCommit.slice(0, 9)} ${p50['merge base, exp'].map((v) => v.toFixed(3)).join(', ')} ms (median ${exp.toFixed(3)}, limit ${limit.toFixed(3)}); linear on the change ${p50['change, linear'].map((v) => v.toFixed(3)).join(', ')} ms; least idle cores per round ${JSON.stringify(idle)} thousandths; ${verdict.status}${verdict.reason ? `: ${verdict.reason}` : ''}`);
    if (verdict.status === 'INCONCLUSIVE' || verdict.status === 'BLOCKED') return ctx.skip(`INCONCLUSIVE: ${tilde(String(verdict.reason))}; this is not a pass`);
    expect(verdict.status, `the castle with linear fog per round ${p50['change, linear'].map((v) => v.toFixed(3)).join(', ')} ms against exp's ${exp.toFixed(3)} ms at the merge base plus 2%: ${String(verdict.reason ?? '')}`).toBe('PASS');
  }, 7_200_000); // deadline: two builds, then a warm-up and five rounds of two 40-frame castle draws at 1080p
});
