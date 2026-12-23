import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, fmt, none, useDir, useGpu, type JsonObject } from '../2773/helpers.ts';
import { DARK_SKY, FURNACE_SKY, pointLight } from '../428/helpers.ts';
import { AC, EYE, WHITE, WITHOUT_BOTH, ballScene, drawBothWays, meanOver, pixelsInside, whiteFlakes, within, type Planted } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const BALLS: Record<string, JsonObject> = {
  'the flaked plastic ball': { base_color: [0.5, 0.5, 0.5, 1], ...whiteFlakes(0.5) },
  'the retroreflective metal ball': { ...WHITE, metallic: 1, roughness: 0.3, retroreflection: 1 },
};
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], angle: 0, shadow: false }, at: { rot: [-45, 0, 0] } };
interface Light { name: string; items: Record<string, JsonObject>; across: number; samples: number }
const LIGHTS: Light[] = [
  { name: 'a sun', items: { sky: DARK_SKY, sun: SUN }, across: 1024, samples: 16 },
  { name: 'a point light at the camera', items: { sky: DARK_SKY, lamp: pointLight(36 * Math.PI, EYE) }, across: 1024, samples: 16 },
  { name: 'an even sky', items: { sky: FURNACE_SKY }, across: 256, samples: 256 },
];
const SCENES = Object.entries(BALLS).flatMap(([ball, params]) => LIGHTS.map(({ name, items, across, samples }) => ballScene(`${ball} under ${name}`, params, items, across, samples)));

function meansApart(planted?: Planted): string[] {
  return drawBothWays(bin(), dir(), SCENES, planted).flatMap(({ realtime, final, ids }, k) => {
    const { name, size } = SCENES[k]!;
    const pixels = pixelsInside(ids, size, 'ball');
    const [read, traced] = [meanOver(realtime, pixels), meanOver(final, pixels)];
    return within(read, traced, 0.01) ? [] : [`${name}: its linear mean is ${fmt(read)} in real time and ${fmt(traced)} in its final`];
  });
}

describe('two balls in a real-time frame and in a final', () => {
  it(`${AC[3]} under a sun, a point light at the camera and an even sky, the linear means of a flaked plastic ball and of a retroreflective metal ball are within 1% of their finals'`, () => {
    none(meansApart(), 'linear means more than 1% apart');
  }, TIMEOUT);

  it(`${AC[3]} planted ${WITHOUT_BOTH} fails, naming each ball`, () => {
    const apart = meansApart(WITHOUT_BOTH);
    for (const ball of Object.keys(BALLS)) failsNaming(apart, ball, `planted ${WITHOUT_BOTH}`);
  }, TIMEOUT);
});
