import { describe, it } from 'vitest';
import {
  AC, GPU_LEASE, benchmark, castleRun, headCommit, inconclusive, recordOf, requireMetal, timeUnderTheLease, uncounted, useDir, useGpu, writeRecord,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[4]} the contact shadow's passes timed on the castle`, () => {
  it(`${AC[4]} the prepass and the march with ao off, and the prepass, the march and the blur with ao on at 8 samples, are timed from GPU timestamps read after the frame on the castle at 1080p with a contact shadow on the sun, as p50 and p95 over five runs after warm-up under the GPU lease, and recorded only when the base's judge counts every run by its idle cores and the GPU's other users`, async () => {
    requireMetal();
    const got = await timeUnderTheLease(GPU_LEASE, (k) => castleRun(gpu(), dir(), k));
    if (got.status !== 'READ') inconclusive(got.reason);
    const bench = await benchmark();
    const record = recordOf(got, bench.fingerprint(), headCommit());
    const reasons = uncounted(bench, record);
    if (reasons.length) inconclusive(`scripts/benchmark.mjs judgeLimit doesn't count these runs, so they carry no number: ${reasons.join('; ')}`);
    for (const s of record.settings) for (const [pass, r] of Object.entries(s.passes)) {
      console.log(`#2706 castle 1920 × 1080, contact shadow on the sun, ${s.name}: ${pass} p50 ${r.p50.toFixed(3)} ms, p95 ${r.p95.toFixed(3)} ms, run medians ${r.run_medians.map((v) => v.toFixed(3)).join(', ')}`);
    }
    console.log(`#2706 idle cores per run (thousandths) ${JSON.stringify(record.idle)}; gpu_others per run ${JSON.stringify((record.others as { share?: number }[]).map((o) => o.share ?? null))}`);
    console.log(`#2706 recorded ${writeRecord(record)}`);
  }, 7_200_000);
});
