import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, askOnce, decodeLinear, fixture, radiance, refusalOf, rgb9e5, useTemp, writeFile, type JsonObject } from './helpers.ts';

const rows = (height: number) => (_x: number, y: number): number[] => {
  const v = 0.05 + (y / height) * 20;
  return [v, v * 0.8, v * 0.6];
};

async function stored(path: string, out: string, planted?: string): Promise<JsonObject> {
  return askOnce({ op: 'decode', path, out }, planted);
}

async function admittedAt(path: string, name: string, out: string, bytes: number, planted?: string): Promise<void> {
  const reply = await stored(path, out, planted);
  expect(refusalOf(reply), `${name} is admitted at ${bytes} bytes, not refused: ${JSON.stringify(refusalOf(reply))}`).toBeNull();
  expect(streamIn(reply)?.['bytes'], `${name}: the decoded-image cap counts ${bytes} bytes`).toBe(bytes);
}

const streamIn = (reply: JsonObject): Record<string, unknown> | undefined =>
  ((reply['decoded'] as Record<string, unknown> | undefined)?.['streams'] as Record<string, unknown>[] | undefined)?.[0];

describe(`${AC[5]} RGB9E5: round trip within its quantization, the decoded-image cap counts 4 B a texel, the 8 B store is refused`, () => {
  const temp = useTemp();

  it(`${AC[5]} a decoded environment round-trips RGB9E5 within 2^-9 of each texel's largest channel`, async () => {
    const dir = temp();
    for (const name of ['sky.hdr', 'bands-none.exr']) {
      const linear = await decodeLinear(fixture(name), join(dir, `${name}-linear`));
      const reply = await stored(fixture(name), join(dir, `${name}-store`));
      const stream = streamIn(reply);
      expect(stream?.['store'], `${name}: the stored texels are rgb9e5: ${JSON.stringify(reply).slice(0, 800)}`).toBe('rgb9e5');
      const words = readFileSync(join(dir, `${name}-store`, ((stream!['frames'] as Record<string, unknown>[])[0]!['file']) as string));
      expect(words.length, `${name}: 4 B a texel`).toBe(linear.width * linear.height * 4);
      for (let i = 0; i < linear.width * linear.height; i++) {
        const got = rgb9e5(words.readUInt32LE(i * 4));
        const want = [linear.rgba[i * 4]!, linear.rgba[i * 4 + 1]!, linear.rgba[i * 4 + 2]!];
        const peak = Math.max(...want);
        for (let c = 0; c < 3; c++) {
          if (Math.abs(got[c]! - want[c]!) > peak * 2 ** -9) expect.fail(`${name}: texel (${i % linear.width}, ${Math.floor(i / linear.width)}) channel ${'RGB'[c]} stores ${got[c]} for ${want[c]}, past 2^-9 of ${peak}`);
        }
      }
    }
  });

  it(`${AC[5]} a 4,096 × 2,048 file is admitted at 33.5 MB and a 4,608 × 2,304 file at 42.5 MB`, async () => {
    const dir = temp();
    for (const [w, h, bytes] of [[4096, 2048, 33_554_432], [4608, 2304, 42_467_328]] as const) {
      const name = `env-${w}x${h}.hdr`;
      await admittedAt(writeFile(dir, name, radiance(w, h, rows(h))), name, join(dir, `${name}-store`), bytes);
    }
  });

  it(`${AC[5]} planted hdr_stores_8_bytes counts the 4,608 × 2,304 file at 84.9 MB and is refused by the cap, naming the asset`, async () => {
    const dir = temp();
    const name = 'env-4608x2304.hdr';
    const path = writeFile(dir, name, radiance(4608, 2304, rows(2304)));
    const reply = await stored(path, join(dir, 'planted'), 'hdr_stores_8_bytes');
    expect(refusalOf(reply)?.['code'], `${name}: the 8 B store is refused by the decoded-image cap: ${JSON.stringify(reply).slice(0, 800)}`).toBe('over_cap');
    await expect(admittedAt(path, name, join(dir, 'again'), 42_467_328, 'hdr_stores_8_bytes')).rejects.toThrow(/env-4608x2304\.hdr is admitted/);
  });
});
