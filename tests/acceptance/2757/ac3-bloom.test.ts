import { describe, it } from 'vitest';
import { BLOOM, FOV, HD, LAMP, MAPPING, drawing, lampOffAxis, look } from './fixtures.ts';
import { AC, failsNaming, linearPlane, none, requireMetal, runGpu, useBin, useDir } from './helpers.ts';
import { axesOf, brightest, lightAround, minus, pixelAt, type Axes } from './lens.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const DISK_PIXELS = 5000;
function bloomDisk(planted?: 'lens_blooms_flat_view'): Axes {
  requireMetal();
  const out = dir(); const document = lampOffAxis({ mapping: MAPPING });
  const [bloomed, bare] = runGpu(gpu(), out, [drawing(out, document, { look: look(BLOOM) }), drawing(out, document)], planted).map((reply, k) => linearPlane(out, reply, HD, ['the bloomed lamp', 'the bare lamp'][k]!));
  const disk = brightest(lightAround(minus(bloomed!, bare!), pixelAt(MAPPING, FOV, HD, LAMP.off, LAMP.spoke), 120), DISK_PIXELS);
  if (disk.length < DISK_PIXELS) throw Error(`the bloom lights ${disk.length} pixels around ${LAMP.id}, not ${DISK_PIXELS}`);
  return axesOf(disk, LAMP.spoke);
}
const stretched = (disk: Axes): string[] =>
  (disk.ratio <= 1.02 ? [] : [`the bloom pass draws ${LAMP.id} as a disk ${disk.acrossOverAlong.toFixed(2)} times as long across its spoke as along it`]);

describe(`${AC[3]} the bloom of a point light 45° off the axis`, () => {
  it(`${AC[3]} the light blooms into a disk whose two axes agree within 2%`, () => {
    none(stretched(bloomDisk()), 'the bloom through the stereographic lens');
  });

  it(`${AC[3]} a planted pass order that blooms the flat view before the resample draws the disk 1.41 times as long across its spoke as along it and fails, naming the bloom pass`, () => {
    const disk = bloomDisk('lens_blooms_flat_view');
    failsNaming(stretched(disk), 'the bloom pass', 'bloom before the resample');
    none(Math.abs(disk.acrossOverAlong - Math.SQRT2) <= 0.05 ? [] : [`it draws ${disk.acrossOverAlong.toFixed(3)} times as long across, not 1.41`], 'bloom before the resample');
  });
});
