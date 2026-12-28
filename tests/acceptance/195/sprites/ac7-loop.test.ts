import { describe, expect, it } from 'vitest';
import { AC, naming, pixelChecks } from './helpers.ts';
import { WALK_PALETTE, loopingWalkOfSix, walkRepeatingItsFirstHalf, walkWhoseWrapSnaps } from './walks.ts';

const WRAP = /\bwrap\b/i;
const HALF = /\bhalf cycle\b/i;

describe(`${AC[7]} a looping 6-frame walk's wrap and half cycle`, () => {
  it(`${AC[7]} sprite.frames with loop passes the 6-frame walk whose change from frame 6 to frame 1 equals the median change between neighbours`, async () => {
    const checks = await pixelChecks();
    expect(await checks.framesHold(loopingWalkOfSix(), WALK_PALETTE, { drift: 1, loop: true }), 'sprite.frames passes the looping walk').toEqual([]);
  });

  it(`${AC[7]} planted walk-wrap-snaps, whose last frame snaps back to frame 1 at four times the median change, fails sprite.frames naming the wrap`, async () => {
    const checks = await pixelChecks();
    const failures = await checks.framesHold(walkWhoseWrapSnaps(), WALK_PALETTE, { drift: 1, loop: true });
    expect(naming(failures, 'sprite.drift', WRAP), `sprite.frames fails with sprite.drift naming the wrap: ${failures.join(' | ') || 'no failure'}`).not.toEqual([]);
    expect(failures.filter((f) => HALF.test(f)), 'no failure names a half cycle: frames 4 to 6 move on from frames 1 to 3').toEqual([]);
  });

  it(`${AC[7]} planted walk-half-cycle, whose frames 4 to 6 repeat frames 1 to 3 within the noise floor, fails sprite.frames naming the half cycle`, async () => {
    const checks = await pixelChecks();
    const failures = await checks.framesHold(walkRepeatingItsFirstHalf(), WALK_PALETTE, { drift: 1, loop: true });
    expect(naming(failures, 'sprite.drift', HALF), `sprite.frames fails with sprite.drift naming the half cycle: ${failures.join(' | ') || 'no failure'}`).not.toEqual([]);
    expect(failures.filter((f) => WRAP.test(f)), 'no failure names the wrap: its change lies within half to twice the median').toEqual([]);
  });
});
