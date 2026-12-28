import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, ask, bakeCall, bodyId, firstNames, keep, labWorld, mapOf, none, prebuild, sceneOf, statesById, useTemp,
  type JsonObject, type Planted,
} from './helpers.ts';
import { BONES, CHARACTER, JOINED, SKELETON } from './rig.ts';

prebuild();
const temp = useTemp();

const START = 1;
const STEPS = START + 120;

function restFailures(planted?: Planted): string[] {
  const store = temp();
  const scene = sceneOf({ title: 'A free ragdoll in its T-pose, gravity off', sha: keep(store, CHARACTER.glb), at: [0, 0, 0], clip: null, span: '4s', world: labWorld({ rate: 60, gravity: false, floor: false, map: mapOf(SKELETON, () => 'free') }) });
  const [baked] = ask([bakeCall({ scene, evidence: store }, STEPS, START)], planted);
  const states = statesById(baked as JsonObject, BONES, STEPS + 1, planted ?? 'the T-pose');
  const moved = (bone: string, k: number): number => {
    const [a, b] = [states.get(bone)![START]!.pos, states.get(bone)![k]!.pos];
    return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  };
  for (let k = START + 1; k <= STEPS; k++) {
    const out = JOINED.flatMap((j) => {
      const far = Math.max(moved(j.parent!, k), moved(j.name, k));
      return far > 1e-3 ? [`joint ${bodyId(j.name)} (${bodyId(j.parent!)} to ${bodyId(j.name)}): its bodies are ${far.toExponential(3)} m from rest at step ${k}`] : [];
    });
    if (out.length) return out;
  }
  return [];
}

describe(`${AC[5]} joined capsules never collide: a free ragdoll in its T-pose with gravity off holds still`, () => {
  it(`${AC[5]} the character in its T-pose with gravity off and every bone free stays within 1e-3 m of rest for 120 steps`, () => {
    none(restFailures(), 'the T-pose at rest');
  }, TIMEOUT);

  it(`${AC[5]} a planted recipe that sets collide_connected: true on its joints (ragdoll_collide_connected) pushes them apart and fails, naming the first joint whose bodies move`, () => {
    const planted: Planted = 'ragdoll_collide_connected';
    firstNames(restFailures(planted), new RegExp(`^joint ${bodyId('')}(${JOINED.map((j) => j.name).join('|')}) `), planted);
  }, TIMEOUT);
});
