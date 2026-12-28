import { describe, expect, it } from 'vitest';
import { CLEAR, TIE_CELL, frameOf, indexAt, ties } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, drawn, firstNamed, flat, frameAgainst, pixelHash, type Ran } from './helpers.ts';

const EXPECTED_PIXELS = '0f44538d4a33cd33abe6862671b9f9bc195eee00b1e9baf71e53c57ab4af1216';
const RESULT_PIXELS = '6dfa8b9ad71735779ed05f4d27e973c5ab28ed1f1780a7bc1c570ba14dccef04';
const PROMPT = 'flat shapes in a few tones, no outline: a floor of split tiles';

function fixture(): ReturnType<typeof ties> {
  const t = ties();
  const share = (x: number, y: number): number => {
    let opaque = 0;
    for (let v = 0; v < TIE_CELL; v++) for (let u = 0; u < TIE_CELL; u++) opaque += t.source.rgba[((y * TIE_CELL + v) * t.source.width + x * TIE_CELL + u) * 4 + 3] === 255 ? 1 : 0;
    return opaque / (TIE_CELL * TIE_CELL);
  };
  expect([pixelHash(frameOf(t.expected)), pixelHash(t.source), share(...t.uncovered), share(...t.covered), indexAt(t.expected, ...t.uncovered), t.ties.length], 'the fixture: 640 px for a 64 × 64 ask, cells of 10 × 10 source pixels, a cell 44% opaque expected transparent, one 46% opaque, and 32 split cells').toEqual([EXPECTED_PIXELS, RESULT_PIXELS, 0.44, 0.46, CLEAR, 32]);
  return t;
}

async function reduced(plant?: string): Promise<Ran & ReturnType<typeof frameAgainst>> {
  const t = fixture();
  const ran = await drawn(t.source, PROMPT, [64, 64], flat(16), plant);
  return { ...ran, ...frameAgainst(ran, t.expected, 'the 64 × 64 flat drawing of split and partly covered cells') };
}

describe(`${AC[2]} ties go to the lower index and a cell under the coverage is transparent`, () => {
  it(`${AC[2]} a 640 px flat result for a 64 × 64 ask whose 32 split cells hold their opaque pixels half in each of two palette colors takes the lower index in each, and of its two cells 44% and 46% opaque the first is transparent and the second opaque, the frame equal to the fixture's expected frame and its hashes printed for the second machine`, async () => {
    const { failures } = await reduced();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} planted ${PLANTS.center} takes each cell's center pixel and its frame differs from the expected frame first at a split cell or a coverage cell`, async () => {
    const t = fixture();
    const { failures } = await reduced(PLANTS.center);
    const at = firstNamed(failures);
    expect(at, `the planted job's frame differs from the expected frame: ${failures.join(' | ') || 'no failure'}`).toBeTruthy();
    expect([...t.ties, t.covered, t.uncovered].map(([x, y]) => `(${x}, ${y})`), 'the first pixel off is a split cell or a coverage cell').toContain(`(${at![0]}, ${at![1]})`);
  }, TIMEOUT);
});
