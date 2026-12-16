import { describe, expect, it } from 'vitest';
import { AC, KEPT_SHARE, STEP16_SHARE, TIMEOUT, arr, blurRampFixture, drawsOnBase, linearOf, namedColumn, num, rampProblems, readSpan, relationsOf, requireMetal, useBinary, useDir } from './helpers.ts';

const bin = useBinary();
const dir = useDir();

describe('#5815 criterion 2: the roughest columns keep the edge', () => {
  it(`${AC[2]}: every column of the ramp keeps at least 90% of the full step between its top and bottom rows, and #2217's blur-ramp still passes`, () => {
    requireMetal();
    const out = dir();
    const f = blurRampFixture(true);
    drawsOnBase(bin(), out, f);
    const [span, ramp] = relationsOf(bin(), out, f, ['blur-span', 'blur-ramp']);
    const reading = readSpan(linearOf(out, span!, f));
    expect(Math.abs(reading.full - 1), `the full step, ${reading.full}, is the white backdrop's 1 less the black sky's 0`).toBeLessThanOrEqual(STEP16_SHARE);
    expect(reading.under, `columns whose top and bottom span under ${KEPT_SHARE * 100}% of the full step ${reading.full}`).toEqual([]);
    expect(Math.abs(num(span!.reply['full'], 'full') - reading.full), `the lane's full step is the one this file reads, ${reading.full}`).toBeLessThanOrEqual(STEP16_SHARE * reading.full);
    const spans = arr(span!.reply['spans'], 'spans').map((s, x) => num(s, `spans[${x}]`));
    expect(spans.length, 'the lane reads every column').toBe(f.size[0]);
    expect(spans.flatMap((s, x) => (Math.abs(s - reading.spans[x]!) > STEP16_SHARE * reading.full ? [x] : [])), 'columns whose span the lane reads otherwise than this file').toEqual([]);
    expect(span!.result, `the lane holds blur-span: ${span!.reason}`).toBe('PASS');
    expect(rampProblems(linearOf(out, ramp!, f)), "columns that break #2217's blur-ramp rule").toEqual([]);
    expect(ramp!.result, `the lane still holds #2217's blur-ramp: ${ramp!.reason}`).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[2]}: a planted blur that samples the coarsest level past the last one washes the roughest columns to the frame's mean and fails, naming the column`, () => {
    requireMetal();
    const out = dir();
    const f = blurRampFixture(true);
    drawsOnBase(bin(), out, f);
    const [h] = relationsOf(bin(), out, f, ['blur-span'], 'transmission_coarsest_past_last');
    const reading = readSpan(linearOf(out, h!, f));
    expect(reading.under.length, 'a column spans under 90% of the full step under the planted blur').toBeGreaterThan(0);
    expect(h!.result, 'the lane fails blur-span on the planted blur').toBe('FAIL');
    const column = namedColumn(h!);
    expect(column, `the column the lane names is the first this file finds under 90%, ${reading.under[0]}`).toBe(reading.under[0]);
  }, TIMEOUT);
});
