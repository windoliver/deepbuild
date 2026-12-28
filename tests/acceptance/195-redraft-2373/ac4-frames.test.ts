import { describe, expect, it } from 'vitest';
import { AC, firstWhere, frameNamed, inPalette, naming, pixelAt, pixelChecks, png } from '../195/sprites/helpers.ts';
import { frameOf } from '../195/sprites/walks.ts';
import { CELL, WALK_PALETTE, walkFourthFrameOffPalette, walkOfFourWithAnEye, walkOfFourWithoutAnEye, walkThirdFrameDropped3px } from './walks.ts';

describe(`${AC[4]} a 4-frame walk's drift and palette (redraft 2373)`, () => {
  it(`${AC[4]} the 4-frame walk with a 1 px eye passes sprite.frames and pixel.grid, the same walk without the eye fails pixel.grid with pixel.mixed_size, and the walk whose third frame drops 3 px fails sprite.frames with sprite.drift naming frame 3 (redraft 2373)`, async () => {
    const checks = await pixelChecks();
    const walk = walkOfFourWithAnEye();
    expect(await checks.framesHold(walk, WALK_PALETTE, { drift: 1 }), 'sprite.frames passes the walk').toEqual([]);
    expect(await checks.gridHolds([{ name: 'walk', bytes: walk }], WALK_PALETTE, CELL), 'pixel.grid passes the walk').toEqual([]);
    const eyeless = await checks.gridHolds([{ name: 'walk', bytes: walkOfFourWithoutAnEye() }], WALK_PALETTE, CELL);
    expect(naming(eyeless, 'pixel.mixed_size', /\bwalk\b/), `pixel.grid fails the walk whose shortest run is 2 px with pixel.mixed_size: ${eyeless.join(' | ') || 'no failure'}`).not.toEqual([]);
    const failures = await checks.framesHold(walkThirdFrameDropped3px(), WALK_PALETTE, { drift: 1 });
    expect(naming(failures, 'sprite.drift', frameNamed(3)), `sprite.frames fails with sprite.drift naming frame 3: ${failures.join(' | ') || 'no failure'}`).not.toEqual([]);
    expect(failures.filter((f) => frameNamed(2).test(f) || frameNamed(1).test(f)), 'no failure names frame 1 or 2, which stand where the walk puts them').toEqual([]);
  });

  it(`${AC[4]} the walk whose fourth frame's shirt is a color outside the palette fails pixel.grid with pixel.off_palette naming frame 4 and its first pixel off (redraft 2373)`, async () => {
    const checks = await pixelChecks();
    const walk = walkFourthFrameOffPalette();
    const [x, y] = firstWhere(frameOf(walk, 4), (p) => p[3] === 255 && !inPalette(WALK_PALETTE)(p))!;
    const failures = await checks.gridHolds([{ name: 'walk', bytes: png(walk) }], WALK_PALETTE, CELL);
    expect(naming(failures, 'pixel.off_palette', /\bwalk\b/, frameNamed(4), pixelAt(x, y)), `pixel.grid fails with pixel.off_palette naming the asset walk, frame 4 and (${x}, ${y}): ${failures.join(' | ') || 'no failure'}`).not.toEqual([]);
    expect(failures.filter((f) => [1, 2, 3].some((k) => frameNamed(k).test(f))), 'no failure names frames 1 to 3, which hold palette colors only').toEqual([]);
  });
});
