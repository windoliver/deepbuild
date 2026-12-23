import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, influenceRun, none, pointName, rangeFailures, requireMetal, seeded, shownInfluences, unread, useBin, useDir, type Influences, type Point } from './helpers.ts';
import { CLIPS, blendRigGlb } from './rig.ts';

const OUTSIDE: Point = [0, 3];
const FORWARD: Point = [0, 2];
const random = seeded(9_260);
const SEEDED: Point[] = Array.from({ length: 1_000 }, (): Point => [8 * random() - 4, 8 * random() - 4]);

function outsideFailures(outside: Influences | string, forward: Influences | string): string[] {
  if (typeof outside === 'string' || typeof forward === 'string') return [`at ${pointName(OUTSIDE)} against ${pointName(FORWARD)}: ${String(typeof outside === 'string' ? outside : forward)}`];
  const gap = Math.max(...CLIPS.map((c) => Math.abs(outside[c] - forward[c])));
  return gap <= 1e-9 ? [] : [`at ${pointName(OUTSIDE)} the influences read ${shownInfluences(outside)}, not those at ${pointName(FORWARD)}: ${shownInfluences(forward)}`];
}

describe(`${AC[6]} outside the hull blend2's point clamps to the hull`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[6]} at (0, 3) the influences equal those at (0, 2), and no influence is under 0 or over 1 at 1,000 seeded points in [−4, 4]²`, () => {
    requireMetal();
    const read = influenceRun(gpu(), dir(), blendRigGlb(), 'outside-hull', [OUTSIDE, FORWARD, ...SEEDED]);
    none([...outsideFailures(read[0]!.w, read[1]!.w), ...rangeFailures(read, null)], 'blend2 outside its hull');
  }, TIMEOUT);

  it(`${AC[6]} planted blend2_extrapolates fails, naming the point (0, 3)`, () => {
    requireMetal();
    const read = influenceRun(gpu(), dir(), blendRigGlb(), 'outside-hull-planted', [OUTSIDE, FORWARD], 'blend2_extrapolates');
    none(unread(read), 'blend2_extrapolates draws the blend');
    failsNaming([...outsideFailures(read[0]!.w, read[1]!.w), ...rangeFailures(read, null)], [pointName(OUTSIDE)], 'blend2 under blend2_extrapolates');
  }, TIMEOUT);
});
