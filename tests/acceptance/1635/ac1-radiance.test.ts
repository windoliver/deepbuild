import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, askOnce, at, decodeLinear, radiance, refusalOf, useTemp, writeFile } from './helpers.ts';

const BANDS = [0.001, 0.18, 1, 1000];
const bandOf = (x: number): number => BANDS[Math.floor(x / 16)]!;
const bands = (x: number): number[] => [bandOf(x), bandOf(x), bandOf(x)];
const LONG_HEADER = Array.from({ length: 80 }, (_, i) => `SOFTWARE=acceptance-1635 header padding line ${String(i).padStart(3, '0')} ${'x'.repeat(24)}`);

async function holdsTheBands(path: string, out: string, name: string, planted?: string): Promise<void> {
  const p = await decodeLinear(path, out, planted);
  expect([p.width, p.height], `${name}: decoded size`).toEqual([64, 32]);
  for (let band = 0; band < 4; band++) {
    const want = BANDS[band]!;
    for (const [x, y] of [[band * 16, 0], [band * 16 + 8, 16], [band * 16 + 15, 31]] as const) {
      const got = at(p, x, y);
      for (const v of got) expect(Math.abs(v - want), `${name}: pixel (${x}, ${y}) decodes to ${v}, want ${want} within 1 part in 256`).toBeLessThanOrEqual(want / 256 + 1e-12);
    }
  }
}

describe(`${AC[1]} Radiance: run-length and flat scanlines, a long header, XYZE refused, the sRGB-curve decoder fails`, () => {
  const temp = useTemp();

  it(`${AC[1]} the 64 × 32 run-length fixture decodes 0.001, 0.18, 1 and 1,000 to linear values within 1 part in 256`, async () => {
    const dir = temp();
    const path = writeFile(dir, 'bands-rle.hdr', radiance(64, 32, bands));
    await holdsTheBands(path, join(dir, 'out'), 'bands-rle.hdr');
  });

  it(`${AC[1]} its flat twin decodes to the same bytes, and a header past 4 KiB parses`, async () => {
    const dir = temp();
    const rle = writeFile(dir, 'bands-rle.hdr', radiance(64, 32, bands));
    const flat = writeFile(dir, 'bands-flat.hdr', radiance(64, 32, bands, { rle: false }));
    const long = writeFile(dir, 'bands-long-header.hdr', radiance(64, 32, bands, { extraHeader: LONG_HEADER }));
    expect(readFileSync(long).indexOf('-Y 32 +X 64'), 'the long header runs past 4 KiB').toBeGreaterThan(4096);
    const a = await decodeLinear(rle, join(dir, 'a'));
    const b = await decodeLinear(flat, join(dir, 'b'));
    expect(Buffer.from(b.rgba.buffer).equals(Buffer.from(a.rgba.buffer)), 'bands-flat.hdr decodes to the same bytes as bands-rle.hdr').toBe(true);
    await holdsTheBands(long, join(dir, 'c'), 'bands-long-header.hdr');
  });

  it(`${AC[1]} FORMAT=32-bit_rle_xyze is refused, naming the format`, async () => {
    const dir = temp();
    const path = writeFile(dir, 'bands-xyze.hdr', radiance(64, 32, bands, { format: '32-bit_rle_xyze' }));
    const reply = await askOnce({ op: 'probe', path });
    const refused = refusalOf(reply);
    expect(refused, `bands-xyze.hdr is refused: ${JSON.stringify(reply).slice(0, 800)}`).not.toBeNull();
    expect(JSON.stringify(refused), 'the refusal names the format 32-bit_rle_xyze').toContain('32-bit_rle_xyze');
  });

  it(`${AC[1]} planted hdr_reads_srgb_curve reads 0.18 as about 0.027 and fails, naming the asset`, async () => {
    const dir = temp();
    const path = writeFile(dir, 'bands-rle.hdr', radiance(64, 32, bands));
    await expect(holdsTheBands(path, join(dir, 'out'), 'bands-rle.hdr', 'hdr_reads_srgb_curve')).rejects.toThrow(/bands-rle\.hdr: pixel \(\d+, \d+\) decodes to/);
  });
});
