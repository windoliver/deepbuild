import { describe, expect, it } from 'vitest';
import { TIMEOUT, useBuild, useFolders } from '../../1938/helpers.ts';
import { none } from '../../423/helpers.ts';
import {
  AC, FLICKS, animationNamed, box, exportScene, exportedBytes, nodesOf, nodeNamed, plantedFailsNaming, readGlb, tracksOf, trs, worldAt, worstDifference,
  type M4, type Planted, type Scene, type V3,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const SEGMENTS = 40;
const SEGMENT_FLICKS = FLICKS / 20;
const FRAME_FLICKS = FLICKS / 30;
const FRAMES = 60;
const RADIUS = 2;
const CENTRE: V3 = [0, 1, 0];
const SWEEP_DEG = 350;

const ballAt = (k: number): V3 => {
  const th = ((SWEEP_DEG * k) / SEGMENTS) * (Math.PI / 180);
  return [CENTRE[0] + RADIUS * Math.cos(th), CENTRE[1] + RADIUS * Math.sin(th), CENTRE[2]];
};
const ballKeys = (axis: 0 | 1) => Object.fromEntries(Array.from({ length: SEGMENTS + 1 }, (_, k) => [`k${k}`, { t: `${(k * 0.05).toFixed(2)}s`, value: ballAt(k)[axis], interp: 'linear' }]));

const sweepScene: Scene = {
  name: 'look-at-sweep',
  items: { vane: box([0.6, 0.1, 0.1], CENTRE), ball: box([0.2, 0.2, 0.2], ballAt(0)) },
  channels: { bx: { target: 'items/ball/at/pos/0', type: 'f32', keys: ballKeys(0) }, by: { target: 'items/ball/at/pos/1', type: 'f32', keys: ballKeys(1) } },
  constraints: { aim: { owner: 'vane', kind: 'look_at', target: 'ball', axis: [1, 0, 0] } },
};
const CLIPS = { clips: { sweep: { span: [0, 2], sample: [30, 1], loop: false } } };

function evaluatedVane(frame: number): M4 {
  const t = frame * FRAME_FLICKS;
  const i = Math.min(Math.floor(t / SEGMENT_FLICKS), SEGMENTS - 1);
  const u = (t - i * SEGMENT_FLICKS) / SEGMENT_FLICKS;
  const a = ballAt(i), b = ballAt(i + 1);
  const yaw = Math.atan2(a[1] + (b[1] - a[1]) * u - CENTRE[1], a[0] + (b[0] - a[0]) * u - CENTRE[0]);
  return trs(CENTRE, [0, 0, Math.sin(yaw / 2), Math.cos(yaw / 2)], [1, 1, 1]);
}

const exportSweep = (planted?: Planted) => exportScene(show(), folder(), sweepScene, CLIPS, planted);

describe(`${AC[11]} a look_at sweeping 350° over 2 s exports as a continuous sampled clip`, () => {
  it(`${AC[11]} the re-imported vane matches the evaluated item within 1e-5 at each of the 61 export frames, and every consecutive quaternion pair's dot product is at least 0`, () => {
    const g = readGlb(exportedBytes(exportSweep(), 'the look_at sweep'));
    const vane = nodeNamed(g, 'vane');
    const sweep = animationNamed(g, 'sweep');
    expect(tracksOf(g, sweep, vane)['rotation'], 'the sweep clip turns vane by a rotation channel').toBeDefined();
    const failures: string[] = [];
    for (let frame = 0; frame <= FRAMES; frame++) {
      const d = worstDifference(worldAt(g, vane, sweep, frame / 30), evaluatedVane(frame));
      if (!(d <= 1e-5)) failures.push(`vane at frame ${frame} (${(frame / 30).toFixed(4)} s): its re-imported world differs from the evaluated item by ${d}`);
    }
    nodesOf(g).forEach((n, node) => {
      const q = tracksOf(g, sweep, node)['rotation']?.output ?? [];
      for (let k = 1; k < q.length; k++) {
        const dot = q[k - 1]!.reduce((sum, v, c) => sum + v * q[k]![c]!, 0);
        if (dot < 0) failures.push(`${String(n['name'])} at frame ${k}: its quaternion's dot product with frame ${k - 1}'s is ${dot}`);
      }
    });
    none(failures, 'the sampled look_at clip');
  }, TIMEOUT);

  it(`${AC[11]} a planted exporter that writes q and −q alternately fails asset.roundtrip, naming vane and the frame`, () => {
    plantedFailsNaming(exportSweep('alternates_sign'), 'the look_at sweep under alternates_sign', 'roundtrip.continuity', ['vane', /"frame":\s*\d+/]);
  }, TIMEOUT);
});
