import { describe, expect, it } from 'vitest';
import { AC, LOOK, TIMEOUT, describeErrors, doc, errorsOf, issuesOf, ninePatch, render, shown, storeHoldingFixture, useBuilt, useDir, type JsonObject } from './helpers.ts';

const canvasRender = useBuilt('deep-canvas-render');
const dir = useDir();

const plateDoc = (id: string, params: JsonObject): JsonObject => doc(id, [320, 180], [ninePatch('plate', { box: [0, 0, 320, 180], ...params })]);

function refusedForMargins(answer: JsonObject, what: string): void {
  const issues = issuesOf(answer, what);
  const hit = issues.find((i) => i.code === 'ui.nine_patch_margins');
  expect(hit, `${what} is refused at check with ui.nine_patch_margins; check answered ok ${String(answer['ok'])} with ${describeErrors(errorsOf(issues))}: ${shown(answer)}`).toBeDefined();
  expect({ severity: hit!.severity, path: hit!.path, ids: hit!.ids }, `${what}: the issue is an error naming the plate's margins`).toEqual({ severity: 'error', path: 'items/plate/params/margins', ids: ['plate'] });
  expect(answer['ok'], `${what}: check answers ok false`).toBe(false);
}

describe(`${AC[3]} margins past the region refused at deep-canvas-render check`, () => {
  it(`${AC[3]} left + right past the 64 px image with no region, and top + bottom past region.h, are refused with ui.nine_patch_margins, while margins equal to the region pass`, () => {
    const store = storeHoldingFixture(dir());
    const [wide, tall, snug] = render(canvasRender(), 'check', [
      plateDoc('wide', { margins: { left: 40, top: 10, right: 30, bottom: 10 } }),
      plateDoc('tall', { region: [0, 0, 64, 32], margins: { left: 10, top: 20, right: 10, bottom: 20 } }),
      plateDoc('snug', { region: [0, 0, 64, 32], margins: { left: 34, top: 12, right: 30, bottom: 20 } }),
    ].map((d) => ({ doc: d, look: LOOK, store })));
    refusedForMargins(wide!, 'margins left 40 + right 30 = 70 over the 64 × 64 image, no region');
    refusedForMargins(tall!, 'margins top 20 + bottom 20 = 40 over region [0, 0, 64, 32]');
    const snugIssues = issuesOf(snug!, 'snug');
    expect(snugIssues.filter((i) => i.code === 'ui.nine_patch_margins'), 'margins 34 + 30 = 64 and 12 + 20 = 32, equal to region [0, 0, 64, 32], raise no ui.nine_patch_margins').toEqual([]);
    expect([snug!['ok'], describeErrors(errorsOf(snugIssues))], `margins equal to the region pass check with no error: ${shown(snug)}`).toEqual([true, 'none']);
  }, TIMEOUT);
});
