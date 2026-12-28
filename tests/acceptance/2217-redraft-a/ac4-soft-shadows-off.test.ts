import { describe, expect, it } from 'vitest';
import {
  AC4, ROW, TIMEOUT, answered, distinctValues, drew, obj, penumbraCall, penumbraDoc, requireMetal, rowOfLinear, runGpu, shown, str,
  useBinary, useDir, view3dCall, writeDoc,
} from './helpers.ts';

const binary = useBinary();
const dir = useDir();

describe('#2217 criterion 4, its first sentence: the penumbra fixture with soft shadows off', () => {
  it(`${AC4} with soft shadows off the penumbra takes 2 values and penumbra answers BLOCKED naming the row's count, where the same fixture with soft shadows on is judged`, () => {
    requireMetal();
    const out = dir();
    const off = writeDoc(out, penumbraDoc(false));
    const on = writeDoc(out, penumbraDoc(true));
    const [drawnOff, drawnOn, twin, judged] = runGpu(binary(), out, [view3dCall(off), view3dCall(on), penumbraCall(off), penumbraCall(on)]);
    drew(drawnOff!, 'view3d of the soft-off twin');
    drew(drawnOn!, 'view3d of the soft-on fixture');

    answered(twin!, 'relation penumbra on the soft-off twin');
    expect(twin!['relation'], 'the reply names its relation').toBe('penumbra');
    expect(twin!['row'], `the row read is the frame's middle row: ${shown(twin)}`).toBe(ROW);
    expect(twin!['result'], `with soft shadows off the criterion doesn't apply, so penumbra is BLOCKED, never PASS or FAIL: ${shown(twin)}`).toBe('BLOCKED');

    const row = rowOfLinear(out, obj(obj(twin!['sides'], 'sides')['ground'], 'sides.ground')['linear'], ROW, "the soft-off twin's linear target");
    const values = distinctValues(row);
    const [umbra, lit] = [row[0]!, row[row.length - 1]!];
    expect([umbra, lit], `the row runs from the shadow to the light: its values are ${values.join(', ')}`).toEqual([values[0], values[values.length - 1]]);
    expect(lit, 'the row reaches the lit ground').toBeGreaterThan(umbra);
    const penumbra = values.filter((v) => v > umbra && v < lit);
    expect(penumbra.length, `the soft-off twin's penumbra, the row's pixels between its shadow (${umbra}) and its light (${lit}), takes 2 values, got ${penumbra.length}: ${penumbra.slice(0, 16).join(', ')}`).toBe(2);

    expect(twin!['values'], `the reply counts the row's ${values.length} values: ${shown(twin)}`).toBe(values.length);
    expect(str(twin!['reason'], 'the BLOCKED reason'), `the BLOCKED reason names the count as ${values.length} values`).toMatch(new RegExp(`(?<![\\d.])${values.length} values\\b`));

    answered(judged!, 'relation penumbra on the soft-on fixture');
    expect(['PASS', 'FAIL'], `with soft shadows on the criterion applies: ${shown(judged)}`).toContain(judged!['result']);
  }, TIMEOUT);
});
