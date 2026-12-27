import { describe, expect, it } from 'vitest';
import { px, type Rgb } from '../../419/helpers.ts';
import {
  AC3, ARM_VIEW, GREY_SKY, PLAIN_LOOK, TIMEOUT, failsNaming, finalOf, forearmItems, frameOf, framesOf, none, orthoPixel, requireMetal, runGpu, sceneDoc, useBin, useDir, view3d, writeAsset, writeJson,
  type Planted,
} from './helpers.ts';
import { ARM, BENDS, discDistance, forearm, forearmAt } from './rigs.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 2;
const arm = forearm();
const BEND_FRAMES = BENDS.map((bend, k) => ({ bend, frame: 2 * k }));
const judged = arm.front.filter((v) => {
  const [x, y] = arm.skin.positions[v]!;
  const d = discDistance(arm, v);
  return x! >= 0.35 && x! <= 0.55 && Math.abs(y!) <= 0.025 && (d < 0.016 || d > 0.024);
});
type Paint = 'disc' | 'arm' | 'neither';
const paintOf = ([r, g, b]: Rgb): Paint => (g >= b + 48 && r >= b + 48 ? 'disc' : b >= g + 24 ? 'arm' : 'neither');

function discFailures(planted?: Planted): string[] {
  const out = dir();
  const asset = writeAsset(out, arm.glb);
  const doc = writeJson(out, 'forearm', sceneDoc({
    id: 'forearm-286', title: 'A disc painted in a forearm\'s bind space as the elbow bends 0°, 45° and 90°', size: ARM_VIEW.size, span: '4s', fps: FPS,
    item: ARM, sha: asset.sha, clip: 'bend', items: forearmItems(asset.sha, GREY_SKY),
  }));
  const what = `the forearm disc${planted ? ` under ${planted}` : ''}`;
  const call = view3d({ doc, asset, look: PLAIN_LOOK, size: ARM_VIEW.size, fps: FPS, frames: 5, extra: { capture: BEND_FRAMES.map((b) => b.frame), targets: ['final'] } });
  const frames = framesOf(runGpu(gpu(), out, [call], planted)[0]!, what);
  const failures: string[] = [];
  for (const { bend, frame } of BEND_FRAMES) {
    const { image } = finalOf(out, frameOf(frames, frame, what), `${what} at elbow ${bend}°`);
    const posed = forearmAt(arm, frame / FPS);
    for (const v of judged) {
      const d = discDistance(arm, v);
      const wanted: Paint = d < 0.016 ? 'disc' : 'arm';
      const [x, y] = orthoPixel(ARM_VIEW.target, ARM_VIEW.width, ARM_VIEW.size, [posed[v]![0], posed[v]![1]]);
      const rgb = px(image, Math.floor(x), Math.floor(y));
      const got = paintOf(rgb);
      if (got !== wanted) failures.push(`elbow ${bend}°: forearm vertex ${v}, ${(d * 100).toFixed(2)} cm from the disc's centre in bind space, shows ${got} (rgb ${rgb.join(', ')}), ${wanted} wanted`);
    }
  }
  return failures;
}

describe(`${AC3} a disc painted where the bind position lies within 2 cm of a point stays on the same forearm vertices as the elbow bends`, () => {
  it(`${AC3} the pixel graph's disc covers the forearm vertices within 2 cm of its centre in bind space, and none beyond, with the elbow bent 0°, 45° and 90°`, () => {
    requireMetal();
    expect(judged.filter((v) => discDistance(arm, v) < 0.016).length, 'the forearm has vertices well inside the disc to judge').toBeGreaterThan(30);
    none(discFailures(), 'the forearm disc');
  }, TIMEOUT);

  it(`${AC3} the planted twin that reads the posed position, disc_posed_position, moves the disc off those vertices and fails, naming the vertex`, () => {
    requireMetal();
    const failures = discFailures('disc_posed_position');
    failsNaming(failures, ['disc wanted'], 'disc_posed_position');
    expect(failures.some((f) => /^elbow (45|90)°: forearm vertex \d+, \d\.\d\d cm from the disc's centre in bind space, shows (arm|neither) .*, disc wanted$/.test(f)), `disc_posed_position: a vertex inside the disc lost it as the elbow bent; the failures were:\n  ${failures.slice(0, 20).join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
