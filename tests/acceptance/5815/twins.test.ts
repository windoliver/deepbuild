import { describe, expect, it } from 'vitest';
import { AC, STEP16_SHARE, TIMEOUT, blurRampFixture, drawsOnBase, linearOf, readSpan, readTail, relationsOf, requireMetal, useBinary, useDir } from './helpers.ts';

const bin = useBinary();
const dir = useDir();

describe('#5815 criterion 3: the twin', () => {
  it(`${AC[3]}: with the pane's roughness constant every column's 1% and 5% rows are the same, and every column keeps the full step`, () => {
    requireMetal();
    const out = dir();
    const f = blurRampFixture(false);
    drawsOnBase(bin(), out, f);
    const [tail, span] = relationsOf(bin(), out, f, ['blur-tail', 'blur-span']);
    const rows = readTail(linearOf(out, tail!, f)).rows;
    expect(new Set(rows[0.01]), "the columns' 1% rows").toEqual(new Set([rows[0.01][0]]));
    expect(new Set(rows[0.05]), "the columns' 5% rows").toEqual(new Set([rows[0.05][0]]));
    const { full, spans } = readSpan(linearOf(out, span!, f));
    expect(Math.abs(full - 1), `the full step, ${full}, is the white backdrop's 1 less the black sky's 0`).toBeLessThanOrEqual(STEP16_SHARE);
    expect(spans.flatMap((s, x) => (s < (1 - STEP16_SHARE) * full ? [x] : [])), `columns whose top and bottom span less than the full step ${full}`).toEqual([]);
    expect(tail!.result, `the lane holds blur-tail at a constant roughness: ${tail!.reason}`).toBe('PASS');
    expect(span!.result, `the lane holds blur-span at a constant roughness: ${span!.reason}`).toBe('PASS');
  }, TIMEOUT);
});
