import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, brief, claimId, claimOf, presented, raised, reqId, rowOf, show, useBuilds, useFolders, verdict } from '../405/helpers.ts';
import { AC, KIND_RULES, entriesOf, evalCall, mechRun, names, numbersIn, passes, probed, probesOf, ruleOf } from './helpers.ts';
import { docId, pairFrameOf, pairScene } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const [MESHED, MOVED, MIXED] = [docId(1), docId(2), docId(3)];
const ratio = probesOf({ ratio: 'pair.ratio' });
const isDistance = (x: number): boolean => Math.abs(x - 41) <= 0.005 || Math.abs(x - 0.041) <= 0.000005;

describe(`${AC[2]} a mesh holds a pair to one module and its center distance`, () => {
  it(`${AC[2]} an 18-tooth and a 36-tooth gear at module 1.5 mm with centers 40.5 mm apart pass every mesh rule and the mesh's ratio reads 0.5; 41 mm apart the pair fails mech.center_distance naming both gears and the distance; a pair of module 1.5 mm and 2 mm is INVALID naming both`, () => {
    const frame = pairFrameOf(bin(FULL), folder());
    const claims = { [claimId(1)]: claimOf(MESHED, reqId(1), KIND_RULES), [claimId(2)]: claimOf(MOVED, reqId(2), KIND_RULES), [claimId(3)]: claimOf(MIXED, reqId(3), KIND_RULES) };
    const [meshed, read, , mixed, v1, v2, v3] = mechRun(bin(FULL), folder(), [MESHED, MOVED, MIXED], claims, [
      show(MESHED, pairScene(frame, { extra: ratio.items, drivers: ratio.drivers })), evalCall(MESHED, ratio.paths),
      show(MOVED, pairScene(frame, { centresMm: 41 })), show(MIXED, pairScene(frame, { wheelModule: 2, centresMm: 49.5 })),
      verdict(claimId(1)), verdict(claimId(2)), verdict(claimId(3)),
    ]);
    presented(meshed!, 'the pair 40.5 mm apart');
    passes(rowOf(v1!, reqId(1), 'the pair 40.5 mm apart'), 'the mesh rules on the pair 40.5 mm apart');
    expect(Math.abs(probed(read!, 'ratio', 'the mesh\'s ratio') - 0.5), 'the mesh\'s ratio reads 0.5').toBeLessThanOrEqual(1e-9);

    const apart = rowOf(v2!, reqId(2), 'the pair 41 mm apart');
    expect(apart.result, `the pair 41 mm apart fails its mesh rules: ${brief(apart.raw, 2500)}`).toBe('FAIL');
    const distance = raised(apart).map((i) => i.raw).filter((i) => ruleOf(i) === 'mech.center_distance');
    expect(distance.some((i) => names(i, 'pinion18') && names(i, 'wheel36') && numbersIn(i).some(isDistance)), `mech.center_distance names pinion18, wheel36 and the 41 mm between them: ${brief(raised(apart).map((i) => i.raw), 2500)}`).toBe(true);

    const mixedRow = rowOf(v3!, reqId(3), 'the pair of module 1.5 mm and 2 mm');
    expect(mixedRow.result, `a pair of module 1.5 mm and 2 mm is INVALID: ${brief(mixedRow.raw, 2500)}`).toBe('INVALID');
    const naming = entriesOf(mixed!, mixedRow).filter((e) => names(e, 'pinion18') && names(e, 'wheel36'));
    expect(naming.length, `the refusal names both gears: ${brief(entriesOf(mixed!, mixedRow), 2500)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
