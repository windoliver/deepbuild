import { describe, expect, it } from 'vitest';
import { failsNaming, none, readLinear } from '../487/helpers.ts';
import { frameOf, framesOf, plainLook, runGpu } from '../526-redraft-b/helpers.ts';
import { requireMetal, useBin, useDir, writeAsset, writeJson } from '../526/gpu/helpers.ts';
import { BENDS, DISC_CENTRE_VERTEX, armGlb, discOperator, forearmSpots, type V3 } from './fixtures.ts';
import { AC3, ARM_POSE, TIMEOUT, armDoc, discFailures, elbowPoses, forearmAt, vertexName, type JsonObject, type Paint, type Painted } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 10;
const FRAMES = BENDS.map((b) => b.t * FPS);
const SIZE: [number, number] = [1280, 960];
const VIEW = { target: [0.13, 1.1, 0] as V3, width: 0.96 };
const STAGE: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [VIEW.target[0], VIEW.target[1], 5], target: VIEW.target, view_width: VIEW.width, near: 0.1, far: 20 } },
  sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
};
const RED_DISC: Painted = { operator: discOperator([0, 1, 0], [1, 0, 0]), material: { base_color: [1, 1, 1, 1], unlit: true } };
const glb = armGlb();

function call(out: string, name: string, painted?: Painted): JsonObject {
  const asset = writeAsset(out, glb);
  const doc = writeJson(out, name, armDoc(name, asset.sha, SIZE, STAGE, painted));
  return {
    call: 'view3d', doc, look: plainLook(), size: SIZE, fps: FPS, from: 0, frames: Math.max(...FRAMES) + 1, evaluate: ARM_POSE, assets: { [asset.sha]: asset.path },
    ...(painted ? { capture: FRAMES, targets: ['linear'] } : { capture: [] }),
  };
}
function discAcrossBends(out: string, reply: JsonObject, what: string): string[] {
  const frames = framesOf(reply, what);
  const poses = elbowPoses(frames, FPS, what);
  none(poses.failures, `${what}: the elbow at the times its pixels are read`);
  const perPixel = VIEW.width / SIZE[0];
  return BENDS.flatMap(({ deg }, k) => {
    const pixels = readLinear(out, frameOf(frames, FRAMES[k]!, what), SIZE, `${what} at ${deg}°`);
    const paintAt = (p: V3): Paint => {
      const x = Math.floor(SIZE[0] / 2 + (p[0] - VIEW.target[0]) / perPixel), y = Math.floor(SIZE[1] / 2 - (p[1] - VIEW.target[1]) / perPixel);
      const [red, green] = [pixels.at(x, y, 0), pixels.at(x, y, 1)];
      return red > 0.5 && green < 0.5 ? 'disc' : green > 0.5 && red < 0.5 ? 'skin' : 'neither';
    };
    return discFailures(deg, forearmAt(frames, FRAMES[k]!, what), paintAt);
  });
}

describe(`${AC3} a disc painted by bind position stays on the forearm's vertices`, () => {
  it(`${AC3} a disc painted where bind_position lies within 2 cm of a point on the forearm shows on the same forearm vertices, and on no others, with the elbow bent 0°, 45° and 90°`, () => {
    requireMetal();
    expect(forearmSpots.filter((s) => s.inDisc).length, 'the fixture: forearm vertices the disc covers').toBeGreaterThan(20);
    const out = dir();
    const [bare, painted] = runGpu(gpu(), out, [call(out, 'bare-arm'), call(out, 'painted-arm', RED_DISC)]);
    const poses = elbowPoses(framesOf(bare!, 'the arm with no operator'), FPS, 'the arm with no operator');
    console.log(poses.said);
    none(poses.failures, 'the fixture: the elbow at the times the disc is read');
    none(discAcrossBends(out, painted!, 'the painted arm'), 'the disc on the forearm at three bends');
  }, TIMEOUT);

  it(`${AC3} the planted pixel steps that read the posed position, disc_posed_position, move the disc off those vertices, and the check fails naming the vertex at the disc's centre with the elbow at 45° and at 90°`, () => {
    requireMetal();
    const out = dir();
    const [painted] = runGpu(gpu(), out, [call(out, 'painted-arm', RED_DISC)], 'disc_posed_position');
    failsNaming(discAcrossBends(out, painted!, 'the painted arm under disc_posed_position'), [45, 90].map((deg) => `${vertexName(deg, DISC_CENTRE_VERTEX)}lies 0.0 mm`), '--planted disc_posed_position');
  }, TIMEOUT);
});
