import { describe, expect, it } from 'vitest';
import { AC, OCCT, TIMEOUT, hubOf, proof } from './helpers.ts';
import { boundFailures, fetchPinned, installReal, measured, onReferenceMac, pins, runFile, type Pin } from './real.ts';

describe(`${AC[1]} An MIT-licensed STEP servo tessellates through Open CASCADE on macOS with error 0.001, every body within its target and the volume bound, each body one named part`, () => {
  it(`${AC[1]} the pinned servo through ${OCCT} at error 0.001: each body's error.measured within target, mesh volume within exact.accuracy × exact.volume + error.measured × exact.area, one named part a body`, async () => {
    onReferenceMac();
    const pin = pins().servo as Pin;
    const bytes = await fetchPinned('servo', pin);
    const w = await hubOf('real-mac');
    await installReal(w, OCCT);
    const r = await runFile(w, OCCT, 'servo.step', bytes, { from: 'step', error: 0.001 });
    const m = measured(w, r);
    proof('ac1-servo.json', { reply: r.outcome.value, report: m.report, parts: m.parts });
    expect(boundFailures(m, 'servo')).toEqual([]);
    const ids = m.parts.map((p) => p.id);
    expect(ids.length, 'the servo has bodies').toBeGreaterThan(0);
    expect(new Set(ids).size, 'each body is its own named part').toBe(ids.length);
    expect(ids.filter((id) => !/^[a-z0-9_]+$/i.test(id)), 'every part is named').toEqual([]);
  }, TIMEOUT);
});
