import { describe, expect, it } from 'vitest';
import { bloomFailures, brightestDisk, SPOKE, told } from './disk.ts';
import { drawWithAndWithoutBloom, requireMetal, useDir, useGpu } from './helpers.ts';
import { lightOffAxis, LOOKS, STEREOGRAPHIC } from './scene.ts';

const AC3 = 'AC3 #2757.2c8609a6';
const gpu = useGpu();
const dir = useDir();
const scene = lightOffAxis('light-off-axis', STEREOGRAPHIC);

describe('the bloom of a light seen through a stereographic lens', () => {
  it(`${AC3} a point light 45° off the axis of a 96° stereographic lens blooms into a disk whose two axes agree within 2%, centred where the light draws`, () => {
    requireMetal();
    const { bloomed, unbloomed } = drawWithAndWithoutBloom(gpu(), dir(), scene, LOOKS);
    console.log(`${AC3}: ${told(brightestDisk(bloomed, SPOKE))}`);
    expect(bloomFailures(bloomed, unbloomed)).toEqual([]);
  }, 3_600_000);

  it(`${AC3} a planted pass order that blooms the flat view before the resample draws the disk 1.41 times as long across its spoke as along it and fails, naming the bloom pass`, () => {
    requireMetal();
    const { bloomed, unbloomed } = drawWithAndWithoutBloom(gpu(), dir(), scene, LOOKS, 'lens_blooms_flat_view');
    const disk = brightestDisk(bloomed, SPOKE);
    console.log(`${AC3} planted: ${told(disk)}`);
    expect(bloomFailures(bloomed, unbloomed)).toEqual([expect.stringContaining('the bloom pass doesn\'t draw a round disk on the mapped frame')]);
    expect(Math.abs(disk.across / disk.along - 1.41), `the disk is 1.41 times as long across its spoke as along it, within 0.05: ${told(disk)}`).toBeLessThanOrEqual(0.05);
  }, 3_600_000);
});
