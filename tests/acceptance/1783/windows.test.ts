import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { askOnce, decodeLinear, streamOf, useTemp, type Pixels } from '../1635/helpers.ts';
import { AC, FIXTURES } from './helpers.ts';

const DISPLAY: [number, number] = [257, 129];
const DATA = { x: [37, 137], y: [19, 81] } as const;
const MARKS: [number, number][] = [[37, 19], [137, 19], [37, 81], [137, 81]];
const MARK = 4;
const FILL = 0.25;

const rgbAt = (p: Pixels, x: number, y: number): number[] => [0, 1, 2].map((c) => p.rgba[(y * p.width + x) * 4 + c]!);

function holdsDisplaySize(p: Pixels, file: string): void {
  if (p.width !== DISPLAY[0] || p.height !== DISPLAY[1]) expect.fail(`${file} decodes ${p.width} × ${p.height}, not the display window's ${DISPLAY[0]} × ${DISPLAY[1]}`);
}

function holdsOffsetWindow(p: Pixels): void {
  holdsDisplaySize(p, 'window-offset.exr');
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const inside = x >= DATA.x[0] && x <= DATA.x[1] && y >= DATA.y[0] && y <= DATA.y[1];
    const rgb = rgbAt(p, x, y);
    if (!inside && rgb.some((v) => v !== 0)) expect.fail(`window-offset.exr: (${x}, ${y}) lies outside the data window and reads ${rgb.join(', ')}, not 0`);
  }
  for (const [x, y] of MARKS) {
    const rgb = rgbAt(p, x, y);
    if (rgb.some((v) => v !== MARK)) expect.fail(`window-offset.exr: the mark at (${x}, ${y}) reads ${rgb.join(', ')}, not ${MARK}`);
  }
}

function holdsOverhang(p: Pixels): void {
  holdsDisplaySize(p, 'window-overhang.exr');
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const rgb = rgbAt(p, x, y);
    if (rgb.some((v) => v !== FILL)) expect.fail(`window-overhang.exr: (${x}, ${y}) reads ${rgb.join(', ')}, not the display window's ${FILL}`);
  }
}

describe('OpenEXR windows on read: the data window placed inside the display window', () => {
  const temp = useTemp();

  it(`${AC[6]} a 101 × 63 data window offset by (37, 19) in a 257 × 129 display window decodes to 257 × 129 with its corner marks in place and 0 outside the data window`, async () => {
    holdsOffsetWindow(await decodeLinear(join(FIXTURES, 'window-offset.exr'), temp()));
  });

  it(`${AC[6]} planted exr_drops_window_offset fails, naming (0, 0)`, async () => {
    const decoded = await decodeLinear(join(FIXTURES, 'window-offset.exr'), temp(), 'exr_drops_window_offset');
    expect(() => holdsOffsetWindow(decoded)).toThrow(/\(0, 0\)/);
  });

  it(`${AC[7]} a data window overhanging the display window by 8 px on every side decodes to 257 × 129 and lists the overhang in dropped`, async () => {
    holdsOverhang(await decodeLinear(join(FIXTURES, 'window-overhang.exr'), temp()));
    const reply = await askOnce({ op: 'probe', path: join(FIXTURES, 'window-overhang.exr') });
    streamOf(reply, 'window-overhang.exr');
    const dropped = (reply['asset'] as Record<string, unknown> | undefined)?.['dropped'];
    expect(Array.isArray(dropped) && dropped.length > 0, `window-overhang.exr: asset.dropped lists the overhang: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  });

  it(`${AC[7]} planted exr_data_window_as_image decodes 273 × 145 and fails`, async () => {
    const decoded = await decodeLinear(join(FIXTURES, 'window-overhang.exr'), temp(), 'exr_data_window_as_image');
    expect(() => holdsOverhang(decoded)).toThrow(/273 × 145/);
  });
});
