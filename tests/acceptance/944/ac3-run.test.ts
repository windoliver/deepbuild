import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, ask, bakeCall, bodyId, firstNames, keep, labWorld, mapOf, none, prebuild, sceneOf, statesOf, useTemp,
  type JsonObject, type Planted,
} from './helpers.ts';
import { CHARACTER, SKELETON } from './rig.ts';

prebuild();
const temp = useTemp();

const RATE = 60;
const START = 300;
const STEPS = START + 30;
const PELVIS = bodyId('pelvis');

function run(planted?: Planted): number {
  const store = temp();
  const scene = sceneOf({ title: 'A ragdoll started mid-run', sha: keep(store, CHARACTER.glb), at: [0, 0, 0], clip: 'run', span: '8s', world: labWorld({ rate: RATE, gravity: true, floor: true, map: mapOf(SKELETON, () => 'free') }) });
  const [baked] = ask([bakeCall({ scene, evidence: store }, STEPS, START)], planted);
  const pelvis = statesOf(baked as JsonObject, PELVIS, STEPS + 1, planted ?? 'the run started at step 300');
  return pelvis[STEPS]!.pos[2] - pelvis[START]!.pos[2];
}
const travelFailures = (travel: number): string[] =>
  (travel >= 1 ? [] : [`${PELVIS} travels ${travel.toFixed(3)} m along the run's heading (+Z) in the 30 steps after the start at step ${START}, under 1.0 m`]);

describe(`${AC[3]} a ragdoll started mid-run at 4 m/s carries the run's velocity`, () => {
  it(`${AC[3]} started at step 300 of the 4 m/s run at 60 Hz, the pelvis travels at least 1.0 m along the run's heading in the next 30 steps`, () => {
    none(travelFailures(run()), 'the pelvis carries the run');
  }, TIMEOUT);

  it(`${AC[3]} a planted start at zero velocity (ragdoll_start_still) travels under 0.2 m and fails, naming the pelvis and the distance`, () => {
    const planted: Planted = 'ragdoll_start_still';
    const travel = run(planted);
    expect(travel, `${planted}: the pelvis travels under 0.2 m`).toBeLessThan(0.2);
    firstNames(travelFailures(travel), new RegExp(`${PELVIS} travels -?\\d+\\.\\d{3} m`), planted);
  }, TIMEOUT);
});
