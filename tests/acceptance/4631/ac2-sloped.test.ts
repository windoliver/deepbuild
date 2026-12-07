import { describe, it } from 'vitest';
import { LARGE_PX, SMALL_PX, benchFits, costOfScene, failsNaming, fittedTerms, none, passGpuMs, presented, sceneDoc, useDeepShow, useScratch, within, type Fitted } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();
const PASS = 'scene3d.output';
const READINGS = { 256: 40_000, 1024: 100_000 } as const;
const SLOPE = (READINGS[1024] - READINGS[256]) / (LARGE_PX - SMALL_PX);

function slopedPassFailures(fitted: Fitted): string[] {
  const t = fittedTerms(fitted, PASS);
  const out: string[] = [];
  if (typeof t['ns_per_px'] !== 'number' || !within(t['ns_per_px'], SLOPE, 0.01)) out.push(`${PASS}: ns_per_px is ${String(t['ns_per_px'])}, not the slope ${SLOPE.toFixed(5)} within 1%`);
  if (typeof t['ns_per_pass'] !== 'number' || !within(t['ns_per_pass'], 36_000, 0.01)) out.push(`${PASS}: ns_per_pass is ${String(t['ns_per_pass'])}, not the 36,000 left at the small size within 1%`);
  for (const edge of [256, 1024] as const) {
    const costed = costOfScene(deepShow(), fitted.path, scratch(), sceneDoc([edge, edge], { class: 'export' }));
    presented(costed, `the scene at ${edge} × ${edge}`);
    const ms = passGpuMs(costed.cost, PASS);
    const ns = ms === null ? null : ms * 1e6;
    console.log(`AC2 ${PASS} estimated at ${edge} × ${edge}: ${String(ns)} ns against a reading of ${READINGS[edge]} ns`);
    if (ns === null || !within(ns, READINGS[edge], 0.01)) out.push(`${PASS} at ${edge} × ${edge}: the estimate is ${String(ns)} ns, not within 1% of the ${READINGS[edge]} ns it was fitted on`);
  }
  return out;
}

describe('AC2 a pass that grows with its pixels is fitted on both parts, and its estimate meets its readings', () => {
  it('AC2 the bench writes the slope and the 36 µs left at 256 × 256, and the estimate at each size is within 1% of its reading', () => {
    const fitted = benchFits(scratch(), { [PASS]: READINGS });
    none(slopedPassFailures(fitted), 'the fit of the sloped pass and its estimates');
  });

  it('AC2 a planted bench that keeps the slope alone estimates the small size far under its reading and fails', () => {
    const fitted = benchFits(scratch(), { [PASS]: READINGS }, 'keeps_slope_alone');
    failsNaming(slopedPassFailures(fitted), ['ns_per_pass', '256 × 256'], 'the planted bench that keeps the slope alone');
  });
});
