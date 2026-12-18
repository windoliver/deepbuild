import { describe, expect, it } from 'vitest';
import { asset as putWav, mediaMixCall, mixOf, pcmOf } from '../../293/helpers.ts';
import { putEvidence } from '../../1938/helpers.ts';
import { SPAN_S, TRAVEL, walkerGlb } from './fixtures.ts';
import {
  AC, FLICKS, SESSION_LAYER, STORED_LAYER, TIMEOUT, arr, footPath, frameFlicks, none, obj, plantsOf, requireMetal, runGpu, runShow, sceneOf, useBins, useDir,
  view3dCall, writeAsset, writeDoc, type Plant,
} from './helpers.ts';

const bins = useBins();
const dir = useDir();

const FRAMES = Math.round(SPAN_S * 30);
const RATE = 48_000;
const SAMPLE = FLICKS / RATE;

function expectedPlants(glb: Buffer): Plant[] {
  const path = footPath(glb, 'walk', TRAVEL, FRAMES);
  const back = plantsOf(path, 'back');
  const forward = plantsOf(path, 'forward');
  expect(forward.map((p) => `${p.bone}@${p.frame}`), 'the fixture: each plant is the same frame whether speed is read backward or forward between frames').toEqual(back.map((p) => `${p.bone}@${p.frame}`));
  expect(back.map((p) => `${p.bone}@${p.frame}`), 'the fixture: each foot plants twice in the walk, on frames 2, 20, 38 and 56').toEqual(['foot_r@2', 'foot_l@20', 'foot_r@38', 'foot_l@56']);
  for (const p of back) {
    const pos = path.positions[p.bone];
    expect(pos[p.frame - 1]![1], `the fixture: ${p.bone} is still above 3 cm the frame before its plant on frame ${p.frame}`).toBeGreaterThan(0.03 + 5e-4);
    expect(pos[p.frame]![1], `the fixture: ${p.bone} is below 3 cm on its plant's frame ${p.frame}`).toBeLessThan(0.03 - 5e-4);
  }
  return back;
}

describe(`${AC[7]} plants from evaluated bones, and footsteps on them`, () => {
  it(`${AC[7]} a walk's plants list is each foot's first frame under 3 cm and 5 cm/s, at least 0.1 s after its last plant, with the foot's point there`, () => {
    requireMetal();
    const glb = walkerGlb();
    const want = expectedPlants(glb);
    const out = dir();
    const asset = writeAsset(out, glb);
    const doc = writeDoc(out, 'walk', sceneOf('A walking character with plants', asset.sha, [{ item: 'walker', clip: 'walk', animation: 'walk', travel: TRAVEL, plants: true }], SESSION_LAYER));
    const [reply] = runGpu(bins.gpu(), out, [view3dCall(doc, asset, { size: [320, 240], frames: 1, fps: 30, evaluate: [] })]);
    const lists = obj(reply!['lists'], 'the reply\'s lists');
    const rows = arr(lists['walker.plants'], 'lists["walker.plants"]').map((r, i) => obj(r, `walker.plants[${i}]`));
    const failures: string[] = [];
    const got = rows.map((r) => `${String(r['bone'])} at t ${String(r['t'])}`);
    const expected = want.map((p) => `${p.bone} at t ${frameFlicks(p.frame)}`);
    if (JSON.stringify(got) !== JSON.stringify(expected)) failures.push(`the plants are [${got.join('; ')}], not [${expected.join('; ')}] (frames ${want.map((p) => `${p.bone} ${p.frame}`).join(', ')} at 30 fps)`);
    rows.forEach((r, i) => {
      const p = want[i];
      const point = r['point'];
      if (!p || !Array.isArray(point) || point.length !== 3) { failures.push(`walker.plants[${i}] has no point [x, y, z]: ${JSON.stringify(r)}`); return; }
      const d = Math.hypot(...p.point.map((x, k) => x - Number(point[k])));
      if (!(d <= 1e-5)) failures.push(`${p.bone}'s plant on frame ${p.frame}: its point ${JSON.stringify(point)} is ${d.toExponential(2)} m from the foot's evaluated position ${JSON.stringify(p.point)}`);
    });
    none(failures, 'the walk\'s plants against the frames where each foot falls under the thresholds');
  }, TIMEOUT);

  it(`${AC[7]} a footstep spawned on the walk's plants starts within one sample of each plant`, () => {
    const glb = walkerGlb();
    const want = expectedPlants(glb);
    const evidence = dir();
    const sha = putEvidence(evidence, glb);
    const click = Float32Array.from({ length: 2400 }, (_, i) => 0.5 * Math.cos((2 * Math.PI * 1000 * i) / RATE) * Math.exp(-i / 240));
    const wav = putWav(evidence, click);
    const spawns = { steps: { on: { list: 'walker.plants' }, play: { src: { asset: wav.sha }, in: 0, out: click.length * SAMPLE }, seed: 526 } };
    const doc = sceneOf('A walking character whose plants play footsteps', sha, [{ item: 'walker', clip: 'walk', animation: 'walk', travel: TRAVEL, plants: true }], STORED_LAYER, {
      transport: { span: '2.4s', frame_rate: [30, 1], sample_rate: RATE }, spawns,
    });
    const segments = [{ from: 0, to: Math.round(SPAN_S * FLICKS), write: true }];
    const [reply] = runShow(bins.show(), { evidence, calls: [mediaMixCall(doc, segments)] });
    const mix = mixOf(reply!, segments, 'media_mix of the walk with footsteps on its plants');
    const pcm = pcmOf(evidence, mix.segments[0]!, 'the walk\'s mix');
    const loud = (n: number): boolean => pcm.channels.some((c) => Math.abs(c[n - pcm.first] ?? 0) > 1e-3);
    const failures: string[] = [];
    for (const p of want) {
      const s = p.frame * (RATE / 30);
      let onset: number | null = null;
      for (let n = s - 800; n < s + 800 && onset === null; n++) if (loud(n)) onset = n;
      if (onset === null || Math.abs(onset - s) > 1) failures.push(`${p.bone}'s plant on frame ${p.frame} (sample ${s}): its footstep starts ${onset === null ? 'nowhere within 800 samples' : `at sample ${onset}, ${onset - s} samples off`}`);
    }
    none(failures, 'footstep onsets on the plants');
  }, TIMEOUT);
});
