import { expect, test } from 'vitest';
import { AC, baseFixture, gpuLevels, loadReading, mipsOf, sizes, type Format } from './helpers.ts';

function differences(w: number, h: number, format: Format): string[] {
  const levels = gpuLevels(mipsOf({ format, w, h }));
  const base = baseFixture(`base-${w}x${h}-${format}.bin`);
  const off: string[] = [];
  let at = 0;
  levels.forEach((l, k) => {
    const ours = Buffer.from(l.hex, 'hex');
    const theirs = base.subarray(at, at + ours.length);
    at += ours.length;
    let differ = theirs.length === ours.length ? 0 : Math.max(ours.length, theirs.length);
    for (let i = 0; i < Math.min(ours.length, theirs.length); i++) if (ours[i] !== theirs[i]) differ++;
    if (differ) off.push(`${format} level ${k} (${l.w}x${l.h}): ${differ} of ${ours.length} bytes differ from the merge base's`);
  });
  if (at !== base.length) off.push(`${format}: the chain holds ${at} bytes (${sizes(levels)}), the merge base's ${base.length}`);
  return off;
}

test(`${AC[4]} a 64x64 texture of a fixed pattern: every level of its mips.wgsl chain equals the merge base's bytes bit for bit, in rgba8unorm and rgba16float`, () => {
  const off = [...differences(64, 64, 'rgba8unorm'), ...differences(64, 64, 'rgba16float')];
  console.log(`${AC[4]} 64x64: ${off.length ? off.join('; ') : 'every level equal'}; ${loadReading()}`);
  expect(off).toEqual([]);
}, 1_800_000);

test(`${AC[4]} a 16x8 texture of a fixed pattern: every level of its mips.wgsl chain equals the merge base's bytes bit for bit, in rgba8unorm and rgba16float`, () => {
  const off = [...differences(16, 8, 'rgba8unorm'), ...differences(16, 8, 'rgba16float')];
  console.log(`${AC[4]} 16x8: ${off.length ? off.join('; ') : 'every level equal'}; ${loadReading()}`);
  expect(off).toEqual([]);
}, 1_800_000);
