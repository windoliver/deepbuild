import { describe, expect, test } from 'vitest';
import {
  AC, BAR, TIMEOUT, barDescription, barFields, barSpecFixture, barsOf, binOf, frameAt, framesOf, itemOf, prebuild, requireMetal, runGpu, showCalls,
  useTemp, viewCall, writeJson,
} from './helpers.ts';

prebuild(['deep-show', 'deep-gpu']);
const temp = useTemp();

describe(`${AC[1]} describe and the spec fixture of mark.bar@1`, () => {
  test(`${AC[1]} deep_kinds describes mark.bar@1 with anchor, offset 12 px, fill from a column, hide_at 0.99 and role`, () => {
    const [field, search] = showCalls(temp(), [
      { call: 'deep_kinds', op: 'field', path: BAR },
      { call: 'deep_kinds', op: 'search', query: BAR },
    ], `deep_kinds on ${BAR}`);
    const fields = barFields(field!);
    expect([...fields.keys()], `${BAR}'s fields`).toEqual(expect.arrayContaining(['anchor', 'offset', 'fill', 'hide_at', 'role']));
    expect(fields.get('offset')?.unit, 'offset is in px').toBe('px');
    expect(fields.get('offset')?.default, 'offset defaults to 12 px').toBe(12);
    expect(fields.get('hide_at')?.default, 'hide_at defaults to 0.99').toBe(0.99);
    expect(fields.get('role')?.default, 'role defaults to health').toBe('health');
    expect(fields.get('fill')?.forms.some((f) => f.includes('array')), `fill takes a column, {array: ...}: ${JSON.stringify(fields.get('fill'))}`).toBe(true);
    const description = barDescription(search!);
    expect(description, `deep_kinds search ${BAR} finds its entry with a description: ${JSON.stringify(search).slice(0, 1500)}`).not.toBeNull();
    expect(description!.trim().length, `${BAR}'s description says more than its name`).toBeGreaterThan(BAR.length);
  }, TIMEOUT);

  test(`${AC[1]} mark.bar@1's spec fixture from the kinds call draws a bar over a slot of an instance@1 in view3d`, () => {
    requireMetal();
    const [kinds] = showCalls(temp(), [{ call: 'kinds' }], 'the kinds call');
    const fixture = barSpecFixture(kinds!);
    const bar = itemOf(fixture.document, fixture.item);
    expect(bar?.['kind'], `the spec fixture's item ${fixture.item} is a ${BAR}`).toBe(BAR);
    const params = (bar!['params'] ?? {}) as Record<string, unknown>;
    const anchor = typeof params['anchor'] === 'string' ? params['anchor'] : '';
    expect(itemOf(fixture.document, anchor)?.['kind'], `the bar's anchor ${anchor} is an instance@1 of the fixture`).toBe('instance@1');
    const out = temp();
    const doc = writeJson(out, 'bar-spec-fixture', fixture.document);
    const [reply] = runGpu(binOf('deep-gpu'), out, [viewCall({ doc, assets: {}, size: [480, 360], evaluate: [`items/${fixture.item}/bars`] })], `view3d of ${BAR}'s spec fixture`);
    const frames = framesOf(reply!, `${BAR}'s spec fixture`);
    const bars = barsOf(frameAt(frames, 0, `${BAR}'s spec fixture`), fixture.item, `${BAR}'s spec fixture`);
    const drawn = bars.filter((b) => b !== null && b.shown && b.fillPx > 0);
    expect(drawn.length, `a bar is shown, filled, over a slot of ${anchor}: ${JSON.stringify(bars)}`).toBeGreaterThan(0);
    for (const b of drawn) {
      const [x, y, w, h] = b!.rect;
      expect(x >= 0 && y >= 0 && x + w <= 480 && y + h <= 360 && w > 0 && h > 0, `the bar over slot ${b!.slot} lies inside the 480 × 360 frame: ${b!.rect}`).toBe(true);
    }
  }, TIMEOUT);
});
