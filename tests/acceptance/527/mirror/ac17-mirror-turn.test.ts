import { describe, it } from 'vitest';
import { TURN_END, TURN_TRAVEL, TURN_YAW_DEG, characterGlb, positionOf, rootTravel, type V3 } from './character.ts';
import {
  AC17, CURVE, MIRRORED, TIMEOUT, WALKER, atFrame, frameAt, framesOf, matricesRead, none, requireMetal, rigIn, runGpu, shownV, useBin, useDir, valueOf, view3d, worldPath, writeScene,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 20;
const FRAMES = 24;
const END = Math.round(TURN_END * FPS);
const TOLERANCE = 1e-6;
const ARC_TOLERANCE = 0.001;
const POLYLINE: V3[] = [[0, 0, 0], [1, 0, 0], [1, 0, 2]];

const yawMatrix = (deg: number): number[][] => {
  const a = (deg * Math.PI) / 180;
  return [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
};
const rotationOf = (m: readonly number[]): number[][] => [0, 1, 2].map((r) => [0, 1, 2].map((c) => m[c * 4 + r]!));
const relative = (a: number[][], b: number[][]): number[][] => [0, 1, 2].map((r) => [0, 1, 2].map((c) => [0, 1, 2].reduce((s, k) => s + b[r]![k]! * a[c]![k]!, 0)));

function turnFailures(item: string, start: number[] | null, end: number[] | null, yawDeg: number, travel: V3): string[] {
  if (!start || !end) return [`${item}#hips reads no world at ${atFrame(0, FPS)} or ${atFrame(END, FPS)}`];
  const moved = positionOf(end).map((v, k) => v - positionOf(start)[k]!) as V3;
  const turned = relative(rotationOf(start), rotationOf(end));
  const want = yawMatrix(yawDeg);
  const out: string[] = [];
  const travelGap = Math.max(...moved.map((v, k) => Math.abs(v - travel[k]!)));
  if (!(travelGap <= TOLERANCE)) out.push(`${item}#hips travels ${shownV(moved)} m from ${atFrame(0, FPS)} to ${atFrame(END, FPS)}, not ${shownV(travel)} m (off by ${travelGap.toExponential(2)})`);
  const turnGap = Math.max(...want.flatMap((row, r) => row.map((v, c) => Math.abs(turned[r]![c]! - v))));
  const yaw = (Math.atan2(turned[0]![2]!, turned[0]![0]!) * 180) / Math.PI;
  if (!(turnGap <= TOLERANCE)) out.push(`${item}#hips yaws ${yaw.toFixed(6)} degrees from ${atFrame(0, FPS)} to ${atFrame(END, FPS)}, not ${yawDeg} (its rotation is off a pure yaw by ${turnGap.toExponential(2)})`);
  return out;
}

function arcLengthOn(points: readonly V3[], p: V3): number {
  let best = { off: Infinity, s: 0 };
  let walked = 0;
  for (let k = 0; k + 1 < points.length; k++) {
    const a = points[k]!; const b = points[k + 1]!;
    const d = b.map((v, c) => v - a[c]!);
    const len = Math.hypot(...d);
    const u = Math.max(0, Math.min(1, d.reduce((s, v, c) => s + v * (p[c]! - a[c]!), 0) / (len * len)));
    const off = Math.hypot(...p.map((v, c) => v - (a[c]! + u * d[c]!)));
    if (off < best.off) best = { off, s: walked + u * len };
    walked += len;
  }
  return best.s;
}

describe(`${AC17} a turn clip mirrored, in place and along a curve`, () => {
  it(`${AC17} the turn whose root yaws -90 degrees and travels (1.2, 0, 0.4) m plays mirrored with a yaw of +90 degrees and a travel of (-1.2, 0, 0.4) m within 1e-6`, async () => {
    requireMetal();
    const out = dir();
    const rig = await rigIn(out, characterGlb());
    const doc = writeScene(out, 'mirrored-turn', {
      title: 'A turn played as written and mirrored', assetSha: rig.asset.sha, mapSha: rig.map.sha, fps: FPS,
      placed: [{ item: WALKER, clip: 'turn' }, { item: MIRRORED, clip: 'turn', mirror: true }],
    });
    const [reply] = runGpu(gpu(), out, [view3d({ doc, rig, fps: FPS, frames: FRAMES, evaluate: [worldPath(WALKER, 'hips'), worldPath(MIRRORED, 'hips')] })]);
    const plain = matricesRead(reply!, 'the turn', worldPath(WALKER, 'hips'), [0, END]);
    const mirrored = matricesRead(reply!, 'the turn', worldPath(MIRRORED, 'hips'), [0, END]);
    none([
      ...turnFailures(WALKER, plain.get(0)!, plain.get(END)!, TURN_YAW_DEG, TURN_TRAVEL),
      ...turnFailures(MIRRORED, mirrored.get(0)!, mirrored.get(END)!, -TURN_YAW_DEG, [-TURN_TRAVEL[0], TURN_TRAVEL[1], TURN_TRAVEL[2]]),
    ], 'the turn and its mirror');
  }, TIMEOUT);

  it(`${AC17} placed root: along a curve, the mirrored turn keeps the item's arc length within 1 mm of its root travel at every sampled time, as the unmirrored turn does`, async () => {
    requireMetal();
    const out = dir();
    const rig = await rigIn(out, characterGlb());
    const along = { along: { curve: CURVE } };
    const doc = writeScene(out, 'mirrored-turn-along', {
      title: 'A turn along a curve, as written and mirrored', assetSha: rig.asset.sha, mapSha: rig.map.sha, fps: FPS,
      items: { [CURVE]: { kind: 'curve@1', params: { points: POLYLINE, mode: 'linear' } } },
      placed: [{ item: WALKER, clip: 'turn', root: along }, { item: MIRRORED, clip: 'turn', mirror: true, root: along }],
    });
    const paths = [WALKER, MIRRORED].map((item) => `items/${item}/at/pos`);
    const [reply] = runGpu(gpu(), out, [view3d({ doc, rig, fps: FPS, frames: FRAMES, evaluate: paths })]);
    const rows = framesOf(reply!, 'the turn along the curve');
    const failures = Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => {
      const travel = rootTravel(rig.glb, 'turn', n / FPS);
      return [WALKER, MIRRORED].flatMap((item) => {
        const v = valueOf(frameAt(rows, n, 'the turn along the curve'), `items/${item}/at/pos`, 'the turn along the curve');
        if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => typeof x === 'number')) return [`${atFrame(n, FPS)}: ${item}'s position reads ${JSON.stringify(v)}, not [x, y, z]`];
        const s = arcLengthOn(POLYLINE, v as V3);
        return Math.abs(s - travel) <= ARC_TOLERANCE ? [] : [`${atFrame(n, FPS)}: ${item} stands ${s.toFixed(5)} m along the curve at ${shownV(v as V3)}, not its root travel ${travel.toFixed(5)} m`];
      });
    });
    none(failures, 'the arc length along the curve against the turn\'s root travel');
  }, TIMEOUT);
});
