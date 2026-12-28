import { describe, expect, it } from 'vitest';
import {
  ROW, TIMEOUT, answered, distinctRedValuesOfRow, drewOneFrame, penumbraCall, penumbraDoc, requireMetal, runGpu, shown, useDeepGpu, useDir,
  view3dCall, writeDoc,
} from './helpers.ts';

const ID = 'AC4 #2217.daa67e1b';
const deepGpu = useDeepGpu();
const dir = useDir();

describe(`${ID} with soft shadows off the penumbra takes 2 values and the criterion doesn't apply`, () => {
  it(`${ID} with soft shadows off the criterion doesn't apply: penumbra answers BLOCKED naming the count of values the row takes, where the same fixture with soft shadows is judged`, () => {
    requireMetal();
    const bin = deepGpu();
    const softOff = writeDoc(dir(), 'soft-off', penumbraDoc(false));
    const soft = writeDoc(dir(), 'soft', penumbraDoc(true));
    const out = dir();
    const [drawOff, drawSoft, off, judged] = runGpu(bin, out, [view3dCall(softOff), view3dCall(soft), penumbraCall(softOff), penumbraCall(soft)]);
    const frameOff = drewOneFrame(drawOff!, 'view3d of the fixture with soft shadows off');
    drewOneFrame(drawSoft!, 'view3d of the fixture with soft shadows');

    answered(off!, 'penumbra with soft shadows off');
    expect(off!['relation'], 'penumbra with soft shadows off: the reply names its relation').toBe('penumbra');
    expect(off!['result'], `penumbra with soft shadows off doesn't apply, so it is BLOCKED, never PASS or FAIL: ${shown(off)}`).toBe('BLOCKED');
    expect(off!['row'], 'penumbra with soft shadows off reads the middle row').toBe(ROW);
    const count = distinctRedValuesOfRow(out, frameOff['linear'], ROW, "view3d's linear target with soft shadows off").length;
    expect(off!['values'], `penumbra with soft shadows off counts the ${count} values the middle row takes: ${shown(off)}`).toBe(count);
    expect(String(off!['reason']), `penumbra with soft shadows off: the reason names the count as ${count} values`).toMatch(new RegExp(`(^|\\D)${count} values`));

    answered(judged!, 'penumbra with soft shadows');
    expect(judged!['relation'], 'penumbra with soft shadows: the reply names its relation').toBe('penumbra');
    expect(['PASS', 'FAIL'], `penumbra with soft shadows applies, so it is judged: ${shown(judged)}`).toContain(judged!['result']);
  }, TIMEOUT);

  it(`${ID} with soft shadows off the penumbra takes 2 values: the middle row is the shadow and the lit ground alone, and penumbra counts 2 values`, () => {
    requireMetal();
    const bin = deepGpu();
    const softOff = writeDoc(dir(), 'soft-off', penumbraDoc(false));
    const out = dir();
    const [draw, off] = runGpu(bin, out, [view3dCall(softOff), penumbraCall(softOff)]);
    const frame = drewOneFrame(draw!, 'view3d of the fixture with soft shadows off');

    answered(off!, 'penumbra with soft shadows off');
    const values = distinctRedValuesOfRow(out, frame['linear'], ROW, "view3d's linear target with soft shadows off");
    expect(values.length, `the middle row takes 2 values, the shadow and the lit ground; it takes ${values.length}: ${values.slice(0, 12).join(', ')}`).toBe(2);
    expect(values[0]!, `the darker of the 2 values, ${values[0]}, is below 10% of the lit ${values[1]}`).toBeLessThan(0.1 * values[1]!);
    expect(off!['values'], `penumbra with soft shadows off counts 2 values: ${shown(off)}`).toBe(2);
    expect(String(off!['reason']), 'penumbra with soft shadows off: the reason names 2 values').toMatch(/(^|\D)2 values/);
  }, TIMEOUT);
});
