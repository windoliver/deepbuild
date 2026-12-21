import { describe, expect, it } from 'vitest';
import {
  AC, DOLL, TIMEOUT, arr, ask, bakeCall, checkCall, entryOf, firstNames, isObject, keep, labWorld, none, obj, prebuild, sceneOf, show, useTemp,
  type JsonObject, type On, type Planted,
} from './helpers.ts';
import { CHARACTER, SKELETON, type Bone } from './rig.ts';

prebuild();
const temp = useTemp();

const fullMap = (): JsonObject => Object.fromEntries(SKELETON.map((b) => [b.name, entryOf(b, 'free')]));
const withoutTwist = (map: JsonObject, bone: string): JsonObject =>
  ({ ...map, [bone]: Object.fromEntries(Object.entries(obj(map[bone], bone)).filter(([k]) => k !== 'twist')) });
const TAIL: Bone = { name: 'tail', parent: 'pelvis', t: [0, 0, -0.1], radius: 0.03, length: 0.3, swing: 20, twist: [-10, 10] };
const MAPS = {
  whole: fullMap,
  forearmUntwisted: () => withoutTwist(fullMap(), 'forearm_l'),
  tailed: () => ({ ...fullMap(), tail: entryOf(TAIL, 'free') }),
  elliptical: () => ({ ...fullMap(), upper_arm_l: { ...obj(fullMap()['upper_arm_l'], 'upper_arm_l'), swing: [40, 30] } }),
};
const onMap = (store: string, map: JsonObject): On => ({
  scene: sceneOf({ title: 'A ragdoll checked against its skin', sha: keep(store, CHARACTER.glb), at: [0, 0, 0], clip: null, span: '2s', world: labWorld({ rate: 60, gravity: true, floor: true, map }) }),
  evidence: store,
});

const errorsOf = (reply: JsonObject | undefined, what: string): JsonObject[] => {
  expect(reply?.['ok'], `${what}: the check ran: ${show(reply)}`).toBe(true);
  return arr(reply!['issues'], `${what}: issues`).filter(isObject).filter((i) => i['severity'] === 'error');
};
const names = (path: string, bone: string): boolean => {
  const parts = path.split(/[/.]/).filter((p) => p !== '');
  return parts.some((_, i) => parts.slice(i, i + 4).join('/') === `ragdolls/${DOLL}/map/${bone}`);
};
function refusalFailures(reply: JsonObject | undefined, bone: string, code: string, what: string): string[] {
  const errors = errorsOf(reply, what);
  return errors.some((i) => i['code'] === code && typeof i['path'] === 'string' && names(i['path'], bone))
    ? []
    : [`${what}: no error issue refuses ${bone} at ragdolls/${DOLL}/map/${bone} with ${code}; the errors: ${show(errors)}`];
}

describe(`${AC[1]} a bone map with a missing limit, a bone the skin lacks or an unequal swing cone on Rapier is refused at check, naming the bone`, () => {
  it(`${AC[1]} forearm_l with swing and no twist, a map naming tail, which the skin lacks, and upper_arm_l with swing [40°, 30°] are each refused naming the bone, where the whole map is admitted`, () => {
    const store = temp();
    const [whole, untwisted, tailed, elliptical] = ask([MAPS.whole, MAPS.forearmUntwisted, MAPS.tailed, MAPS.elliptical].map((m) => checkCall(onMap(store, m()))));
    none(errorsOf(whole, 'the whole map').map((i) => show(i)), 'the 15-bone map with every limit is admitted');
    none([
      ...refusalFailures(untwisted, 'forearm_l', 'physics.missing_field', 'forearm_l without twist'),
      ...refusalFailures(tailed, 'tail', 'ref_unresolved', 'a map naming tail'),
      ...refusalFailures(elliptical, 'upper_arm_l', 'physics.backend_cap', 'upper_arm_l with swing [40, 30]'),
    ], 'each map is refused at check, naming the bone');
  }, TIMEOUT);

  it(`${AC[1]} a planted recipe that fills the missing twist with a default (ragdoll_default_limit) builds the ragdoll and fails, naming forearm_l`, () => {
    const store = temp();
    const planted: Planted = 'ragdoll_default_limit';
    const on = onMap(store, MAPS.forearmUntwisted());
    const [checked, baked] = ask([checkCall(on), bakeCall(on, 2, null)], planted);
    expect(isObject(obj(baked?.['ragdolls'], `${planted}: the bake's ragdolls`)[DOLL]), `${planted} builds the ragdoll: ${show(baked)}`).toBe(true);
    firstNames(refusalFailures(checked, 'forearm_l', 'physics.missing_field', planted), 'forearm_l', planted);
  }, TIMEOUT);
});
