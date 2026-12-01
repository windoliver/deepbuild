import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, KEY, POINTER, REPO, SURFACES, TIMEOUT, decodePng, device, half, inconclusive, litFixture, live, pngDepth, replica, requireLive, useBuild, type Image, type Obj } from './helpers.ts';

const app = useBuild('app');
const replicaBin = useBuild('replica', true);

const bright = (): Obj => litFixture({ lamps: [{ ...KEY, intensity: 3 }, POINTER] });

interface Checked { report: Obj; frame: Buffer; format: string; snapshot: Buffer; exported: Buffer; dir: string }

function colorCheck(display: 'xdr' | 'sdr'): Checked {
  const { report, dir } = live(app(), bright(), ['--color-check', '{dir}', '--display', display]);
  expect(report['mode'], 'the color check report').toBe('color_check');
  const shown = report['display'] as Obj;
  expect(typeof shown['potential_headroom'], `the report gives the display's potential headroom: ${JSON.stringify(report).slice(0, 600)}`).toBe('number');
  const frame = report['frame'] as Obj;
  return {
    report, dir, format: frame['format'] as string, frame: readFileSync(frame['file'] as string),
    snapshot: readFileSync(report['snapshot'] as string), exported: readFileSync(report['export'] as string),
  };
}

function expectSdrPicture(file: Buffer, what: string, size: [number, number]): Image {
  expect(pngDepth(file), `${what} is an 8-bit PNG`).toBe(8);
  const png = decodePng(file);
  expect([png.width, png.height], `${what} is the window in device px`).toEqual(size);
  return png;
}

describe(`AC4 ${AC[4]} highlights past paper white on XDR, SDR everywhere else`, () => {
  it(`AC4 ${AC[4]} on an XDR display the metal's highlight reads above paper white through the color check, and the same frame's snapshot and export are SDR and equal to the replica's frame`, () => {
    requireLive('the XDR color check');
    const c = colorCheck('xdr');
    try {
      const display = c.report['display'] as Obj;
      if (!((display['potential_headroom'] as number) > 1)) inconclusive(`the window's display reports a potential EDR headroom of ${String(display['potential_headroom'])}: no XDR display`);
      const scale = c.report['scale'] as number;
      if (scale !== 2) inconclusive(`the window drew at scale ${scale}; the fixture's replica frame is at scale 2`);
      const size: [number, number] = [640 * scale, 400 * scale];
      expect(c.report['hdr'], 'the lit window presents HDR on an XDR display').toBe('on');
      expect(c.format, 'the presented frame is extended linear f16').toBe('rgba16float');
      expect(c.frame.length, 'the frame holds the window in device px, 8 bytes a pixel').toBe(size[0] * size[1] * 8);
      const [mx, my, mw, mh] = device(SURFACES.metal, scale);
      let peak = 0;
      for (let y = my; y < my + mh; y++) for (let x = mx; x < mx + mw; x++) {
        const o = (y * size[0] + x) * 8;
        for (const k of [0, 2, 4]) peak = Math.max(peak, half(c.frame.readUInt16LE(o + k)));
      }
      const dir = join(REPO, 'docs', 'evidence', '1437');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'xdr.json'), `${JSON.stringify({ criterion: AC[4], display, hdr: c.report['hdr'], metal_peak: peak }, null, 2)}\n`);
      console.log(`AC4 ${AC[4]} XDR color check: the metal's peak reads ${peak} times paper white, display ${JSON.stringify(display)}`);
      expect(peak, "the metal's highlight in the presented frame, in multiples of paper white").toBeGreaterThan(1);
      const snapshot = expectSdrPicture(c.snapshot, 'the snapshot', size);
      const exported = expectSdrPicture(c.exported, 'the export', size);
      const sdr = replica(replicaBin(), bright()).pngs[0]!;
      expect(Buffer.from(snapshot.rgba).equals(Buffer.from(sdr.rgba)), "the snapshot is byte-equal to the replica's SDR frame").toBe(true);
      expect(Buffer.from(exported.rgba).equals(Buffer.from(sdr.rgba)), "the export is byte-equal to the replica's SDR frame").toBe(true);
    } finally {
      rmSync(c.dir, { recursive: true, force: true });
    }
  }, TIMEOUT);

  it(`AC4 ${AC[4]} on an SDR display the presented frame is byte-equal to its SDR snapshot`, () => {
    requireLive('the SDR color check');
    const c = colorCheck('sdr');
    try {
      const display = c.report['display'] as Obj;
      if ((display['potential_headroom'] as number) > 1) inconclusive(`the window's display reports a potential EDR headroom of ${String(display['potential_headroom'])}: no SDR display is attached to put it on`);
      const scale = c.report['scale'] as number;
      const size: [number, number] = [640 * scale, 400 * scale];
      expect(c.report['hdr'], 'the lit window presents SDR on an SDR display').toBe('off');
      expect(c.format, 'the presented frame is 8-bit sRGB').toBe('bgra8unorm');
      expect(c.frame.length, 'the frame holds the window in device px, 4 bytes a pixel').toBe(size[0] * size[1] * 4);
      const snapshot = expectSdrPicture(c.snapshot, 'the snapshot', size);
      const off: string[] = [];
      for (let i = 0; i < size[0] * size[1] && off.length < 5; i++) {
        const f = [c.frame[i * 4 + 2]!, c.frame[i * 4 + 1]!, c.frame[i * 4]!];
        const s = [snapshot.rgba[i * 4]!, snapshot.rgba[i * 4 + 1]!, snapshot.rgba[i * 4 + 2]!];
        if (f.some((v, k) => v !== s[k])) off.push(`pixel (${i % size[0]}, ${Math.floor(i / size[0])}): frame ${JSON.stringify(f)}, snapshot ${JSON.stringify(s)}`);
      }
      expect(off, 'pixels where the presented frame and its SDR snapshot differ').toEqual([]);
    } finally {
      rmSync(c.dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
