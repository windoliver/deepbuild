import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, blurRampFixture, drawsOnBase, f32Of, num, obj, readRamp, relationOf, requireMetal, useBinary, useDir } from './helpers.ts';

const bin = useBinary();
const dir = useDir();

describe('#2217 criterion 3: a rough see-through part blurs without jumps', () => {
  it(`${AC[3]}: along the ramp the edge's width from 10% to 90% of its step never narrows as roughness grows, and no column's width differs from its neighbour's by more than 15% of the larger`, () => {
    requireMetal();
    const out = dir();
    const f = blurRampFixture(true);
    const h = relationOf(bin(), out, f, drawsOnBase(bin(), out, f));
    const reading = readRamp(f32Of(out, h, f, 'pane', 'linear', 'blur-ramp'));
    expect(reading.widths.length, 'the edge keeps a quarter of its step over at least 400 columns').toBeGreaterThanOrEqual(400);
    expect(reading.widths[reading.widths.length - 1]!, 'the ramp blurs the edge to more than 4 times its sharp width').toBeGreaterThan(4 * reading.widths[0]!);
    expect(reading.problems.map((p) => p.what), 'columns that narrow or jump').toEqual([]);
    expect(h.result, `the lane holds blur-ramp: ${h.reason}`).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[3]}: a planted blur that picks the nearest level instead of blending two doubles the width at each level and fails, naming the column`, () => {
    requireMetal();
    const out = dir();
    const f = blurRampFixture(true);
    const h = relationOf(bin(), out, f, drawsOnBase(bin(), out, f), 'transmission_nearest_level');
    const reading = readRamp(f32Of(out, h, f, 'pane', 'linear', 'blur-ramp under the planted blur'));
    const jumps = reading.problems.filter((p) => p.what.includes('15%')).map((p) => p.column);
    expect(jumps.length, 'the planted blur jumps the width at a level boundary').toBeGreaterThan(0);
    expect(h.result, 'the lane fails blur-ramp on the planted blur').toBe('FAIL');
    expect(h.reason, 'the reason names the relation').toContain('blur-ramp');
    const column = num(obj(h.first ?? undefined, 'first')['column'], 'first.column');
    expect(jumps, `the column the lane names, ${column}, is one whose width jumps here`).toContain(column);
    expect(h.reason, 'the reason names the column').toMatch(new RegExp(`\\bcolumn ${column}\\b`));
  }, TIMEOUT);
});
