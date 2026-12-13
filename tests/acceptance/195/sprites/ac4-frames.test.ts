import { describe, expect, it } from 'vitest';
import { AC, firstWhere, frameNamed, inPalette, naming, pixelAt, pixelChecks, png } from './helpers.ts';
import { CELL, WALK_PALETTE, frameOf, walkFourthFrameOffPalette, walkOfFour, walkThirdFrameDropped3px } from './walks.ts';

describe(`${AC[4]} a 4-frame walk's drift and palette`, () => {
  it(`${AC[4]} the 4-frame walk passes sprite.frames and pixel.grid, and the same walk whose third frame drops 3 px fails sprite.frames with sprite.drift naming frame 3`, async () => {
    const checks = await pixelChecks();
    const walk = walkOfFour();
    expect(await checks.framesHold(walk, WALK_PALETTE, { drift: 1 }), 'sprite.frames passes the walk').toEqual([]);
    expect(await checks.gridHolds([{ name: 'walk', bytes: walk }], WALK_PALETTE, CELL), 'pixel.grid passes the walk').toEqual([]);
    const failures = await checks.framesHold(walkThirdFrameDropped3px(), WALK_PALETTE, { drift: 1 });
    expect(naming(failures, 'sprite.drift', frameNamed(3)), `sprite.frames fails with sprite.drift naming frame 3: ${failures.join(' | ') || 'no failure'}`).not.toEqual([]);
    expect(failures.filter((f) => frameNamed(2).test(f) || frameNamed(1).test(f)), 'no failure names frame 1 or 2, which stand where the walk puts them').toEqual([]);
  });

  it(`${AC[4]} the walk whose fourth frame's shirt is a color outside the palette fails pixel.grid with pixel.off_palette naming frame 4 and its first pixel off`, async () => {
    const checks = await pixelChecks();
    const walk = walkFourthFrameOffPalette();
    const [x, y] = firstWhere(frameOf(walk, 4), (p) => p[3] === 255 && !inPalette(WALK_PALETTE)(p))!;
    const failures = await checks.gridHolds([{ name: 'walk', bytes: png(walk) }], WALK_PALETTE, CELL);
    expect(naming(failures, 'pixel.off_palette', /\bwalk\b/, frameNamed(4), pixelAt(x, y)), `pixel.grid fails with pixel.off_palette naming the asset walk, frame 4 and (${x}, ${y}): ${failures.join(' | ') || 'no failure'}`).not.toEqual([]);
    expect(failures.filter((f) => [1, 2, 3].some((k) => frameNamed(k).test(f))), 'no failure names frames 1 to 3, which hold palette colors only').toEqual([]);
  });
});
