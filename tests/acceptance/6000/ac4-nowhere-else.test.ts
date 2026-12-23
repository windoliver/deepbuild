import { describe, it } from 'vitest';
import { HELD, MIRROR, POND, SUN, YARD, look, yard, type Floor, type Item } from './fixtures.ts';
import { AC, failsNaming, none, requireMetal, runGpu, shotsOf, drawing, useBin, useDir, type JsonObject } from './helpers.ts';
import { besideFailures, plainReflectionMissing, plainShadowMissing, reflectionParts, strayedFrom, type Shot } from './judges.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const WITH_REFLECTION: JsonObject = { targets: ['final', 'linear', 'ids', 'reflection'] };
function drawnAs(floor: Floor, through: 'cam_a' | 'cam_b' = 'cam_a'): Record<Item, Shot> {
  const out = dir(); const fields = floor === 'ground' ? {} : WITH_REFLECTION;
  const call = (as: Item): JsonObject => drawing(out, yard({ floor, as, through }), look(), fields);
  return shotsOf(out, { held: call('held'), plain: call('plain'), none: call('none') }, (calls) => runGpu(gpu(), out, calls));
}

describe(`${AC[4]} what a held box leaves alone`, () => {
  it(`${AC[4]} outside the box's silhouette grown by 2 px the frame is the frame without it byte for byte, the ground's shadows included, where the same box drawn as a plain item casts one`, () => {
    requireMetal();
    const { held, plain, none: bare } = drawnAs('ground');
    none([...besideFailures(held, bare, YARD), ...plainShadowMissing(plain, bare, YARD), ...strayedFrom(plain, held, HELD)], 'the held box over the ground');
  });

  it(`${AC[4]} a mirror floor and a calm water part hold no pixel of the box in their reflections, where the same box drawn as a plain item shows in both`, () => {
    requireMetal();
    none(([['mirror', MIRROR], ['pond', POND]] as const).flatMap(([floor, mirror]) => {
      const { held, plain, none: bare } = drawnAs(floor);
      return [...besideFailures(held, bare, YARD), ...reflectionParts(held, bare, YARD, mirror), ...plainReflectionMissing(plain, bare, YARD)].map((f) => `on ${mirror}, ${f}`);
    }), 'the held box over the mirror floor and the calm pond');
  });

  it(`${AC[4]} through a second camera nothing of the box draws, where the same box drawn as a plain item does`, () => {
    requireMetal();
    const { held, plain, none: bare } = drawnAs('ground', 'cam_b');
    const same = (['final', 'linear'] as const).every((t) => held.targets[t]!.bytes.equals(bare.targets[t]!.bytes));
    none([
      ...(plain.count(HELD) > 0 ? [] : [`the second camera doesn't look at where ${HELD} stands, so it can't show a fault`]),
      ...(held.count(HELD) === 0 ? [] : [`the second camera draws ${held.count(HELD)} pixels of ${HELD}, which cam_a holds`]),
      ...(same ? [] : [`the second camera's frame differs from the frame without ${HELD}`]),
    ], 'the second camera');
  });

  it(`${AC[4]} a planted renderer that draws the held box into the shadow maps darkens the ground, naming the light`, () => {
    requireMetal();
    const out = dir();
    const { bare } = shotsOf(out, { bare: drawing(out, yard({ as: 'none' }), look()) }, (calls) => runGpu(gpu(), out, calls));
    const { planted } = shotsOf(out, { planted: drawing(out, yard({ as: 'held' }), look()) }, (calls) => runGpu(gpu(), out, calls, 'held_casts_shadows'));
    failsNaming(besideFailures(planted, bare, YARD), `the light ${SUN}`, 'a renderer that draws the held box into the shadow maps');
  });
});
