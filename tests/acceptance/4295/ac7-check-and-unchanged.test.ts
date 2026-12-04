import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, AXLE, LIGHT_INERTIA, LOAD, REFUSAL, STALL, STEP_LINT, TIMEOUT, bakeRecord, capMotor, flywheelWorld, hasIssue, issuesOf, mergeBaseBin, none, pairMotor, physicsRelease, prebuild,
  type JsonObject,
} from './helpers.ts';

prebuild(['shipped', 'release']);

const ID = AC[7];
const MOTOR = `joints/${AXLE}/motor`;
const REFUSALS: { what: string; motor: JsonObject; path: string }[] = [
  { what: 'a stall of 0', motor: pairMotor({ stall: 0 }), path: `${MOTOR}/stall` },
  { what: 'a free speed of −20 rad/s', motor: pairMotor({ free_speed: -1145.9155902616465 }), path: `${MOTOR}/free_speed` },
  { what: 'a cap beside the pair', motor: pairMotor({ max_torque: STALL }), path: `${MOTOR}/max_torque` },
];

describe(`${ID} the check refuses a bad pair and lints a motor the step can't resolve, and capped motors bake the merge base's bytes`, () => {
  it(`${ID} a stall or free speed of 0 or less and a motor writing both a cap and the pair are refused with ${REFUSAL}, naming the joint's field; ${STEP_LINT} names the 0.001 kg·m² motor with stall 2 N·m and free_speed 20 rad/s and not the 0.5 kg·m² one`, () => {
    const refused = REFUSALS.flatMap(({ what, motor, path }) => {
      const issues = issuesOf(flywheelWorld({ motor }), what);
      return hasIssue(issues, REFUSAL, path) ? [] : [`a motor with ${what}: the check raises no ${REFUSAL} at ${path}; its issues are ${JSON.stringify(issues).slice(0, 400)}`];
    });
    const light = issuesOf(flywheelWorld({ motor: pairMotor(), inertia: LIGHT_INERTIA }), 'the 0.001 kg·m² flywheel');
    const heavy = issuesOf(flywheelWorld({ motor: pairMotor() }), 'the 0.5 kg·m² flywheel');
    none([
      ...refused,
      ...(hasIssue(light, STEP_LINT, MOTOR) ? [] : [`the 0.001 kg·m² flywheel: the check raises no ${STEP_LINT} at ${MOTOR}; its issues are ${JSON.stringify(light).slice(0, 400)}`]),
      ...(heavy.some((i) => i['code'] === STEP_LINT) ? [`the 0.5 kg·m² flywheel, whose speed changes by 0.033 rad/s a step, raises ${STEP_LINT}: ${JSON.stringify(heavy).slice(0, 400)}`] : []),
    ], 'the refusals and the lint');
  }, TIMEOUT);

  it(`${ID} a world whose motors all write a cap gives bake bytes equal to the merge base's`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-4295-base-'));
    try {
      const base = mergeBaseBin(dir);
      expect(base.error, `the merge base ${base.sha} builds its release deep-physics`).toBe('');
      const world = flywheelWorld({ motor: capMotor(STALL), load: LOAD });
      const want = bakeRecord(base.bin, world, 2);
      const got = bakeRecord(physicsRelease(), world, 2);
      expect(want.problem, `the merge base bakes the capped world`).toBe('');
      expect(got.problem, `this build bakes the capped world`).toBe('');
      expect({ key: got.key, digest: got.digest }, `the capped world's bake record equals the merge base ${base.sha}'s`).toEqual({ key: want.key, digest: want.digest });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
