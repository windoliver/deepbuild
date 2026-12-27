import { describe, expect, it } from 'vitest';
import { AC, HD, TILE, TIMEOUT, UHD, finalOf, framesOf, renderFinal, shown, useDir, type JsonValue, type Planted, type Size } from './helpers.ts';
import { judgeGrowth, settle, type Judged } from './judges.ts';

const dir = useDir();

interface Peak { bytes: number; tile: JsonValue | undefined }
function peakOf(size: Size, what: string, planted?: Planted): Peak {
  const { reply } = renderFinal(dir(), { size, path: { samples: 2, batch: 2 }, timings: true, ...(planted ? { planted } : {}) });
  const bytes = framesOf(reply, what)[0]!['trace_peak_bytes'];
  expect(typeof bytes === 'number' && bytes > 0, `${what} reports the most GPU memory its trace held: ${shown(bytes)}`).toBe(true);
  return { bytes: bytes as number, tile: finalOf(reply, what)['tile'] };
}
function growth(tile: (size: Size) => Size, planted?: Planted): Judged {
  const [hd, uhd] = [peakOf(HD, 'the 1080p final', planted), peakOf(UHD, 'the 4K final', planted)];
  expect([hd.tile, uhd.tile], 'the tiles the two finals are traced in').toEqual([tile(HD), tile(UHD)]);
  return judgeGrowth(hd.bytes, uhd.bytes);
}

describe(`${AC[5]} a final's GPU memory follows its tile, not its frame`, () => {
  it(`${AC[5]} the peak at 4K is within 10% of the peak at 1080p, both in tiles of 1,024²`, () => {
    settle(growth(() => TILE));
  }, TIMEOUT);

  it(`${AC[5]} planted final_untiled, whose accumulators hold the whole frame, fails`, () => {
    expect(growth((size) => size, 'final_untiled').status, "memory that follows the frame isn't within 10%").toBe('FAIL');
  }, TIMEOUT);
});
