import { describe, expect, it } from 'vitest';
import { ANY_MATCH, FAR_OFF, FOV, HD, KEPT, MAPPING, NEAR, drawing, finalFields, focusPair, keptItem } from './acceptance/2757/fixtures.ts';
import { linearPlane, obj, requireMetal, runGpu, runWithRays, useBin, useDir, type JsonObject } from './acceptance/2757/helpers.ts';
import { blurAdded, edgeBlur, glowsIn, lightAround, pixelAt, worldAt } from './acceptance/2757/lens.ts';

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

function besideTheGlowingBall(): JsonObject {
  const document = keptItem({ mapping: MAPPING });
  const items = obj(document['items'], 'items');
  const matte = { ...obj(items['glowing'], 'glowing'), id: 'matte', name: 'matte', order: 'a0008', params: { base_color: [0.8, 0.8, 0.8, 1], roughness: 1 } };
  const lit = { ...obj(items[KEPT], KEPT), id: 'lit_ball', name: 'lit_ball', order: 'a0009', at: { pos: worldAt(20, [1, 0], 3) }, material: 'matte' };
  return { ...document, items: { ...items, matte, lit_ball: lit } };
}

describe('#2757 a final through a stereographic lens', () => {
  it('shows the light its paths carry from a glowing ball to a matte one, which real time leaves dark', () => {
    requireMetal();
    const [document, size] = [besideTheGlowingBall(), [960, 540] as [number, number]];
    const light = (frame: JsonObject, run: typeof runGpu): number => {
      const out = dir();
      const plane = linearPlane(out, run(gpu(), out, [drawing(out, document, frame)])[0]!, size, 'the matte ball');
      return lightAround(plane, pixelAt(MAPPING, FOV, size, 20, [1, 0]), 40).light.reduce((sum, v) => sum + v, 0);
    };
    expect(light({}, runGpu), 'real time').toBeLessThan(1);
    expect(light(finalFields(64, ANY_MATCH), runWithRays), 'the final').toBeGreaterThan(10);
  }, 900_000);
});
