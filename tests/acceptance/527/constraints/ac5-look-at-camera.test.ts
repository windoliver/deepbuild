import { describe, it } from 'vitest';
import { AC, TIMEOUT, camera, failsNaming, framesOf, matrixOf, none, replies, requireMetal, rigged, sceneDoc, sidesOf, timeOf, useBin, useDir, valuesOf, view3d, writeJson, type JsonObject, type JsonValue, type Rigged } from './helpers.ts';
import { AIM_DEG, CAM_A, CAM_B, FIGURE, HEAD, SPAN_S, angle, axisOf, degrees, placeOf, sub, type V3 } from './reference.ts';

const FPS = 10;
const FRAMES = SPAN_S * FPS;
const CUT_FRAME = FPS;
const PATH = 'items/figure#head/world';
const CAMERAS: Record<string, { item: string; at: V3 }> = { a: { item: 'cam_a', at: CAM_A }, b: { item: 'cam_b', at: CAM_B } };

const docOf = (rig: Rigged, name: string, transition: JsonObject): JsonObject => sceneDoc({
  id: `look-at-camera-527-${name}`, title: `A presenter's glance at the lens across a ${name}`, rig, fps: FPS, camera: 'cam_a',
  items: { cam_a: camera(CAM_A, HEAD), cam_b: camera(CAM_B, HEAD) },
  constraints: { glance: { owner: 'figure#head', kind: 'look_at', target: 'camera', axis: [0, 0, 1], up: [0, 1, 0], limits: { yaw: [-45, 45], pitch: [-30, 30] } } },
  shots: { a: { camera: 'cam_a', start: '0s', end: '1s' }, b: { camera: 'cam_b', start: '1s', end: `${SPAN_S}s` } },
  transitions: { ab: { from: 'a', to: 'b', ...transition } },
});

function aimFailures(v: JsonValue | undefined, shot: string, at: string, what: string): string[] {
  const m = matrixOf(v);
  if (!m) return [`${what}: figure#head at ${at} on shot ${shot}'s side reads ${JSON.stringify(v)}, not a world matrix`];
  const cam = CAMERAS[shot]!;
  const off = degrees(angle(axisOf(m, 2), sub(cam.at, placeOf(m))));
  return off <= AIM_DEG ? [] : [`${what}: figure#head at ${at} on shot ${shot}'s side aims ${off.toFixed(3)}° off ${cam.item}, not within ${AIM_DEG}°`];
}
const activeShot = (n: number): string => (n < CUT_FRAME ? 'a' : 'b');

describe(AC[5], () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const framesFor = (name: string, transition: JsonObject, planted: string | undefined) => {
    const rig = rigged(dir(), 'figure', FIGURE, 'a presenter');
    const [r] = replies(gpu(), dir(), [view3d({ doc: writeJson(dir(), name, docOf(rig, name, transition)), rig, fps: FPS, from: 0, frames: FRAMES, evaluate: [PATH] })], planted);
    return framesOf(r!, `${planted ?? 'the program'}, the ${name}`);
  };

  const cutFailures = (planted?: string): string[] => {
    const what = `${planted ?? 'the program'}, the cut`;
    const frames = framesFor('cut', { kind: 'cut' }, planted);
    if (typeof frames === 'string') return [`figure#head went unread at every time: ${frames}`];
    return Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => aimFailures(valuesOf(frames.get(n))[PATH], activeShot(n), timeOf(n, FPS), what));
  };

  const fadeFailures = (planted?: string): string[] => {
    const what = `${planted ?? 'the program'}, the cross-fade`;
    const frames = framesFor('cross-fade', { kind: 'cross_fade', span: '0.4s' }, planted);
    if (typeof frames === 'string') return [`figure#head went unread at every time: ${frames}`];
    return Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => {
      const f = frames.get(n);
      const at = timeOf(n, FPS);
      const sides = sidesOf(f);
      const window = n === CUT_FRAME - 1 || n === CUT_FRAME;
      if (!sides) return window ? [`${what}: the frame at ${at}, inside the cross-fade, draws no sides`] : aimFailures(valuesOf(f)[PATH], activeShot(n), at, what);
      const shots = sides.map((s) => s.shot).sort().join(', ');
      if (shots !== 'a, b') return [`${what}: the frame at ${at} draws the sides of shots ${shots}, not a and b`];
      return sides.flatMap((s) => aimFailures(s.values[PATH], s.shot, at, what));
    });
  };

  it(`${AC[5]} a head look_at with target camera, camera B inside its limits, aims within 0.5° of camera A before a cut and of camera B from the first frame after it, at each of 20 sampled times; the twin that aims at the document's camera fails naming the time`, () => {
    requireMetal();
    none(cutFailures(), 'the glance follows the cut');
    failsNaming(cutFailures('look_at_camera_reads_document_camera'), [timeOf(CUT_FRAME, FPS)], 'look_at_camera_reads_document_camera');
  }, TIMEOUT);

  it(`${AC[5]} in a 0.4 s cross-fade from camera A's shot to camera B's, each side's head aims within 0.5° of that side's camera, and outside the window the head aims at the active shot's; the twin that aims at the document's camera fails naming shot b's side`, () => {
    requireMetal();
    none(fadeFailures(), 'each side of the cross-fade glances at its own camera');
    failsNaming(fadeFailures('look_at_camera_reads_document_camera'), ['shot b\'s side'], 'look_at_camera_reads_document_camera');
  }, TIMEOUT);
});
