import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, influenceRun, none, pointName, rangeFailures, requireMetal, sampleFailures, seeded, shownInfluences, unread, useBin, useDir, type Point } from './helpers.ts';
import { CLIP, CLIPS, blendRigGlb } from './rig.ts';

const SAMPLES: Point[] = CLIPS.map((c) => CLIP[c].at);
const random = seeded(926);
const INSIDE: Point[] = [];
while (INSIDE.length < 50) {
  const p: Point = [4 * random() - 2, 4 * random() - 2];
  if (Math.abs(p[0]) + Math.abs(p[1]) < 1.99) INSIDE.push(p);
}
const ACROSS = 1e-9;
const EDGE_PAIRS: [Point, Point][] = (['forward', 'left', 'back', 'right'] as const).flatMap((c) => [0.25, 0.5, 0.75].map((s): [Point, Point] => {
  const [vx, vy] = CLIP[c].at;
  const n = Math.hypot(vx, vy);
  const [nx, ny] = [-vy / n, vx / n];
  return [[s * vx + ACROSS * nx, s * vy + ACROSS * ny], [s * vx - ACROSS * nx, s * vy - ACROSS * ny]];
}));

describe(`${AC[4]} blend2's influences at its five sample points and inside its hull`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[4]} each sample point gives its own clip influence 1 and the others 0 exactly; at 50 seeded points inside the hull every influence is at least 0 and they sum to 1 within 1e-6; on either side of each triangle edge they agree within 1e-6`, () => {
    requireMetal();
    const points = [...SAMPLES, ...INSIDE, ...EDGE_PAIRS.flat()];
    const read = influenceRun(gpu(), dir(), blendRigGlb(), 'five-samples', points);
    const failures = [...sampleFailures(read.slice(0, 5)), ...rangeFailures(read.slice(5, 55), 1e-6)];
    EDGE_PAIRS.forEach(([a, b], k) => {
      const [wa, wb] = [read[55 + 2 * k]!.w, read[56 + 2 * k]!.w];
      if (typeof wa === 'string' || typeof wb === 'string') { failures.push(`across the edge at ${pointName(a)} and ${pointName(b)}: ${String(typeof wa === 'string' ? wa : wb)}`); return; }
      const gap = Math.max(...CLIPS.map((c) => Math.abs(wa[c] - wb[c])));
      if (!(gap <= 1e-6)) failures.push(`across the edge at ${pointName(a)} and ${pointName(b)} the influences differ by ${gap}: ${shownInfluences(wa)} against ${shownInfluences(wb)}`);
    });
    none(failures, 'blend2 over the five clips');
  }, TIMEOUT);

  it(`${AC[4]} planted blend2_inverse_distance gives the forward clip an influence above 0 at the left sample (2, 0) and fails, naming the point`, () => {
    requireMetal();
    const read = influenceRun(gpu(), dir(), blendRigGlb(), 'five-samples-planted', SAMPLES, 'blend2_inverse_distance');
    none(unread(read), 'blend2_inverse_distance draws the blend');
    const failures = sampleFailures(read);
    failsNaming(failures.filter((f) => f.includes('the forward clip')), [`left sample ${pointName(CLIP.left.at)}`], 'blend2 under blend2_inverse_distance');
  }, TIMEOUT);
});
