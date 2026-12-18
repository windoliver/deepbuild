import { describe, expect, it } from 'vitest';
import {
  FULL_SCREEN, LESS_BYTES, SIZE_THE_CHECK_ADMITS, envelopeCall, liveCall, liveViewPeakBytes, mb, mirrorRenderersOfScene, notOnMetal, onMac,
  runOnMetal, useOut, useReleaseSides, type JsonObject,
} from './helpers.ts';

const bin = useReleaseSides(onMac);
const out = useOut();

describe('#2692 criterion 1: a full-screen live view of the every-pass scene makes no mirror renderer', () => {
  it(`on Metal at ${FULL_SCREEN[0]} × ${FULL_SCREEN[1]} the live view holds at least 150 MB less on the device than the merge base and makes no mirror renderer`, (ctx) => {
    if (!onMac()) return ctx.skip(notOnMetal());
    const peaks = new Map<string, number>();
    const envelopes = new Map<string, JsonObject>();
    for (const side of ['base', 'head'] as const) {
      const dir = out();
      const r = runOnMetal(bin(side), dir, [liveCall(dir), envelopeCall(dir)]);
      if ('skip' in r) return ctx.skip(r.skip);
      peaks.set(side, liveViewPeakBytes(r.replies[0]!, `the ${side}'s live view of the every-pass scene at ${FULL_SCREEN[0]} × ${FULL_SCREEN[1]}, checked at ${SIZE_THE_CHECK_ADMITS[0]} × ${SIZE_THE_CHECK_ADMITS[1]}`));
      envelopes.set(side, r.replies[1]!);
    }
    const base = peaks.get('base')!;
    const head = peaks.get('head')!;
    const made = (side: string): string => JSON.stringify(envelopes.get(side)?.['code'] ?? (envelopes.get(side)?.['fixtures'] as JsonObject[] | undefined)?.find((f) => f['fixture'] === 'scene')?.['mirror_renderers'] ?? null);
    console.log(`#2692 ac1 full screen: merge base ${mb(base)} (envelope mirror_renderers ${made('base')}); this change ${mb(head)} (envelope mirror_renderers ${made('head')})`);
    expect(base - head, `the live view holds ${mb(head)} on the device against the merge base's ${mb(base)}, ${mb(base - head)} less; at least ${mb(LESS_BYTES)} less`).toBeGreaterThanOrEqual(LESS_BYTES);
    expect(mirrorRenderersOfScene(envelopes.get('head')!, `this change's envelope of the every-pass scene at ${FULL_SCREEN[0]} × ${FULL_SCREEN[1]}`), 'the live view records no mirror pass, so it makes no mirror renderer').toBe(0);
  }, 3_600_000);
});
