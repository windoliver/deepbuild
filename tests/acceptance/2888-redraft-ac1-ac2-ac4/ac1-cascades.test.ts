import { describe, expect, it } from 'vitest';
import { everyPassDoc, skipOffReference } from '../2888/helpers.ts';
import { AC, CASCADES, CASCADE_SIDE, LEAST_DEPTH_BYTES, cleanDraw, firstUse, heldOnDevice, mb, useProbe } from './helpers.ts';

const probe = useProbe();
const EVERY_PASS_PIXELS: [number, number] = [1280, 800];
const THIRTY_FIVE_MB = 35_000_000;
const SET_FLOOR = CASCADE_SIDE ** 2 * CASCADES * LEAST_DEPTH_BYTES;

describe(`${AC[1]} the every-pass scene's four cascades on the device`, () => {
  it(`${AC[1]} on Metal the every-pass scene holds its four cascades in at most 34 MB in whole MB, as the issue writes the base's 67.6 MB as 67, read from the device as held_memory.rs reads it after the process has drawn the scene once`, (ctx) => {
    skipOffReference(ctx.skip);
    const [cast, bare] = heldOnDevice(probe(), [
      { name: 'the every-pass scene', doc: everyPassDoc(true), size: EVERY_PASS_PIXELS },
      { name: 'the every-pass scene with the sun\'s shadow off', doc: everyPassDoc(false), size: EVERY_PASS_PIXELS },
    ]);
    cleanDraw(cast!);
    cleanDraw(bare!);
    expect(cast!.cascaded, 'the every-pass scene casts the sun through its cascades').toBe(true);
    expect(bare!.cascaded, 'with the sun\'s shadow off it draws no cascades').toBe(false);
    const sets = 1 + Number(cast!.mirrorCascaded);
    const each = (cast!.held - bare!.held) / sets;
    const eachFirst = (cast!.first - bare!.first) / sets;
    console.log(`#2888 AC1: ${firstUse(cast!)}; ${firstUse(bare!)}`);
    console.log(`#2888 AC1: ${sets} renderer${sets === 1 ? '' : 's'} draw the cascades (the view${sets === 2 ? ' and its mirror\'s' : ''}): ${mb(each)} a set of four, ${mb(eachFirst)} a set the first time in the process`);
    expect(each, `a set of four ${CASCADE_SIDE} px cascades holds at least the ${mb(SET_FLOOR)} of the smallest depth format`).toBeGreaterThanOrEqual(SET_FLOOR);
    expect(each, `the every-pass scene's four cascades hold ${mb(each)} on the device, ${Math.floor(each / 1e6)} MB in whole MB, over 34 MB`).toBeLessThan(THIRTY_FIVE_MB);
  }, 3_600_000);
});
