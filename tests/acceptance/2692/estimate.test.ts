import { describe, expect, it } from 'vitest';
import { SMALL, bytesIn, envelopeCall, mb, mirrorRenderers, notOnMetal, onMac, runCalls, sceneRow, useOut, useSides, within } from './helpers.ts';

const bin = useSides({ release: true }, ['head'], onMac);
const out = useOut();

describe('#2692 the check estimates only what the live view records', () => {
  it('on Metal the check estimate for a live view of the every-pass scene counts no mirror renderer and is within 10% of the device peak', (ctx) => {
    if (!onMac()) return ctx.skip(notOnMetal());
    const dir = out();
    const r = runCalls(bin('head'), dir, [envelopeCall(dir, SMALL)]);
    if ('skip' in r) return ctx.skip(r.skip);
    const what = `the envelope of the every-pass scene at ${SMALL[0]} × ${SMALL[1]}`;
    const row = sceneRow(r.replies[0]!, what);
    const peak = bytesIn(row, 'peak_bytes', what);
    const estimate = bytesIn(row, 'estimate_bytes', what);
    console.log(`#2692 estimate ${mb(estimate)} beside the device peak ${mb(peak)}`);
    expect(mirrorRenderers(row, what), 'the live view whose peak the estimate is judged against made no mirror renderer').toBe(0);
    expect(within(estimate, peak), `the estimate ${mb(estimate)} is ${(((estimate - peak) / peak) * 100).toFixed(1)}% from the device peak ${mb(peak)}; within 10%`).toBe(true);
  }, 3_600_000);
});
