import { describe, it } from 'vitest';
import { BONES, characterGlb, clipWorlds, mirrorBone, positionOf, reflected, type V3 } from './character.ts';
import {
  AC16, MIRRORED, TIMEOUT, WALKER, atFrame, failsNaming, gap, none, positionsRead, requireMetal, rigIn, runGpu, shownV, useBin, useDir, view3d, worldPath, writeScene,
  type JsonObject, type Rig,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 25;
const FRAMES = 50;
const TOLERANCE = 1e-5;
const ORDER = Array.from({ length: FRAMES }, (_, k) => (FRAMES - 1 + 11 * k) % FRAMES);
const SEEKS = ORDER.slice(1).map((to, k) => ({ after: ORDER[k]!, to }));
const PATHS = [WALKER, MIRRORED].flatMap((item) => BONES.map((b) => worldPath(item, b)));

function calls(out: string, rig: Rig): JsonObject[] {
  const doc = writeScene(out, 'mirrored-walk', {
    title: 'A walk played as written and mirrored', assetSha: rig.asset.sha, mapSha: rig.map.sha, fps: FPS,
    placed: [{ item: WALKER, clip: 'walk' }, { item: MIRRORED, clip: 'walk', mirror: true }],
  });
  return [
    view3d({ doc, rig, fps: FPS, frames: FRAMES, evaluate: PATHS }),
    view3d({ doc, rig, fps: FPS, frames: FRAMES, evaluate: PATHS, from: ORDER[0]!, seeks: SEEKS }),
  ];
}

function mirrorFailures(rig: Rig, replies: JsonObject[], program: string): string[] {
  return (['played', 'seeked'] as const).flatMap((how, k) => {
    const what = `${program}, ${how}`;
    const plain = positionsRead(replies[k]!, what, WALKER, FRAMES, BONES);
    const mirrored = positionsRead(replies[k]!, what, MIRRORED, FRAMES, BONES);
    return Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => {
      const want = clipWorlds(rig.glb, 'walk', n / FPS);
      return BONES.flatMap((b) => {
        const out: string[] = [];
        const p = plain.get(n)!.get(b) ?? null;
        const f64 = positionOf(want.get(b)!);
        if (!p || !(gap(p, f64) <= TOLERANCE)) out.push(`${what}: ${atFrame(n, FPS)}: ${WALKER}#${b} reads ${p ? shownV(p) : 'nothing'}, not its clip's f64 position ${shownV(f64)}`);
        const source = plain.get(n)!.get(mirrorBone(b)) ?? null;
        const m = mirrored.get(n)!.get(b) ?? null;
        if (!source) return out;
        const mirror: V3 = reflected(source);
        if (!m || !(gap(m, mirror) <= TOLERANCE)) out.push(`${what}: ${atFrame(n, FPS)}: ${MIRRORED}#${b} reads ${m ? shownV(m) : 'nothing'}, off ${shownV(mirror)}, the sagittal reflection of ${WALKER}#${mirrorBone(b)}, by ${m ? gap(m, mirror).toExponential(2) : 'all of it'}`);
        return out;
      });
    });
  });
}

describe(`${AC16} a walk placed with mirror: true is the sagittal reflection of the unmirrored play`, () => {
  it(`${AC16} every bone of the mirrored walk, at 50 sampled times played and seeked, is within 1e-5 m of the reflection across the sagittal plane of its mirror bone's world position in the unmirrored play; a planted mirror that swaps channels without reflecting rotations fails, naming the first bone and time`, async () => {
    requireMetal();
    const out = dir();
    const rig = await rigIn(out, characterGlb());
    none(mirrorFailures(rig, runGpu(gpu(), out, calls(out, rig)), 'the program'), 'the mirrored walk against the reflected unmirrored play');
    const planted = mirrorFailures(rig, runGpu(gpu(), out, calls(out, rig), 'mirror_without_reflected_rotations'), 'mirror_without_reflected_rotations');
    failsNaming(planted.slice(0, 1), [`${MIRRORED}#head`, atFrame(0, FPS)], 'mirror_without_reflected_rotations');
  }, TIMEOUT);
});
