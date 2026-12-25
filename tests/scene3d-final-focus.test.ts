import { describe, expect, it } from 'vitest';
import { ANY_MATCH, FAR_OFF, HD, MAPPING, NEAR, drawing, finalFields, focusPair, keptItem } from './acceptance/2757/fixtures.ts';
import { arr, linearPlane, obj, requireMetal, runGpu, runWithRays, useBin, useDir, type JsonObject } from './acceptance/2757/helpers.ts';
import { blurAdded, edgeBlur, glowsIn } from './acceptance/2757/lens.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

function blurs(frame: JsonObject, run: typeof runGpu): Record<string, number> {
  const out = dir();
  const [soft, sharp] = run(gpu(), out, [true, false].map((focused) => drawing(out, focusPair({}, focused), frame))).map((reply) => {
    const plane = linearPlane(out, reply, HD, 'the pair of balls');
    const off = (g: { centre: [number, number] }): number => Math.hypot(g.centre[0] - HD[0] / 2, g.centre[1] - HD[1] / 2);
    const balls = glowsIn(plane).sort((a, b) => b.pixels - a.pixels).slice(0, 2).sort((a, b) => off(a) - off(b));
    expect(balls, 'both balls show').toHaveLength(2);
    return balls.map((ball) => edgeBlur(plane, ball));
  });
  return Object.fromEntries([NEAR, FAR_OFF].map((id, k) => [id, blurAdded(soft![k]!, sharp![k]!)]));
}

describe('#2757 a final\'s depth of field through a flat view', () => {
  it('leaves the ball in focus sharp and blurs the other as far as the real-time frame does', () => {
    requireMetal();
    const live = blurs({}, runGpu);
    const final = blurs(finalFields(256, ANY_MATCH), runWithRays);
    expect(final[NEAR], 'the ball in focus').toBeLessThan(1.5);
    expect(live[FAR_OFF], 'the real-time blur of the ball out of focus').toBeGreaterThan(5);
    expect(final[FAR_OFF]! / live[FAR_OFF]!, 'the final\'s blur over the real-time one').toBeCloseTo(1, 0.7);
  }, 900_000);
});

describe('#2757 a final through a stereographic lens', () => {
  it('shows the light its paths gather, not the real-time frame it was matched to', () => {
    requireMetal();
    const [out, size] = [dir(), [960, 540] as [number, number]];
    const [reply] = runWithRays(gpu(), out, [drawing(out, keptItem({ mapping: MAPPING }), { ...finalFields(16, ANY_MATCH), targets: ['linear', 'pre_tone'] })]);
    const traced = linearPlane(out, reply!, size, 'the traced light');
    const frame = obj(arr(reply!['frames'], 'the frames')[0], 'the final');
    const shown = linearPlane(out, { ...reply!, frames: [{ ...frame, linear: frame['pre_tone']! }] }, size, 'the picture shown');
    const furthest = shown.light.reduce((most, v, p) => Math.max(most, Math.abs(v - traced.light[p]!)), 0);
    expect(traced.light.some((v) => v > 0.5), 'the glowing ball is traced').toBe(true);
    expect(furthest, 'the picture against the traced light').toBeLessThan(1e-3);
  }, 900_000);
});
