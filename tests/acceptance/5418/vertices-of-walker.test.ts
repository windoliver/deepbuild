import { describe, expect, it } from 'vitest';
import { FPS, FRAMES, PARTS, farthestMove, nearestApart, vertexCount, walkerGlb, weldedAt } from './fixture.ts';
import { TIMEOUT, drawnPoints, failsNaming, frameAt, none, pointFailures, requireMetal, sceneDoc, useDir, useGpu, view3d, writeAsset, writeJson } from './helpers.ts';

const OF = 'walker';
const PLANTED = 'skin_pose_always_bind';

describe('#5418.944db991 mark.point vertices {of: walker}', () => {
  const gpu = useGpu();
  const dir = useDir();

  const failuresUnder = (planted?: string): string[] => {
    const glb = walkerGlb();
    const asset = writeAsset(dir(), glb);
    const doc = writeJson(dir(), `points-${planted ?? 'clean'}`, sceneDoc('walker-points-5418', asset.sha, OF));
    const values = drawnPoints(gpu(), dir(), view3d(doc, asset), planted);
    return values.flatMap((v, n) => pointFailures(v, weldedAt(glb, PARTS, n / FPS), `vertices {of: ${OF}} at ${frameAt(n)}`));
  };

  it('#5418.944db991 a mark.point with vertices {of: walker} draws one point at each welded position of the walking character, each within 1e-5 m of the CPU-skinned vertex at 20 sampled times; under the planted skin_pose_always_bind the check fails naming vertices {of: walker}', () => {
    requireMetal();
    const glb = walkerGlb();
    const welded = weldedAt(glb, PARTS, 0);
    expect(welded.length, 'the fixture: the walking character has 40 welded positions').toBe(40);
    expect(vertexCount(glb, PARTS), 'the fixture: its 120 vertices split each welded position three ways, so a point per vertex is not a point per welded position').toBe(120);
    const times = Array.from({ length: FRAMES }, (_, n) => n / FPS);
    const walked = times.map((t) => weldedAt(glb, PARTS, t));
    expect(Math.min(...walked.map(nearestApart)), 'the fixture: at every sampled time its welded positions lie more than 1 cm apart').toBeGreaterThan(0.01);
    expect(Math.min(...walked.slice(1).map((w, n) => farthestMove(w, walked[n]!))), 'the fixture: between sampled times some welded position moves more than 1 cm').toBeGreaterThan(0.01);
    const posed = times.filter((t, n) => farthestMove(walked[n]!, weldedAt(glb, PARTS, t, 'bind')) > 0.01);
    expect(posed.length, 'the fixture: at 15 or more sampled times the walk moves some welded position more than 1 cm from the bind pose carried by the item').toBeGreaterThanOrEqual(15);
    none(failuresUnder(), 'vertices {of: walker} draws the walking character\'s welded positions');
    failsNaming(failuresUnder(PLANTED), [`vertices {of: ${OF}}`], PLANTED);
  }, TIMEOUT);
});
