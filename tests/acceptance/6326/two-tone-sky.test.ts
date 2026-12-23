import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, fmt, none, useDir, useGpu, type JsonObject, type Size } from '../2773/helpers.ts';
import { box, material, orthoCamera, sessionDoc } from '../428/helpers.ts';
import { AC, PUBLISHED, WHITE, drawBothWays, meanOver, pixelsInside, within, type Planted, type Scene } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const SIZE: Size = [128, 128];
const SKY: JsonObject = {
  kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [1, 1, 1], ambient_low: [0, 0, 0] },
};
const RETROREFLECTION: Record<string, number> = { retro_0: 0, retro_100: 1 };
const SCENES: Scene[] = Object.entries(RETROREFLECTION).map(([name, retroreflection]) => ({
  name, size: SIZE, samples: 1024,
  doc: sessionDoc(name, SIZE, {
    cam: orthoCamera({ target: [0, 0, 0], viewWidth: 0.6, size: SIZE }), sky: SKY,
    [name]: material({ ...WHITE, metallic: 1, roughness: 0.1, retroreflection }), panel: box([1, 1, 0.01], [0, 0, 0], name, [-45, 0, 0]),
  }),
}));

interface Reading { name: string; realtime: number; final: number }
const readings = (planted?: Planted): Reading[] => drawBothWays(bin(), dir(), SCENES, planted).map(({ realtime, final, ids }, k) => {
  const { name, size } = SCENES[k]!;
  const pixels = pixelsInside(ids, size, 'panel');
  return { name, realtime: meanOver(realtime, pixels), final: meanOver(final, pixels) };
});
const apart = (read: readonly Reading[]): string[] =>
  read.flatMap(({ name, realtime, final }) => (within(realtime, final, 0.02) ? [] : [`${name}: the panel reads ${fmt(realtime)} in real time and ${fmt(final)} in its final`]));

describe('a panel turned 45° up under a sky white at the top and black at the bottom', () => {
  it(`${AC[5]} white metal of roughness 0.1, seen level, reads in a real-time frame within 2% of its final at retroreflection 0 and at 1`, () => {
    const read = readings();
    none(apart(read), 'readings more than 2% apart');
    const [mirroring, sendingBack] = read.map(({ final }) => final);
    expect(sendingBack! / mirroring!, "retro_100's final over retro_0's, which mirrors the white top").toBeLessThan(0.9);
  }, TIMEOUT);

  it(`${AC[5]} planted ${PUBLISHED} fails at retroreflection 1, naming the material`, () => {
    failsNaming(apart(readings(PUBLISHED)), 'retro_100', `planted ${PUBLISHED}`);
  }, TIMEOUT);
});
