import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, brief, claimId, claimOf, none, presented, raised, reqId, rowOf, show, useBuilds, useFolders, verdict } from '../405/helpers.ts';
import { meetingOf, radians } from './geometry.ts';
import { AC, angleOf, auditOver, mechRun, names, passes } from './helpers.ts';
import { BACKLASH_MM, CENTRES_MM, REACH, docId, pairFrameOf, pairScene, type PairFrame } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const DOC = docId(1);
const SAMPLES = 73;
const AUDIT = auditOver('theta', SAMPLES, ['pinion18', 'wheel36']);
const anglesSwept = Array.from({ length: SAMPLES }, (_, i) => (360 * i) / (SAMPLES - 1));
const READING_MM = 0.01;

function contactFailures(frame: PairFrame, ratio: number): string[] {
  return anglesSwept.flatMap((deg) => {
    const m = meetingOf(frame.pinion, radians(deg), frame.wheel, radians(frame.restDeg - deg * ratio), CENTRES_MM, REACH);
    if (m.passes) return [`at ${deg}° a tooth passes into another`];
    return m.gap <= BACKLASH_MM + READING_MM ? [] : [`at ${deg}° the nearest flanks stand ${m.gap.toFixed(4)} mm apart, past the ${BACKLASH_MM} mm backlash`];
  });
}
function judged(frame: PairFrame, ratio: 'mesh' | number) {
  const [shown, v] = mechRun(bin(FULL), folder(), [DOC], { [claimId(1)]: claimOf(DOC, reqId(1), AUDIT) }, [show(DOC, pairScene(frame, { drivenBy: 'theta', ratio })), verdict(claimId(1))]);
  presented(shown!, `the pair driven by ${ratio === 'mesh' ? 'the mesh\'s ratio' : ratio}`);
  return rowOf(v!, reqId(1), 'the geometry audit over the driving gear\'s turn');
}

describe(`${AC[3]} the driven gear turns by the mesh's ratio through a whole turn of the driver`, () => {
  it(`${AC[3]} with the 36-tooth gear driven by −θ × ratio from the mesh, the geometry audit over a sweep of the driving gear from 0° to 360° finds no tooth passing into another, and each pair is in contact within the backlash at every sample`, () => {
    const frame = pairFrameOf(bin(FULL), folder());
    none(contactFailures(frame, 0.5), `the built teeth stay in contact within the backlash at all ${SAMPLES} samples`);
    passes(judged(frame, 'mesh'), 'the geometry audit over the sweep');
  }, TIMEOUT);

  it(`${AC[3]} a planted driver that uses 0.48 fails the audit, naming the first angle where teeth pass`, () => {
    const frame = pairFrameOf(bin(FULL), folder());
    expect(contactFailures(frame, 0.48).some((f) => f.includes('passes into')), 'the built teeth pass into each other when the driven gear turns by 0.48').toBe(true);
    const row = judged(frame, 0.48);
    expect(row.result, `the audit fails the 0.48 driver: ${brief(row.raw, 2500)}`).toBe('FAIL');
    const passing = raised(row).map((i) => i.raw).filter((i) => i['code'] === 'geometry.overlap' && names(i, 'pinion18') && names(i, 'wheel36')).map(angleOf).filter((a): a is number => a !== null);
    expect(passing.length, `an overlap of pinion18 and wheel36 names the driving angle: ${brief(raised(row).map((i) => i.raw), 2500)}`).toBeGreaterThan(0);
    const first = Math.min(...passing);
    expect(first >= 2.6 && first <= 12, `the first angle named, ${first}°, is where the 0.02 lag has used up the backlash: between 2.6° and 12°`).toBe(true);
  }, TIMEOUT);
});
