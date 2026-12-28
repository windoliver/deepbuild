import { describe, expect, it } from 'vitest';
import { AC, brief, chestTangents, plantCompress, primitivesOf, readGlb, runJob, stored, type Chest } from './helpers.ts';

let chest: Promise<Chest> | undefined;
const chestOf = (): Promise<Chest> => (chest ??= chestTangents('5195-ac2'));

describe('compress.mesh fails a compress tool that drops TEXCOORD_1', () => {
  it(`${AC[2]} compress.mesh fails the planted drops-uv1 compress tool on the chest's tangents mesh, naming TEXCOORD_1`, async () => {
    const c = await chestOf();
    const tool = await plantCompress(c.w, 'drops-uv1');
    const r = await runJob(c.w, 'compress', tool, { quantize: false }, [{ name: 'mesh', sha256: c.sha }]);
    expect(r.status, brief(r)).toBe('failed');
    expect(r.outcome.value.check, brief(r)).toBe('compress.mesh');
    expect(String(r.outcome.value.reason), brief(r)).toContain('TEXCOORD_1');
  });

  it(`${AC[2]} planted twin: the same wrapper dropping nothing passes compress.mesh and stores a mesh whose every primitive holds TEXCOORD_1`, async () => {
    const c = await chestOf();
    const tool = await plantCompress(c.w, 'keeps-all');
    const r = await runJob(c.w, 'compress', tool, { quantize: false }, [{ name: 'mesh', sha256: c.sha }]);
    expect(r.status, brief(r)).toBe('done');
    const out = readGlb(stored(c.w, r, 'mesh'));
    expect(primitivesOf(out).length).toBeGreaterThan(0);
    expect(primitivesOf(out).filter((p) => p.attributes.TEXCOORD_1 === undefined).map((p) => p.at)).toEqual([]);
  });
});
