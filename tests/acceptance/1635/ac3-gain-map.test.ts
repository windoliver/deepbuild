import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, askOnce, at, decodeLinear, fixture, refusalOf, streamOf, useTemp } from './helpers.ts';

async function decodesToFour(name: string, out: string, planted?: string): Promise<void> {
  const p = await decodeLinear(fixture(name), out, planted);
  for (const [x, y] of [[0, 0], [8, 8], [15, 15]] as const) {
    for (const v of at(p, x, y)) expect(Math.abs(v - 4) / 4, `${name}: pixel (${x}, ${y}) decodes to ${v}, want 4.0 within 1%`).toBeLessThanOrEqual(0.01);
  }
}

describe(`${AC[3]} gain-map JPEG (ISO 21496-1): 3 stops at full headroom, a stripped map imports as SDR with a warning, the gamma-blind decoder fails`, () => {
  const temp = useTemp();

  it(`${AC[3]} a base pixel of linear 0.5 under a map encoding 3 stops at full headroom decodes to 4.0 within 1%`, async () => {
    await decodesToFour('gainmap.jpg', join(temp(), 'out'));
  });

  it(`${AC[3]} the same file with its gain-map metadata stripped imports as an SDR image with a warning naming the missing map`, async () => {
    const reply = await askOnce({ op: 'probe', path: fixture('gainmap-stripped.jpg') });
    expect(refusalOf(reply), `gainmap-stripped.jpg is admitted: ${JSON.stringify(reply).slice(0, 800)}`).toBeNull();
    const stream = streamOf(reply, 'gainmap-stripped.jpg');
    expect(stream['max_luminance'], 'gainmap-stripped.jpg reports its max luminance').toEqual(expect.any(Number));
    expect(stream['max_luminance'] as number, 'gainmap-stripped.jpg is SDR: max luminance at most 1').toBeLessThanOrEqual(1);
    const warnings = JSON.stringify((reply['asset'] as Record<string, unknown>)['warnings'] ?? null);
    expect(warnings, 'gainmap-stripped.jpg: asset.warnings names the missing gain map').toMatch(/gain.?map/i);
    const p = await decodeLinear(fixture('gainmap-stripped.jpg'), join(temp(), 'out'));
    for (const v of at(p, 8, 8)) expect(v, 'gainmap-stripped.jpg: the base pixel stays SDR').toBeLessThanOrEqual(1);
  });

  it(`${AC[3]} planted gainmap_ignores_gamma fails, naming the asset`, async () => {
    await expect(decodesToFour('gainmap.jpg', join(temp(), 'out'), 'gainmap_ignores_gamma')).rejects.toThrow(/gainmap\.jpg: pixel/);
  });
});
