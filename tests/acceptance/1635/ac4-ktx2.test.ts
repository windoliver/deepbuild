import { statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, askOnce, decodeLinear, fixture, fixtureJson, halves, onReferenceMac, readExr, refusalOf, useTemp } from './helpers.ts';

const SIZE = [512, 256] as const;

function deviceBytes(mips: number, perTexel: 1 | 8): number {
  let total = 0;
  for (let m = 0; m < mips; m++) {
    const w = Math.max(1, SIZE[0] >> m);
    const h = Math.max(1, SIZE[1] >> m);
    total += perTexel === 1 ? Math.ceil(w / 4) * Math.ceil(h / 4) * 16 : w * h * 8;
  }
  return total;
}

describe(`${AC[4]} HDR KTX2: texels within the encoder's stated error of their OpenEXR, counted at device bytes`, () => {
  const temp = useTemp();

  it(`${AC[4]} sky.ktx2 (BC6H) decodes to texels within the encoder's stated error of sky.exr`, async () => {
    const dir = temp();
    const stated = fixtureJson('sky.ktx2.json')['max_relative_error'] as number;
    const exr = readExr(fixture('sky.exr'), dir)[0]!;
    const want = ['R', 'G', 'B'].map((c) => halves(exr.channels.get(c)!.data));
    const got = await decodeLinear(fixture('sky.ktx2'), join(dir, 'out'));
    expect([got.width, got.height], 'sky.ktx2: decoded size').toEqual([...SIZE]);
    let worst = { error: 0, at: '' };
    for (let i = 0; i < got.width * got.height; i++) {
      const peak = Math.max(want[0]![i]!, want[1]![i]!, want[2]![i]!);
      for (let c = 0; c < 3; c++) {
        const error = Math.abs(got.rgba[i * 4 + c]! - want[c]![i]!) / peak;
        if (error > worst.error) worst = { error, at: `(${i % got.width}, ${Math.floor(i / got.width)}) channel ${'RGB'[c]}` };
      }
    }
    expect(worst.error, `sky.ktx2: the worst texel ${worst.at} is off sky.exr by ${worst.error} of its largest channel; the encoder states ${stated}`).toBeLessThanOrEqual(stated + 2 ** -11);
  });

  it(`${AC[4]} the decode worker transcodes it once to BC6H where the adapter has it and RGBA16F where it doesn't, counted at 1 B and 8 B a texel`, async () => {
    onReferenceMac();
    const dir = temp();
    for (const [bc, format, perTexel] of [[true, /bc6h/i, 1], [false, /rgba16f/i, 8]] as const) {
      const out = join(dir, `sky-${bc ? 'bc6h' : 'rgba16f'}.bin`);
      const reply = await askOnce({ op: 'transcode', path: fixture('sky.ktx2'), role: 'environment', bc, out });
      expect(refusalOf(reply), `sky.ktx2 transcodes with bc ${bc}: ${JSON.stringify(reply).slice(0, 800)}`).toBeNull();
      expect(String(reply['format']), `sky.ktx2 with bc ${bc}: the receipt names its format`).toMatch(format);
      const mips = reply['mips'] as number;
      const want = deviceBytes(mips, perTexel);
      expect(reply['bytes'], `sky.ktx2 with bc ${bc}: the cap counts ${want} device bytes (${perTexel} B a texel over ${mips} levels)`).toBe(want);
      expect(statSync(out).size, `sky.ktx2 with bc ${bc}: the texels written`).toBe(want);
    }
  });
});
