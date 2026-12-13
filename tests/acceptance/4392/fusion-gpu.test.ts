import { describe, expect, it } from 'vitest';
import {
  AC, MODES, SCENE, chainDoc, liveCall, operatorsByPass, preTone, requireMetal, runGpu, useBuild, useDir, useGpu, view3dCall, writeJson,
  type F32Image,
} from './helpers.ts';

const build = useBuild();
const gpu = useGpu(build);
const dir = useDir();

function apart(a: F32Image, b: F32Image, by: number): { count: number; worst: number; first: string } {
  let count = 0;
  let worst = 0;
  let first = '';
  for (let y = 0; y < SCENE.size[1]; y++) {
    for (let x = 0; x < SCENE.size[0]; x++) {
      const p = a.at(x, y);
      const q = b.at(x, y);
      const d = Math.max(...p.map((v, i) => (Number.isFinite(v) && Number.isFinite(q[i]!) ? Math.abs(v - q[i]!) : Infinity)));
      worst = Math.max(worst, d);
      if (d > by) {
        count++;
        if (!first) first = `pixel (${x}, ${y}): (${p.map((v) => v.toFixed(5)).join(', ')}) vs (${q.map((v) => v.toFixed(5)).join(', ')})`;
      }
    }
  }
  return { count, worst, first };
}

describe('#4392 pass fusion over non-replace blends on the GPU renderer', () => {
  it(`${AC[2]} on the GPU renderer each of over, add, multiply and screen followed by a second pass runs as one fused pass whose pre_tone is within 1/255 of the two passes unfused, at semi-transparent alpha`, () => {
    requireMetal();
    const bin = gpu();
    const out = dir();
    const total = SCENE.size[0] * SCENE.size[1];
    const replaceDoc = writeJson(out, 'replace-unfused', chainDoc('chain-4392-replace-unfused', 'replace', 'none', false));
    const calls = [view3dCall(replaceDoc, SCENE.size)];
    for (const m of MODES) {
      calls.push(view3dCall(writeJson(out, `${m}-fused`, chainDoc(`chain-4392-${m}-fused`, m, 'pixel_wise', false)), SCENE.size));
      calls.push(view3dCall(writeJson(out, `${m}-unfused`, chainDoc(`chain-4392-${m}-unfused`, m, 'none', false)), SCENE.size));
      calls.push(liveCall(writeJson(out, `${m}-fused-live`, chainDoc(`chain-4392-${m}-fused`, m, 'pixel_wise', true)), SCENE.size, `fused-${m}`));
    }
    const replies = runGpu(bin, out, calls);
    const replaced = preTone(out, replies[0]!, SCENE.size, 'tint (replace) then grade, unfused');
    const problems: string[] = [];
    MODES.forEach((m, k) => {
      const fused = preTone(out, replies[1 + 3 * k]!, SCENE.size, `tint (${m}) then grade, fused`);
      const unfused = preTone(out, replies[2 + 3 * k]!, SCENE.size, `tint (${m}) then grade, unfused`);
      const passes = operatorsByPass(replies[3 + 3 * k]!, `fused-${m}`, `tint (${m}) then grade, live`);
      const blended = apart(unfused, replaced, 4 / 255);
      const off = apart(fused, unfused, 1 / 255);
      console.log(`${AC[2]} ${m}: passes ${JSON.stringify(passes)}; fused vs unfused worst ${(off.worst * 255).toFixed(3)}/255 on ${off.count} of ${total} px past 1/255; unfused ${m} vs unfused replace differs past 4/255 on ${blended.count} px`);
      if (JSON.stringify(passes) !== JSON.stringify([['tint', 'grade']])) problems.push(`${m}: the fused document runs ${JSON.stringify(passes)}, not one pass of tint then grade`);
      if (blended.count < total / 2) problems.push(`${m}: the unfused ${m} chain differs from the unfused replace chain past 4/255 on only ${blended.count} of ${total} px, so the renderer does not write tint with its ${m} blend`);
      if (off.count > 0) problems.push(`${m}: fused is more than 1/255 from unfused on ${off.count} of ${total} px, worst ${(off.worst * 255).toFixed(3)}/255; first ${off.first}`);
    });
    expect(problems, problems.join('\n')).toEqual([]);
  }, 3_600_000);
});
