import { describe, it } from 'vitest';
import { BONES, LONGER_UPPER_ARM, UPPER_ARM, characterGlb, clipWorlds, positionOf } from './character.ts';
import {
  AC19, MIRRORED, TIMEOUT, WALKER, atFrame, gap, none, numbersIn, positionsRead, replyText, requireMetal, rigIn, runGpu, shownV, useBin, useDir, view3d, worldPath, writeScene,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 10;
const FRAMES = 20;
const LENGTH_TOLERANCE = 0.001;

describe(`${AC19} a rig whose sides differ is refused for mirror`, () => {
  it(`${AC19} a rig whose left upper arm is 8% longer than its right is refused for mirror, naming upper_arm_l, upper_arm_r and both lengths, while its unmirrored placement still plays every bone at its clip's pose`, async () => {
    requireMetal();
    const out = dir();
    const rig = await rigIn(out, characterGlb(LONGER_UPPER_ARM));
    const scene = (mirror: boolean) => writeScene(out, mirror ? 'uneven-mirrored' : 'uneven-plain', {
      title: `A rig with a longer left upper arm, ${mirror ? 'mirrored' : 'as written'}`, assetSha: rig.asset.sha, mapSha: rig.map.sha, fps: FPS,
      placed: [mirror ? { item: MIRRORED, clip: 'walk', mirror: true } : { item: WALKER, clip: 'walk' }],
    });
    const [refused, played] = runGpu(gpu(), out, [
      view3d({ doc: scene(true), rig, fps: FPS, frames: FRAMES, evaluate: BONES.map((b) => worldPath(MIRRORED, b)) }),
      view3d({ doc: scene(false), rig, fps: FPS, frames: FRAMES, evaluate: BONES.map((b) => worldPath(WALKER, b)) }),
    ]);
    const text = replyText(refused!);
    const numbers = numbersIn(text);
    const lengthNamed = (m: number): boolean => numbers.some((x) => Math.abs(x - m) <= LENGTH_TOLERANCE);
    const failures: string[] = [];
    if (refused!['code'] === undefined) failures.push(`the mirrored placement on the uneven rig was drawn, not refused: ${text.slice(0, 600)}`);
    for (const bone of ['upper_arm_l', 'upper_arm_r']) if (!text.includes(bone)) failures.push(`the refusal does not name ${bone}: ${text.slice(0, 1200)}`);
    for (const [side, m] of [['left', LONGER_UPPER_ARM], ['right', UPPER_ARM]] as const) if (!lengthNamed(m)) failures.push(`the refusal does not give the ${side} upper arm's length ${m.toFixed(4)} m: ${text.slice(0, 1200)}`);
    const read = positionsRead(played!, 'the unmirrored placement on the uneven rig', WALKER, FRAMES, BONES);
    for (let n = 0; n < FRAMES; n++) {
      const want = clipWorlds(rig.glb, 'walk', n / FPS);
      for (const b of BONES) {
        const p = read.get(n)!.get(b) ?? null;
        const f64 = positionOf(want.get(b)!);
        if (!p || !(gap(p, f64) <= 1e-5)) failures.push(`${atFrame(n, FPS)}: ${WALKER}#${b} reads ${p ? shownV(p) : 'nothing'}, not its clip's f64 position ${shownV(f64)}`);
      }
    }
    none(failures, 'mirror refused on the uneven rig, its unmirrored placement playing');
  }, TIMEOUT);
});
