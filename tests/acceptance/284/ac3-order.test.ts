import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, TIMEOUT, asFile, firstFailureNames, frameOf, logicItem, none, poseWrite, posed, readAll, refusal, requireMetal, sceneDoc, tableProgram,
  useBin, useDir, view3d, worldOf, worldPaths, writeDoc, type JsonObject, type Planted, type Reading, type Table,
} from './helpers.ts';
import { AXIS, BONES, characterGlb, fk, matrixGap, quat } from './rig.ts';

const FPS = 60;
const SAMPLED = [0, 30, 60, 90];
const ADDED_DEG = 15;
const CHANNELLED = ['spine', 'upper_arm_r', 'lower_leg_l', 'head'];
const poseDeg = (i: number): number => 10 + 5 * (i % 7);
const orderTable = (): Table => ({ name: 'order', slices: 1, rows: [BONES.map((_, i) => quat(AXIS.X, poseDeg(i)))], schedule: [[0]] });
const wanted = fk(BONES.map((b, i) => quat(AXIS.X, poseDeg(i) + (CHANNELLED.includes(b) ? ADDED_DEG : 0))));

const addOn = (bone: string): JsonObject => ({
  target: `items/${ITEM}#${bone}/at/rot`, type: 'vec3', blend: 'add',
  keys: { k0: { t: '0s', value: [ADDED_DEG, 0, 0], interp: 'linear' }, k1: { t: '2s', value: [ADDED_DEG, 0, 0], interp: 'linear' } },
});

function orderFailures(r: Reading, what: string): string[] {
  const out = refusal(r, what);
  for (const n of SAMPLED) {
    const f = frameOf(r, n, what);
    if (typeof f === 'string') { out.push(f); continue; }
    for (const b of BONES) {
      const gap = matrixGap(worldOf(f, ITEM, b), wanted.get(b)!);
      const due = CHANNELLED.includes(b) ? `the channel's ${ADDED_DEG}° about x added onto the pose's rotation` : "the pose's rotation";
      if (!(gap <= 1e-5)) out.push(`${what}: ${ITEM}#${b} at t = ${(n / FPS).toFixed(3)} s is ${gap === Infinity ? 'not 16 numbers' : `${gap.toExponential(2)} off`} ${due}`);
    }
  }
  return out;
}

describe(`${AC[3]} a pose over a clip placement and under a bone channel with blend: add`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const run = (planted?: Planted): Reading => {
    const out = dir();
    const program = tableProgram(orderTable());
    const rig = asFile(out, characterGlb());
    const prog = asFile(out, program.bytes);
    const doc = writeDoc(out, sceneDoc({
      id: 'order-284', title: 'A pose between a clip and an added bone channel', fps: FPS, span: '2s', rig: rig.sha,
      items: { order: logicItem(program, FPS, poseWrite(BONES.length)), [ITEM]: posed(rig.sha, 'order.pose', 0) },
      clips: { sway: { from_asset: { asset: 'rig', animation: 'sway' } } },
      placements: { swaying: { clip: 'sway', slots: { item: ITEM }, start: '0s', rate: 1, influence: 1, blend: 'replace' } },
      channels: Object.fromEntries(CHANNELLED.map((b) => [`add_${b}`, addOn(b)])),
    }));
    const [reading] = readAll(gpu(), out, [view3d({ doc, files: [rig, prog], fps: FPS, frames: SAMPLED.at(-1)! + 1, evaluate: worldPaths([ITEM]) })], planted);
    return reading!;
  };

  it(`${AC[3]} each bone shows the pose's rotation with the channel added onto it, never the clip's`, () => {
    requireMetal();
    expect(CHANNELLED.every((b) => BONES.includes(b)), 'the fixture: the channelled bones are the character\'s').toBe(true);
    none(orderFailures(run(), 'the pose between the clip and the channel'), 'the order clip, pose, channel');
  }, TIMEOUT);

  it(`${AC[3]} a planted order that applies the clip after the pose shows the clip's rotation and fails, naming the bone`, () => {
    requireMetal();
    firstFailureNames(orderFailures(run('clip_after_pose'), 'clip_after_pose'), `${ITEM}#hips `, 'clip_after_pose');
  }, TIMEOUT);
});
