import { describe, expect, it } from 'vitest';
import { look as plainLook } from '../../419/helpers.ts';
import {
  AC, ITEM, TIMEOUT, frameAt, framesOf, matrixGap, none, requireMetal, runGpu, skinnedOf, str, useBin, useDir, valueOf, vertexGaps, walkDoc, writeAsset, writeJson,
  type JsonObject,
} from './helpers.ts';
import { bonesAt, skinnedAt, walker } from './walker.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 20;
const FRAMES = 30;
const SIZE: [number, number] = [320, 240];
const ORDER = Array.from({ length: FRAMES }, (_, k) => (FRAMES - 1 + 11 * k) % FRAMES);
const character = walker({ vertices: 2000 });
const bonePaths = character.bones.map((b) => `items/${ITEM}#${b}/world`);

function walkCall(out: string, extra: JsonObject): JsonObject {
  const asset = writeAsset(out, character.glb);
  const doc = writeJson(out, 'walk', walkDoc({ sha: asset.sha, size: SIZE, animation: 'walk' }));
  return { call: 'view3d', doc, look: plainLook(), size: SIZE, fps: FPS, assets: { [asset.sha]: asset.path }, ...extra };
}
const seeks = ORDER.slice(1).map((to, k) => ({ after: ORDER[k]!, to }));

describe(`${AC[1]} the generated character's walk, played and sought`, () => {
  it(`${AC[1]} the generated character plays its own walk: each bone at 30 played times is its clip's f64 pose within 1e-5, and its vertices are the linear blend of those bones within 1e-5`, () => {
    requireMetal();
    const out = dir();
    const [reply] = runGpu(gpu(), out, [walkCall(out, { frames: FRAMES, capture: [], evaluate: [...bonePaths, `items/${ITEM}/skinned`] })]);
    const frames = framesOf(reply!, 'the walk played');
    const failures: string[] = [];
    for (let n = 0; n < FRAMES; n++) {
      const f = frameAt(frames, n, 'the walk played'); const t = n / FPS;
      const want = bonesAt(character, 'walk', t);
      for (const [bone, m] of want) {
        const gap = matrixGap(valueOf(f, `items/${ITEM}#${bone}/world`, 'the walk played'), m);
        if (!(gap <= 1e-5)) failures.push(`frame ${n} (t = ${t} s): ${bone}'s world is off its clip's f64 pose by ${gap}`);
      }
      const skinned = skinnedOf(valueOf(f, `items/${ITEM}/skinned`, 'the walk played'), `frame ${n}: skinned`);
      expect(skinned.map((s) => s.node), `frame ${n}: the skinned mesh is the body node's one primitive`).toEqual(['body']);
      const lbs = skinnedAt(character, 'walk', t);
      failures.push(...vertexGaps(skinned[0]!.positions, lbs.positions, 1e-5, `frame ${n} (t = ${t} s): positions against the linear blend`));
      failures.push(...vertexGaps(skinned[0]!.normals, lbs.normals, 1e-5, `frame ${n} (t = ${t} s): normals against the linear blend`));
    }
    none(failures, 'the walk against its f64 reference');
  }, TIMEOUT);

  it(`${AC[1]} seeking to each of 30 times of the walk, in a scrambled order, reads every bone byte for byte as playing to it does, and draws the same pixel hash`, () => {
    requireMetal();
    const out = dir();
    const [played, sought] = runGpu(gpu(), out, [
      walkCall(out, { frames: FRAMES, capture: 'every', targets: ['final'], evaluate: bonePaths }),
      walkCall(out, { from: ORDER[0]!, frames: FRAMES, seeks, capture: 'every', targets: ['final'], evaluate: bonePaths }),
    ]);
    const play = framesOf(played!, 'the walk played'); const seek = framesOf(sought!, 'the walk sought');
    const failures: string[] = [];
    for (let n = 0; n < FRAMES; n++) {
      const p = frameAt(play, n, 'the walk played'); const s = frameAt(seek, n, 'the walk sought');
      for (const path of bonePaths) {
        const a = JSON.stringify(valueOf(p, path, 'the walk played')); const b = JSON.stringify(valueOf(s, path, 'the walk sought'));
        if (a !== b) failures.push(`frame ${n}: ${path} played reads ${a}, sought ${b}`);
      }
      const hp = str(p['pixel_hash'], `frame ${n} played: pixel_hash`); const hs = str(s['pixel_hash'], `frame ${n} sought: pixel_hash`);
      if (hp === '' || hp !== hs) failures.push(`frame ${n}: the pixel hash played is ${hp}, sought ${hs}`);
    }
    none(failures, 'the walk sought against the walk played');
  }, TIMEOUT);
});
