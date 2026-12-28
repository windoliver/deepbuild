import { describe, expect, test } from 'vitest';
import {
  AC, FERRY, LIFT, PLANTS, TIMEOUT, caught, checkpointsOf, hashesOf, jump, none, onPlate, plate, platformScene, prebuild, rider, ridersOf, run, sceneBake,
  seekDiffers, useTemp, walk, type JsonObject, type Key, type Plant, type Vec3,
} from './helpers.ts';

prebuild(['shipped']);
const temp = useTemp();
const STEPS = 1200;
const MOVING: [number, number] = [60, 540];
const along = (x: number): Key[] => {
  const at: Vec3 = [x, -0.1, 0];
  return [[0, at], [0.5, at], [4.5, [x + 8, -0.1, 0]]];
};
const SCENE = (): JsonObject => platformScene(rider(onPlate(0)), [plate(LIFT, [2, 2], [0, -0.1, 0], along(0)), plate(FERRY, [2, 2], [5, -0.1, 0], along(5))]);
const TRACK = (): JsonObject[] => [walk(0, [0, 0, 0]), jump(300), walk(300, [4, 0, 0]), walk(410, [0, 0, 0])];

function course(plant?: Plant) {
  const store = temp();
  const [reply] = run([sceneBake(SCENE(), STEPS, TRACK(), { store, checkpoints: true })], plant);
  const rs = ridersOf(reply!, 'the course');
  const checkpoints = checkpointsOf(reply!);
  const seeks = run(checkpoints.map((c) => ({ ...sceneBake(SCENE(), STEPS, TRACK()), call: 'seek', store, to: c, play: STEPS - c })), plant);
  const failures = checkpoints.flatMap((c, i) => seekDiffers(rs, hashesOf(reply!), c, seeks[i]!, STEPS));
  return { rs, checkpoints, failures };
}

describe(`${AC[4]} a course with a carried ride, a jump off a moving platform and a landing on another seeks as it plays`, () => {
  test(`${AC[4]} the 1,200-step course gives the straight run's step hashes and states when seeked from each checkpoint, mid-ride included`, () => {
    const { rs, checkpoints, failures } = course();
    const lands = rs.findIndex((r, k) => k > 300 && r.grounded && r.standsOn === FERRY);
    expect([rs[299]!.standsOn, lands > 300 && lands < MOVING[1]], `it rides the lift up to the jump at step 300 and lands on the ferry while it moves (first on it at ${lands})`).toEqual([LIFT, true]);
    const midRide = checkpoints.filter((c) => c > MOVING[0] && c < MOVING[1] && (rs[c]!.standsOn === LIFT || rs[c]!.standsOn === FERRY));
    expect(midRide, `a checkpoint falls mid-ride (checkpoints ${checkpoints.join(', ')})`).not.toEqual([]);
    none(failures, 'seeks from each checkpoint against the straight run');
  }, TIMEOUT);

  test(`${AC[4]} a planted checkpoint that leaves out the body it stands on (${PLANTS.checkpointDropsStandsOn}) fails, naming the first step and that field`, () => {
    const { rs, checkpoints, failures } = course(PLANTS.checkpointDropsStandsOn);
    caught(failures, PLANTS.checkpointDropsStandsOn);
    const first = checkpoints.find((c) => rs[c]!.standsOn !== null);
    expect(failures[0], `the first failure names checkpoint ${first}, the first standing on a body, and the field stands_on`).toContain(`first differs at step ${first}, field stands_on`);
  }, TIMEOUT);
});
