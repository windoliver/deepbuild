import { describe, expect, it } from 'vitest';
import { FULL_SCREEN, type JsonObject, LESS_BYTES, bytesIn, envelopeCall, mb, mirrorRenderers, notOnMetal, onMac, runCalls, sceneRow, useOut, useSides } from './helpers.ts';

const bin = useSides({ release: true }, ['head', 'base'], onMac);
const out = useOut();

describe('#2692 a full-screen live view of the every-pass scene makes no mirror renderer', () => {
  it('on Metal at 3456 × 2234 the live view makes no mirror renderer and holds at least 150 MB less on the device than the merge base', (ctx) => {
    if (!onMac()) return ctx.skip(notOnMetal());
    const peaks = new Map<string, number>();
    const made = new Map<string, number>();
    const heads: JsonObject[] = [];
    for (const side of ['base', 'head'] as const) {
      const dir = out();
      const r = runCalls(bin(side), dir, [envelopeCall(dir, FULL_SCREEN)]);
      if ('skip' in r) return ctx.skip(r.skip);
      const what = `the ${side}'s envelope of the every-pass scene at ${FULL_SCREEN[0]} × ${FULL_SCREEN[1]}`;
      const row = sceneRow(r.replies[0]!, what);
      peaks.set(side, bytesIn(row, 'peak_bytes', what));
      made.set(side, typeof row['mirror_renderers'] === 'number' ? row['mirror_renderers'] : -1);
      if (side === 'head') heads.push(row);
    }
    const base = peaks.get('base')!;
    const head = peaks.get('head')!;
    console.log(`#2692 full screen: merge base ${mb(base)}, mirror renderers ${made.get('base')}; this change ${mb(head)}, mirror renderers ${made.get('head')}`);
    expect(base - head, `the live view holds ${mb(head)} on the device against the merge base's ${mb(base)}, ${mb(base - head)} less; at least ${mb(LESS_BYTES)} less`).toBeGreaterThanOrEqual(LESS_BYTES);
    expect(mirrorRenderers(heads[0]!, 'this change\'s scene row'), 'the live view records no mirror pass, so it makes no mirror renderer').toBe(0);
  }, 3_600_000);
});
