import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, ask, bakeCall, bodyId, firstNames, followFailures, keep, labWorld, mapOf, none, prebuild, ragdollOf, relative, sceneOf, statesOf, turnAbout, useTemp,
  type JsonObject, type Planted,
} from './helpers.ts';
import { CHARACTER, DRIVE_START, SKELETON, STICK, STICK_RIG, TURN_DEG } from './rig.ts';

prebuild();
const temp = useTemp();

const RATE = 120;
const STEPS = DRIVE_START + RATE;
const AT_030 = DRIVE_START + Math.round(0.3 * RATE);
const ARM = bodyId('arm');

function drive(planted?: Planted): number[] {
  const store = temp();
  const map = mapOf(STICK, (b) => (b.name === 'base' ? 'kinematic' : { driven: { hz: 2, damping_ratio: 1 } }));
  const scene = sceneOf({ title: 'A capsule driven back to its clip', sha: keep(store, STICK_RIG.glb), at: [0, 0, 0], clip: 'turn', span: '3s', world: labWorld({ rate: RATE, gravity: false, floor: false, map }) });
  const [baked] = ask([bakeCall({ scene, evidence: store }, STEPS, DRIVE_START)], planted);
  const what = planted ?? 'the driven capsule';
  const base = statesOf(baked as JsonObject, bodyId('base'), STEPS + 1, what);
  const arm = statesOf(baked as JsonObject, ARM, STEPS + 1, what);
  expect(Math.hypot(...arm[DRIVE_START]!.angular), `${what}: ${ARM} is released at rest`).toBeLessThan(1);
  return arm.map((s, k) => turnAbout(relative(base[k]!.rot, s.rot), [0, 0, 1]));
}
function driveFailures(angles: readonly number[]): string[] {
  const out: string[] = [];
  if (!(Math.abs(angles[DRIVE_START]! - TURN_DEG) <= 0.5)) out.push(`${ARM} starts ${angles[DRIVE_START]!.toFixed(2)}° from its target, not ${TURN_DEG}°`);
  if (!(Math.abs(angles[AT_030]!) <= 5)) out.push(`${ARM} is ${angles[AT_030]!.toFixed(2)}° from its target at 0.30 s, not within 5°`);
  const past = angles.slice(DRIVE_START).reduce((m, a, i) => (a < m.a ? { a, k: DRIVE_START + i } : m), { a: Infinity, k: DRIVE_START });
  if (past.a < -1) out.push(`${ARM} passes its target by ${(-past.a).toFixed(2)}° at step ${past.k}, more than 1°`);
  return out;
}

describe(`${AC[4]} a driven bone reaches its animated rotation as the closed form at hz and damping ratio says, and a kinematic bone follows its clip`, () => {
  it(`${AC[4]} a capsule on a ball joint driven at 2 Hz and damping ratio 1, turned 30° from its target and released at rest, is within 5° of it by 0.30 s and never passes it by more than 1°`, () => {
    none(driveFailures(drive()), 'the drive against its closed form');
  }, TIMEOUT);

  it(`${AC[4]} every bone of a kinematic ragdoll started at step 300 of the walk follows its clip within 1e-4 at every step`, () => {
    const store = temp();
    const steps = 360;
    const scene = sceneOf({ title: 'A kinematic ragdoll following the walk', sha: keep(store, CHARACTER.glb), at: [0, 0, 0], clip: 'walk', span: '8s', world: labWorld({ rate: 60, gravity: true, floor: true, map: mapOf(SKELETON, () => 'kinematic') }) });
    const [baked] = ask([bakeCall({ scene, evidence: store }, steps, 300)]);
    const every = Array.from({ length: steps - 300 + 1 }, (_, i) => 300 + i);
    none(followFailures(ragdollOf(baked, steps + 1, 'the kinematic walk'), CHARACTER, 'walk', 60, [0, 0, 0], every, 1e-4), 'kinematic bones follow the walk');
  }, TIMEOUT);

  it(`${AC[4]} a planted drive that reads hz as rad/s (ragdoll_hz_as_rad) is still at 26.3° at 0.30 s and fails, naming the bone`, () => {
    const planted: Planted = 'ragdoll_hz_as_rad';
    const angles = drive(planted);
    expect(Math.abs(angles[AT_030]! - 26.3), `${planted}: at 0.30 s the capsule is ${angles[AT_030]!.toFixed(2)}° from its target, within 1° of 26.3°`).toBeLessThanOrEqual(1);
    firstNames(driveFailures(angles), `${ARM} is`, planted);
  }, TIMEOUT);
});
