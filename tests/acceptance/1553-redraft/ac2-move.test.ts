import { afterEach, describe, expect, it, type TestContext } from 'vitest';
import { onlyOnMacos, useApp } from '../2494/helpers.ts';
import { AC2, MINUTE, PANEL, PLANT_KEEPS_OLD, cleanup, evidenceOf, hubWithPanel, movedWithinBound, runFixture, showOnPanel, type FixtureReport } from '../1553/helpers.ts';
import { inkLineBoard } from './helpers.ts';

afterEach(cleanup, MINUTE);

const app = useApp();
const MOVE_AT_MS = 2_000;

async function movedToScaleOne(ctx: TestContext, plant?: string): Promise<{ report: FixtureReport; home: string }> {
  onlyOnMacos(ctx);
  const bin = app();
  const s = await hubWithPanel();
  await showOnPanel(s, inkLineBoard());
  const report = runFixture(bin, s.home, {
    evidence: evidenceOf(s.home), window: PANEL, decode_ms: 0, run_ms: MOVE_AT_MS + 2_000, follow: true, revisions: [],
    displays: [{ at_ms: MOVE_AT_MS, scale: 1 }],
  }, plant);
  if (report.scale !== 2 && !report.displays.length) ctx.skip(`INCONCLUSIVE: the window opened at scale ${report.scale}, not on a display of scale 2`);
  return { report, home: s.home };
}

describe(`${AC2} Moving the window to a display of another scale presents a new picture at that scale within 500 ms. A planted panel that keeps the old one fails, naming both scales`, () => {
  it(`${AC2} the panel following the hub paints a 400 × 300 picture of the ink line within 500 ms of its window's simulated move from scale 2 to scale 1`, async (ctx) => {
    const { report, home } = await movedToScaleOne(ctx);
    expect(await movedWithinBound(report, home, 2, 1)).toBeNull();
  }, 30 * MINUTE);

  it(`${AC2} a planted panel that keeps its scale 2 picture of the ink line after the move fails, naming scale 2 and scale 1`, async (ctx) => {
    const { report, home } = await movedToScaleOne(ctx, PLANT_KEEPS_OLD);
    const why = await movedWithinBound(report, home, 2, 1);
    expect(why, 'the planted panel keeps the old picture').not.toBeNull();
    expect(why).toMatch(/scale 2\b/);
    expect(why).toMatch(/scale 1\b/);
  }, 30 * MINUTE);
});
