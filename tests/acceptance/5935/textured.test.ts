import { describe, expect, it } from 'vitest';
import { baseColourImages, cube, judged, KINDS, png, run, sha256, withoutTextures } from './helpers.ts';

const IMAGE = png();
const INPUT = cube('textured', IMAGE);

describe('#5935.923c3d72 simplify, remesh and tangents keep a mesh\'s base colour texture, and a tool that writes materials alone fails its job\'s output check', () => {
  it.each(KINDS)('#5935.923c3d72 %s on a mesh with one base colour texture writes an output whose material\'s texture resolves to the input image\'s bytes', async (kind) => {
    expect(baseColourImages(INPUT)).toEqual([{ mesh: 0, primitive: 0, material: 0, texture: 0, image: sha256(IMAGE) }]);
    const outputs = await run(kind, INPUT);
    const mesh = outputs[kind === 'simplify' ? 'lods' : 'mesh']!;
    const resolved = baseColourImages(mesh);
    expect(resolved.length, `${kind}'s output holds no primitive`).toBeGreaterThan(0);
    expect(resolved.map((r) => ({ textured: r.texture !== undefined, image: r.image })), `${kind}'s primitives, each with the image its material's base colour texture resolves to`).toEqual(resolved.map(() => ({ textured: true, image: sha256(IMAGE) })));
    expect(await judged(kind, INPUT, outputs), `${kind}'s own output against its output checks`).toEqual({ status: 'done', check: '', reason: '' });
  });

  it.each(KINDS)('#5935.923c3d72 a planted %s tool that writes materials alone, as main does, fails its job\'s output check naming the material and texture 0', async (kind) => {
    const name = kind === 'simplify' ? 'lods' : 'mesh';
    const outputs = await run(kind, INPUT);
    const planted = { ...outputs, [name]: withoutTextures(outputs[name]!) };
    expect(baseColourImages(planted[name]!).every((r) => r.material === 0 && r.texture === 0 && r.image === undefined)).toBe(true);
    const verdict = await judged(kind, INPUT, planted);
    expect(verdict.status, `the planted ${kind} tool's output: ${JSON.stringify(verdict)}`).toBe('failed');
    expect(verdict.reason).toMatch(/\bmaterial (0(?!\d)|"?crate"?)/);
    expect(verdict.reason).toMatch(/\btexture 0(?!\d)/);
  });
});
