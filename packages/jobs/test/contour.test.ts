import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { paramsOf } from '@deepbuild/extension-host';
import register from '../import/index.ts';
import { autoInterval, levelsOf, rewritten, trace } from '../import/geo/contour.mjs';
import { georeferenced, readTiff } from '../import/geo/tiff.mjs';

const fixture = (name: string): Buffer => readFileSync(new URL(`../import/fixtures/geo/${name}`, import.meta.url));
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const CONE = fixture('cone.tif');

function build(params: Record<string, unknown>, heights = CONE): { shapes?: Buffer; report?: Record<string, unknown>; refused?: string } {
  const input = `${JSON.stringify({ params: { heights: sha256(heights), index: 5, ...params }, inputs: { heights: [heights.toString('base64')] } })}\n`;
  const run = spawnSync(process.execPath, ['contour.mjs'], { cwd: new URL('../import/geo/', import.meta.url), input, encoding: 'utf8', timeout: 60_000 }); // deadline: a hung tool fails the test
  const answer = JSON.parse(run.stdout) as { outputs?: Record<string, string>; refused?: string };
  if (answer.refused) return { refused: answer.refused };
  return { shapes: Buffer.from(answer.outputs!['shapes']!, 'base64'), report: JSON.parse(Buffer.from(answer.outputs!['report']!, 'base64').toString('utf8')) };
}

describe('contour.build', () => {
  it('auto takes the smallest of 10, 20, 25, 50, 100, 200, 250, 500 … m giving at most 20 levels', () => {
    expect([autoInterval(0, 150), autoInterval(0, 500), autoInterval(0, 2000), autoInterval(3, 7000), autoInterval(0, 50_000)]).toEqual([10, 25, 100, 500, 2500]);
    expect(levelsOf(0, 2000, 100)).toHaveLength(19);
    expect(levelsOf(-25, 25, 10)).toEqual([-20, -10, 0, 10, 20]);
  });

  it('a saddle is resolved by its cell mean: under a level below the mean the high corners join, over one above it the low ones', () => {
    const z = [10, 0, 0, 10];
    const ends = (level: number) => trace(z, 2, 2, () => true, level).map((l) => l.points.map(([x, y]) => `${x},${y}`).sort().join(' ')).sort();
    expect(ends(4)).toEqual(['0,0.6 0.4,1', '0.6,0 1,0.4']);
    expect(ends(6)).toEqual(['0,0.4 0.4,0', '0.6,1 1,0.6']);
  });

  it('the kind\'s params schema holds its qualification fixtures and the forms of smooth, as the host checks them at install', async () => {
    const kinds = new Map<string, { schema: { params: Record<string, unknown> }; qualification: { fixtures: { name: string; params: Record<string, unknown> }[] } }>();
    const deep = { registerCheck: async () => undefined, registerJobTool: async () => undefined, registerJob: async (name: string, kind: never) => { kinds.set(name, kind); } };
    await register(deep);
    const kind = kinds.get('contour.build')!;
    const fixtures = kind.qualification.fixtures;
    expect(fixtures.map((f) => f.name)).toEqual(['geo/cone-contours', 'geo/cone-contours-smooth']);
    for (const f of fixtures) expect(() => paramsOf(kind.schema.params as never, f.params)).not.toThrow();
    expect(paramsOf(kind.schema.params as never, { heights: sha256(CONE), interval: 50 })).toEqual({ heights: sha256(CONE), interval: 50, index: 5, smooth: 'none' });
    expect(() => paramsOf(kind.schema.params as never, { heights: sha256(CONE), interval: 0 })).toThrow();
  });

  it('the qualification fixtures are the bytes the tool writes', () => {
    const plain = build({ interval: 'auto', smooth: 'none' });
    expect(plain.shapes!.equals(fixture('cone-contours.shapes'))).toBe(true);
    expect(JSON.stringify(plain.report)).toBe(fixture('cone-contours.report.json').toString('utf8'));
    const smooth = build({ interval: 250, smooth: { sigma: 20_000 } });
    expect(smooth.shapes!.equals(fixture('cone-contours-smooth.shapes'))).toBe(true);
  });

  it('smoothing is recorded, and the surface it names is the smoothed heights as a GeoTIFF on the same grid', () => {
    const smooth = build({ interval: 250, smooth: { sigma: 20_000 } });
    const plain = build({ interval: 250, smooth: 'none' });
    expect(smooth.report!['smooth']).toEqual({ sigma: 20_000 });
    expect(plain.report!['surface']).toBe(sha256(CONE));
    expect(smooth.report!['surface']).not.toBe(sha256(CONE));
    expect(smooth.shapes!.equals(plain.shapes!)).toBe(false);
  });

  it('heights written again keep their grid, georeference and nodata, with the new samples as f32', () => {
    const source = readTiff(CONE);
    const values = Array.from(source.values, (v) => v + 0.25);
    const back = readTiff(rewritten(CONE, values, source.height));
    expect([back.width, back.height, back.dtype, back.nodata]).toEqual([source.width, source.height, 'f32', source.nodata]);
    expect(Array.from(back.values)).toEqual(values.map((v) => Math.fround(v)));
    const [a, b] = [georeferenced(source), georeferenced(back)];
    expect([b.geographic, b.toModel(0, 0), b.toModel(source.width - 1, source.height - 1)]).toEqual([a.geographic, a.toModel(0, 0), a.toModel(source.width - 1, source.height - 1)]);
  });

  it('refuses heights it was not given, a bad interval and a bad smoothing, naming them', () => {
    expect(build({ interval: 100, heights: '0'.repeat(64) }).refused).toMatch(/heights names 0{64}/);
    expect(build({ interval: -5, smooth: 'none' }).refused).toMatch(/interval is -5/);
    expect(build({ interval: 100, smooth: { sigma: 0 } }).refused).toMatch(/smooth is/);
    expect(build({ interval: 1e-6, smooth: 'none' }).refused).toMatch(/over 1000 levels/);
  });

  it('an infinite sample is invalid: it holds no contour and sets no level', () => {
    const source = readTiff(CONE);
    const values = Array.from(source.values);
    values[0] = Infinity;
    const holed = rewritten(CONE, values, source.height);
    const plain = build({ interval: 'auto', smooth: 'none' });
    const report = build({ interval: 'auto', smooth: 'none' }, holed).report!;
    expect([report['interval'], report['levels']]).toEqual([plain.report!['interval'], plain.report!['levels']]);
  });
});
