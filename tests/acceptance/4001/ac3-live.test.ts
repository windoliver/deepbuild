import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, firstFrame, imageOf, liveCall, num, obj, requireMetal, runGpu, useDir, useGpu, type Image, type JsonObject, type Shot } from './helpers.ts';
import { SIZE, densePlume, sparsePlume, withoutPlume } from './plume.ts';

const gpu = useGpu();
const dir = useDir();
const PIXELS = SIZE[0] * SIZE[1];
const PLAINLY = 8;

interface Live { image: Image; frame: JsonObject }
function drawnLive(shots: Record<string, Shot>): Record<string, Live> {
  const names = Object.keys(shots); const out = dir();
  const replies = runGpu(gpu(), out, names.map((name) => liveCall(shots[name]!)));
  return Object.fromEntries(names.map((name, i) => {
    const frame = firstFrame(replies[i]!, name);
    return [name, { frame, image: imageOf(out, frame['final'], SIZE, name) }];
  }));
}
function shareFurtherApart(a: Image, b: Image, codes: number): number {
  let apart = 0;
  for (let p = 0; p < PIXELS; p++) if ([0, 1, 2].some((c) => Math.abs(a[p * 4 + c]! - b[p * 4 + c]!) > codes)) apart += 1;
  return apart / PIXELS;
}
function expectSkipping(live: Live, what: string): void {
  const steps = obj(obj(live.frame['volumes'], `${what}: volumes`)['smoke_steps'], `${what}: volumes.smoke_steps`);
  const read = num(steps['read'], `${what}: smoke_steps.read`); const skipped = num(steps['skipped'], `${what}: smoke_steps.skipped`);
  console.log(`${AC[3]} ${what}: ${read} steps read voxels, ${skipped} crossed empty bricks`);
  expect(read, `${what}: camera rays read the plume's voxels`).toBeGreaterThan(0);
  expect(skipped, `${what}: camera rays skip empty bricks`).toBeGreaterThan(0);
}

describe(`${AC[3]} a live view of a sparse plume`, () => {
  it(`${AC[3]} at 256^3 the sparse view skips empty bricks and is within 1 8-bit code of the dense view on 99.5% of pixels`, () => {
    requireMetal();
    const { sparse, dense, bare } = drawnLive({ sparse: sparsePlume(dir(), 256).shot, dense: densePlume(dir(), 256), bare: withoutPlume(dir()) });
    expect(shareFurtherApart(dense!.image, bare!.image, PLAINLY), 'the share of pixels the dense plume plainly changes').toBeGreaterThan(0.1);
    expect(shareFurtherApart(sparse!.image, dense!.image, 1), 'the share of pixels more than 1 code apart').toBeLessThanOrEqual(0.005);
    expectSkipping(sparse!, 'the 256^3 sparse view');
  }, TIMEOUT);

  it(`${AC[3]} at 512^3 the sparse view draws the plume and skips empty bricks`, () => {
    requireMetal();
    const { sparse, bare } = drawnLive({ sparse: sparsePlume(dir(), 512).shot, bare: withoutPlume(dir()) });
    expect(shareFurtherApart(sparse!.image, bare!.image, PLAINLY), 'the share of pixels the sparse plume plainly changes').toBeGreaterThan(0.1);
    expectSkipping(sparse!, 'the 512^3 sparse view');
  }, TIMEOUT);
});
