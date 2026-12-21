import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bipedDoc, drawAll, frameAt, none, offBy, requireMetal, useBin, useDir, view3d, worldOf, writeAsset, writeJson } from './helpers.ts';
import { pacerProgram } from './programs.ts';
import { BONES, FPS, bipedGlb, boneWorld, byPhase, drawnPhaseAt, rigOf } from './rig.ts';

const SECONDS = 3;
const FRAMES = SECONDS * FPS;
const AROUND_THE_WRAP = [59, 60, 61, 62];

function sampledFrames(): number[] {
  let s = 926;
  const next = (): number => { s = (Math.imul(s, 1_103_515_245) + 12_345) >>> 0; return s / 2 ** 32; };
  const picked = new Set(AROUND_THE_WRAP);
  while (picked.size < 50) picked.add(Math.floor(next() * FRAMES));
  const order = [...picked];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  return order;
}

describe(`${AC[2]} seeking the walk and run blend to sampled times`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[2]} seeking to 50 sampled times, the step before 1 s, the boundary and the step after among them, draws the same bone matrices as playing within 1e-6, each the half and half blend at the phase read one step late`, () => {
    requireMetal();
    const sampled = sampledFrames();
    expect(new Set(sampled).size, 'the fixture: 50 distinct sampled frames').toBe(50);
    const glb = bipedGlb();
    const rig = rigOf(glb);
    const files = [writeAsset(dir(), glb), writeAsset(dir(), pacerProgram(false))];
    const doc = writeJson(dir(), 'blend', bipedDoc({ title: 'A walk and run blended by a logic phase', glb: files[0]!.sha, program: files[1]!.sha, seconds: SECONDS, travels: true }, true));
    const [played, seeked] = drawAll(gpu(), dir(), [
      view3d({ doc, files, frames: FRAMES }),
      view3d({ doc, files, from: sampled[0]!, frames: sampled.length, seeks: sampled.slice(0, -1).map((n, i) => [n, sampled[i + 1]!]) }),
    ]);
    expect(seeked!.map((f) => f.frame), 'the seeking session draws the sampled frames in their order').toEqual(sampled);
    const failures: string[] = [];
    for (const n of sampled) {
      const p = frameAt(played!, n, 'played');
      const s = frameAt(seeked!, n, 'seeked');
      for (const bone of BONES) {
        const [a, b] = [worldOf(p, bone), worldOf(s, bone)];
        if (!a || !b) { failures.push(`frame ${n}, walker#${bone}: played ${JSON.stringify(p.values[`items/walker#${bone}/world`])}, seeked ${JSON.stringify(s.values[`items/walker#${bone}/world`])}, not 16 numbers each`); continue; }
        const gap = Math.max(...a.map((x, k) => Math.abs(x - b[k]!)));
        if (!(gap <= 1e-6)) failures.push(`frame ${n}, walker#${bone}: seeked differs from played by ${gap.toExponential(3)}`);
        const off = offBy(a, boneWorld(rig, byPhase(drawnPhaseAt), true, bone, n));
        if (!(off <= 1e-5)) failures.push(`frame ${n}, walker#${bone}: played ${off.toExponential(3)} m from the half and half blend at phase ${drawnPhaseAt(n)}`);
      }
    }
    none(failures, 'bone matrices seeked against played at the 50 sampled frames');
  }, TIMEOUT);
});
