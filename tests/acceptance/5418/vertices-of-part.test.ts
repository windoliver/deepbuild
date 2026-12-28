import { describe, expect, it } from 'vitest';
import { FPS, FRAMES, OTHER_PART, PART, PARTS, nearestApart, walkerGlb, weldedAt } from './fixture.ts';
import { TIMEOUT, drawnPoints, failsNaming, frameAt, none, pointFailures, requireMetal, sceneDoc, useDir, useGpu, view3d, writeAsset, writeJson } from './helpers.ts';

const OF = `walker#${PART}`;
const PLANTED = 'skin_pose_always_bind';

describe('#5418.ee114dba mark.point vertices {of: walker#body}', () => {
  const gpu = useGpu();
  const dir = useDir();

  const failuresUnder = (planted?: string): string[] => {
    const glb = walkerGlb();
    const asset = writeAsset(dir(), glb);
    const doc = writeJson(dir(), `part-points-${planted ?? 'clean'}`, sceneDoc('walker-body-points-5418', asset.sha, OF));
    const values = drawnPoints(gpu(), dir(), view3d(doc, asset), planted);
    return values.flatMap((v, n) => pointFailures(v, weldedAt(glb, [PART], n / FPS), `vertices {of: ${OF}} at ${frameAt(n)}`));
  };

  it('#5418.ee114dba vertices {of: walker#body} draws only the body part\'s welded positions, none of the pack part\'s, each within 1e-5 m of its CPU-skinned vertex at 20 sampled times; under the planted skin_pose_always_bind the check fails naming vertices {of: walker#body}', () => {
    requireMetal();
    const glb = walkerGlb();
    expect(weldedAt(glb, [PART], 0).length, 'the fixture: the body part has 32 welded positions').toBe(32);
    expect(weldedAt(glb, [OTHER_PART], 0).length, 'the fixture: the pack part has 8 more').toBe(8);
    expect(weldedAt(glb, PARTS, 0).length, 'the fixture: the whole character has 40').toBe(40);
    const apart = Array.from({ length: FRAMES }, (_, n) => nearestApart(weldedAt(glb, PARTS, n / FPS)));
    expect(Math.min(...apart), 'the fixture: at every sampled time no pack position lies within 1 cm of a body position').toBeGreaterThan(0.01);
    none(failuresUnder(), 'vertices {of: walker#body} draws only the body part\'s welded positions');
    failsNaming(failuresUnder(PLANTED), [`vertices {of: ${OF}}`], PLANTED);
  }, TIMEOUT);
});
