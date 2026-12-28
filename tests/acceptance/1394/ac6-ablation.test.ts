import { describe, expect, it } from 'vitest';
import { HALL, hallDoc } from './fixtures.ts';
import { AC, TIMEOUT, finalCall, firstFrame, idsOf, liveCall, pictureOf, requireMetal, runWithRays, sub, useDir, useGpu, writeJson, type Planted } from './helpers.ts';
import { colorGap } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const [W, H] = HALL.size;

function changedShares(planted?: Planted): { live: number; final: number } {
  requireMetal();
  const out = dir(); const fog = writeJson(out, 'fog', hallDoc()); const clear = writeJson(out, 'clear', hallDoc({ fog: false }));
  const traced = { size: HALL.size, samples: 256, bounces: 8, store: sub(out, 'store') };
  const replies = runWithRays(gpu(), out, [liveCall({ doc: fog, size: HALL.size }), liveCall({ doc: clear, size: HALL.size }), finalCall({ doc: fog, ...traced }), finalCall({ doc: clear, ...traced })], planted);
  const share = (k: number, what: string): number => {
    const [a, b] = [firstFrame(replies[k]!, `${what} with the medium`), firstFrame(replies[k + 1]!, `${what} without the medium`)];
    const [pa, pb] = [pictureOf(out, a['linear'], HALL.size, what), pictureOf(out, b['linear'], HALL.size, what)]; const ids = idsOf(out, b, what);
    let surface = 0; let changed = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ids(x, y) !== null) { surface += 1; if (colorGap(pa(x, y), pb(x, y)) > 5) changed += 1; }
    expect(surface, `${what} shows surfaces`).toBeGreaterThan((W * H) / 20);
    console.log(`${AC[6]} ${planted ?? 'the true program'}, ${what}: ${changed} of ${surface} surface pixels change by ΔE2000 above 5`);
    return changed / surface;
  };
  return { live: share(0, 'live'), final: share(2, 'the final') };
}

describe(`${AC[6]} the medium shows on surfaces`, () => {
  it(`${AC[6]} removing the fog from the document changes at least 10% of surface pixels by ΔE2000 above 5, live and in a final`, () => {
    const { live, final } = changedShares();
    expect(live, 'live').toBeGreaterThanOrEqual(0.1);
    expect(final, 'the final').toBeGreaterThanOrEqual(0.1);
  }, TIMEOUT);

  it(`${AC[6]} planted medium_removed, which draws no medium, stays under 10% live and in a final`, () => {
    const { live, final } = changedShares('medium_removed');
    expect(live, 'live').toBeLessThan(0.1);
    expect(final, 'the final').toBeLessThan(0.1);
  }, TIMEOUT);
});
