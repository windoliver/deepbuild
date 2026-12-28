import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, ask, bakeCall, bodyId, centreVelocity, firstNames, followFailures, keep, labWorld, mapOf, none, prebuild, ragdollOf, sceneOf, statesById, useTemp,
  type JsonObject, type On, type Planted,
} from './helpers.ts';
import { BONES, CHARACTER, SKELETON, type V3 } from './rig.ts';

prebuild();
const temp = useTemp();

const RATE = 60;
const START = 300;
const STEPS = START + 2;
const PLACE: V3 = [0, 0, 0];

const walkOn = (store: string): On => ({
  scene: sceneOf({ title: 'A ragdoll started mid-walk', sha: keep(store, CHARACTER.glb), at: PLACE, clip: 'walk', span: '8s', world: labWorld({ rate: RATE, gravity: true, floor: true, map: mapOf(SKELETON, () => 'free') }) }),
  evidence: store,
});

function startFailures(reply: JsonObject | undefined, what: string): string[] {
  const doll = ragdollOf(reply, STEPS + 1, what);
  const out = doll.start === START ? [] : [`${what}: the ragdoll reports its start at ${String(doll.start)}, not step ${START}`];
  out.push(...followFailures(doll, CHARACTER, 'walk', RATE, PLACE, [START], 1e-4));
  const states = statesById(reply!, BONES, STEPS + 1, what);
  for (const bone of BONES) {
    const got = states.get(bone)![START]!.linear;
    const want = centreVelocity(CHARACTER, bone, 'walk', RATE, START, PLACE);
    const gap = Math.hypot(got[0] - want[0], got[1] - want[1], got[2] - want[2]);
    if (!(gap <= 1e-3)) out.push(`${bodyId(bone)}: its linear velocity at step ${START} is [${got.map((x) => x.toFixed(4)).join(', ')}] m/s, ${gap.toExponential(3)} m/s from its capsule's movement from step ${START - 1} to step ${START} over one step, [${want.map((x) => x.toFixed(4)).join(', ')}]`);
  }
  return out;
}

describe(`${AC[2]} a 15-bone ragdoll started at step 300 of a walk takes the clip's pose at that step and its velocity over the step before`, () => {
  it(`${AC[2]} the first step's bone matrices equal the walk's evaluated pose at step 300 within 1e-4, and each body's linear velocity its capsule's movement from step 299 to step 300 within 1e-3 m/s`, () => {
    const [baked] = ask([bakeCall(walkOn(temp()), STEPS, START)]);
    none(startFailures(baked, 'the walk started at step 300'), 'the ragdoll starts from the animated pose and its velocity');
  }, TIMEOUT);

  it(`${AC[2]} a planted start from the bind pose (ragdoll_start_bind) fails, naming the first bone whose matrix differs and by how much`, () => {
    const planted: Planted = 'ragdoll_start_bind';
    const [baked] = ask([bakeCall(walkOn(temp()), STEPS, START)], planted);
    const failures = startFailures(baked, planted);
    firstNames(failures, `${bodyId(BONES[0]!)}: its matrix at step ${START} differs`, planted);
    expect(failures[0], `${planted}: the first failure says by how much`).toMatch(/by \d\.\d+e[+-]\d+$/);
  }, TIMEOUT);
});
