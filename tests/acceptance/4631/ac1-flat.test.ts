import { describe, expect, it } from 'vitest';
import { FLOOR, benchFits, failsNaming, fittedTerms, none, refusalNaming, sealFailures, useDeepShow, useScratch, within, type Fitted } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();
const PASS = 'effects.glow';
const FLAT = { [PASS]: { 256: 30_000, 1024: 30_000 } };

function flatPassFailures(fitted: Fitted): string[] {
  const t = fittedTerms(fitted, PASS);
  const out: string[] = [];
  if (t['ns_per_px'] !== FLOOR) out.push(`${PASS}: ns_per_px is ${String(t['ns_per_px'])}, not the floor ${FLOOR}`);
  if (typeof t['ns_per_pass'] !== 'number') out.push(`${PASS}: the file writes no ns_per_pass`);
  else if (!within(t['ns_per_pass'], 30_000, 0.01)) out.push(`${PASS}: ns_per_pass is ${t['ns_per_pass']}, not 30,000 within 1%`);
  return out;
}

describe('AC1 a pass whose time does not grow with its pixels keeps its fixed part', () => {
  it('AC1 the bench writes an ns_per_pass of 30,000 and a time a pixel at the floor for a pass that reads 30 µs at both sizes, and its file seals', () => {
    const fitted = benchFits(scratch(), FLAT);
    console.log(`AC1 the fitted ${PASS}: ${JSON.stringify((fitted.file?.['terms'] as Record<string, unknown> | undefined)?.[PASS])}`);
    none(flatPassFailures(fitted), 'the fit of the flat pass');
    none(sealFailures(deepShow(), fitted.path, scratch()), 'the file the bench wrote seals');
  });

  it('AC1 a planted bench that keeps the slope alone writes no fixed part, and the seal refuses its file naming the pass', () => {
    const fitted = benchFits(scratch(), FLAT, 'keeps_slope_alone');
    expect(fitted.file, `the planted bench writes its file too: ${fitted.output}`).not.toBeNull();
    failsNaming(flatPassFailures(fitted), ['ns_per_pass'], 'the planted bench that keeps the slope alone');
    none(refusalNaming(deepShow(), fitted.path, scratch(), PASS), 'the seal refuses the planted bench\'s file');
  });
});
