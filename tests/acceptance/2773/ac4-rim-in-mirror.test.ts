import { describe, it } from 'vitest';
import { RIM, rimInMirror } from './fixtures.ts';
import { AC, TIMEOUT, failsNaming, finalCall, fmt, linearOf, none, realtimeCall, runTraced, useDir, useGpu, type JsonObject, type Drawn, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const PATH_LENGTH = -RIM.mirrorAt[2] + RIM.ballAt[0] - RIM.mirrorAt[0];
const MIDDLE = RIM.size[0] / 2;
const EDGE_PX = RIM.focal * Math.tan(Math.asin(RIM.radius / PATH_LENGTH));
const near = (share: number): number => Math.floor(MIDDLE + share * EDGE_PX);
const POINTS: [where: string, x: number, y: number][] = [
  ['the middle, which faces the mirror', near(0), near(0)], ['the left edge', near(-0.9), near(0)], ['the right edge', near(0.9), near(0)], ['the top edge', near(0), near(-0.9)], ['the bottom edge', near(0), near(0.9)],
];

function rimTowardThePath(x: number, y: number): number {
  const [across, up] = [(x + 0.5 - MIDDLE) / RIM.focal, (MIDDLE - y - 0.5) / RIM.focal];
  const length = Math.hypot(across, up, 1);
  const toMiddle = PATH_LENGTH / length;
  const missedBy2 = PATH_LENGTH ** 2 - toMiddle ** 2;
  return 1 - Math.sqrt(1 - missedBy2 / RIM.radius ** 2);
}
function rimsOff(calls: { how: string; call: (drawn: Drawn) => JsonObject }[], planted?: Planted): string[] {
  const out = dir(); const scene = rimInMirror(out);
  const replies = runTraced(gpu(), out, calls.map((c) => c.call(scene)), planted);
  return calls.flatMap(({ how }, k) => {
    const picture = linearOf(out, replies[k]!, scene.size, `the rim ${how}`);
    return POINTS.flatMap(([where, x, y]) => {
      const [read, asked] = [picture.at(x, y, 0), rimTowardThePath(x, y)];
      return Math.abs(read - asked) <= 0.1 ? [] : [`the rim of rim_ball in the mirror, ${how}: ${where} reads ${fmt(read)}, not ${fmt(asked)} within 0.1`];
    });
  });
}
const FINAL = { how: 'in a final', call: (scene: Drawn): JsonObject => finalCall(scene, { samples: 64 }) };
const REALTIME = { how: 'in a real-time frame\'s traced reflection', call: (scene: Drawn): JsonObject => realtimeCall(scene) };

describe(`${AC[4]} a ball whose operator brightens it toward grazing angles by a View step, seen in a mirror`, () => {
  it(`${AC[4]} the ball's side that faces the mirror's path is dark and its rim is bright all round, in a final and in a real-time reflection`, () => {
    none(rimsOff([FINAL, REALTIME]), 'the rim in the mirror');
  }, TIMEOUT);

  it(`${AC[4]} a planted final that reads the camera's direction at every hit puts the rim on the wrong side, naming the part`, () => {
    failsNaming(rimsOff([FINAL], 'final_view_from_camera'), 'rim_ball in the mirror, in a final: the middle', '--planted final_view_from_camera');
  }, TIMEOUT);
});
