import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, askOnce, decodeLinear, fixture, halves, readExr, streamOf, useTemp, type Pixels } from './helpers.ts';

const LOSSLESS = ['none', 'rle', 'zips', 'zip', 'piz'];

function channelsOf(p: Pixels): Float32Array[] {
  const out = [0, 1, 2].map(() => new Float32Array(p.width * p.height));
  for (let i = 0; i < p.width * p.height; i++) for (let c = 0; c < 3; c++) out[c]![i] = p.rgba[i * 4 + c]!;
  return out;
}

function firstDifference(a: Float32Array, b: Float32Array, width: number): string | null {
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return `(${i % width}, ${Math.floor(i / width)}): ${a[i]} against ${b[i]}`;
  return null;
}

describe(`${AC[2]} OpenEXR: every lossless compression bit for bit, B44 and DWAA as the pinned reference decodes them, tiled as scanline, a three-part file's first part`, () => {
  const temp = useTemp();

  it(`${AC[2]} the half-float image written NONE, RLE, ZIPS, ZIP and PIZ decodes to the same half values bit for bit`, async () => {
    const dir = temp();
    const reference = readExr(fixture('bands-none.exr'), dir)[0]!;
    const want = ['R', 'G', 'B'].map((c) => halves(reference.channels.get(c)!.data));
    for (const name of LOSSLESS) {
      const got = channelsOf(await decodeLinear(fixture(`bands-${name}.exr`), join(dir, name)));
      ['R', 'G', 'B'].forEach((c, i) => expect(firstDifference(got[i]!, want[i]!, 64), `bands-${name}.exr channel ${c}: first pixel unlike the written halves`).toBeNull());
    }
  });

  it(`${AC[2]} the B44 and DWAA copies decode bit for bit equal to the pinned reference decoder (OpenEXR 3.4.4)`, async () => {
    const dir = temp();
    for (const name of ['b44', 'dwaa']) {
      const reference = readExr(fixture(`bands-${name}.exr`), dir)[0]!;
      const got = channelsOf(await decodeLinear(fixture(`bands-${name}.exr`), join(dir, name)));
      ['R', 'G', 'B'].forEach((c, i) => expect(firstDifference(got[i]!, halves(reference.channels.get(c)!.data), 64), `bands-${name}.exr channel ${c}: first pixel unlike the reference decoder's`).toBeNull());
    }
  });

  it(`${AC[2]} the tiled copy decodes equal to the scanline one`, async () => {
    const dir = temp();
    const tiled = await decodeLinear(fixture('bands-tiled.exr'), join(dir, 'tiled'));
    const scan = await decodeLinear(fixture('bands-none.exr'), join(dir, 'scan'));
    expect(Buffer.from(tiled.rgba.buffer).equals(Buffer.from(scan.rgba.buffer)), 'bands-tiled.exr decodes to the same values as bands-none.exr').toBe(true);
  });

  it(`${AC[2]} a three-part file decodes its first part and lists the other two in dropped`, async () => {
    const dir = temp();
    const first = await decodeLinear(fixture('bands-multipart.exr'), join(dir, 'multi'));
    const scan = await decodeLinear(fixture('bands-none.exr'), join(dir, 'scan'));
    expect(Buffer.from(first.rgba.buffer).equals(Buffer.from(scan.rgba.buffer)), 'bands-multipart.exr decodes its first part, beauty').toBe(true);
    const reply = await askOnce({ op: 'probe', path: fixture('bands-multipart.exr') });
    streamOf(reply, 'bands-multipart.exr');
    const dropped = JSON.stringify((reply['asset'] as Record<string, unknown>)['dropped'] ?? null);
    for (const part of ['extra1', 'extra2']) expect(dropped, `bands-multipart.exr: asset.dropped names part ${part}`).toContain(part);
    expect(dropped, 'bands-multipart.exr: asset.dropped does not name the first part').not.toContain('beauty');
  });
});
