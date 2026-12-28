import { describe, it } from 'vitest';
import { SHADOW_PASSES, TURNS, boxUnderASun, charged, costOf, failsNaming, none, presented, useDeepShow, useScratch, type Scene } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();
const SIZE: [number, number] = [1280, 720];
const PLANT = 'charges_every_pass';

function chargedPasses(scene: Scene, passes: readonly string[], planted?: string): string[] {
  const costed = costOf(deepShow(), scratch(), scene, planted);
  presented(costed, scene.title);
  return passes.flatMap((pass) => {
    const c = charged(costed.cost, pass);
    console.log(`AC3 ${scene.title}${planted ? ` (planted ${planted})` : ''}: ${pass} charged ${c.gpuMs} ms and ${c.gpuMb} MB`);
    return c.gpuMs > 0 || c.gpuMb > 0 ? [`${scene.title} is charged ${pass}: ${c.gpuMs} ms of GPU and ${c.gpuMb} MB`] : [];
  });
}

function passesChargedThatAreOff(planted?: string): string[] {
  const unshadowed = boxUnderASun('Unshadowed box', SIZE);
  const mirrorless = boxUnderASun('Mirrorless shadowed box', SIZE);
  TURNS['scene3d.cascade']!(mirrorless);
  return [...chargedPasses(unshadowed, SHADOW_PASSES, planted), ...chargedPasses(mirrorless, ['scene3d.mirror'], planted)];
}

describe('AC3 a document is charged a pass only when it turns that pass on', () => {
  it('AC3 a box under an unshadowed sun is charged no shadow pass, and a box under a shadowed sun with no mirror no mirror pass', () => {
    none(passesChargedThatAreOff(), 'the passes charged to documents that turn them off');
  });

  it('AC3 a planted estimate that charges every registered pass fails, naming the pass and the document', () => {
    failsNaming(passesChargedThatAreOff(PLANT), ['scene3d.shadow', 'Unshadowed box', 'scene3d.mirror', 'Mirrorless shadowed box'], `the planted estimate ${PLANT}`);
  });
});
