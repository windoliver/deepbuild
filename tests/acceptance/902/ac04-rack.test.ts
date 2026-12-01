import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, claimId, claimOf, presented, reqId, rowOf, show, useBuilds, useFolders, verdict } from '../405/helpers.ts';
import { AC, auditOver, evalCall, mechRun, passes, positionOf, probed, probesOf } from './helpers.ts';
import { docId, rackPlaceOf, rackScene } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const [AT_REST, HALF_TURN, VALUES] = [docId(1), docId(2), docId(3)];
const AUDIT = auditOver('theta', 37, ['pinion32', 'rack1']);
const probes = probesOf({ ratio: 'drive.ratio', pitch: 'rack1.pitch', length: 'rack1.length' });

describe(`${AC[4]} a pinion moves its rack by the mesh's ratio`, () => {
  it(`${AC[4]} a 32-tooth pinion at module 4 mm turned through 180° moves a rack whose driver reads the mesh's ratio by 201.06 mm within 0.01 mm, and the audit over that sweep passes`, () => {
    const place = rackPlaceOf(bin(FULL), folder());
    const rack = ['items/rack1/at/pos'];
    const [rest, restAt, half, halfAt, values, read, v] = mechRun(bin(FULL), folder(), [AT_REST, HALF_TURN, VALUES], { [claimId(1)]: claimOf(AT_REST, reqId(1), AUDIT) }, [
      show(AT_REST, rackScene(place, 0)), evalCall(AT_REST, rack), show(HALF_TURN, rackScene(place, 180)), evalCall(HALF_TURN, rack),
      show(VALUES, rackScene(place, 0, probes.items, probes.drivers)), evalCall(VALUES, probes.paths), verdict(claimId(1)),
    ]);
    presented(rest!, 'the pinion and rack at 0°');
    presented(half!, 'the pinion and rack at 180°');
    presented(values!, 'the pinion and rack with their values read');
    expect(Math.abs(probed(read!, 'ratio', 'the rack mesh\'s ratio') - 64), 'the mesh\'s ratio reads the pinion\'s pitch radius, 64 mm per radian').toBeLessThanOrEqual(1e-6);
    expect(Math.abs(probed(read!, 'pitch', 'the rack\'s pitch') - Math.PI * 4), 'the rack\'s pitch reads π × 4 mm').toBeLessThanOrEqual(1e-6);
    expect(Math.abs(probed(read!, 'length', 'the rack\'s length') - place.frame.length), `the rack's length reads the built rack's ${place.frame.length.toFixed(3)} mm`).toBeLessThanOrEqual(0.01);
    const moved = Math.abs(positionOf(halfAt!, 'rack1', 'the rack at 180°')[place.slides]! - positionOf(restAt!, 'rack1', 'the rack at 0°')[place.slides]!) * 1000;
    expect(Math.abs(moved - 201.06), `the rack moves 201.06 mm, got ${moved.toFixed(4)} mm`).toBeLessThanOrEqual(0.01);
    passes(rowOf(v!, reqId(1), 'the geometry audit over the pinion\'s half turn'), 'the geometry audit over the sweep from 0° to 180°');
  }, TIMEOUT);
});
