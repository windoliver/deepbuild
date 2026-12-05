import { describe, expect, it } from 'vitest';
import { AC, CASCADES_MOST, EVERY_PASS_PIXELS, cleanDraw, everyPassDoc, heldOnDevice, mb, skipOffReference, useProbe } from './helpers.ts';

const probe = useProbe();

describe(`${AC[1]} the every-pass scene's four cascades on the device`, () => {
  it(`${AC[1]} on Metal the every-pass scene holds its four cascades in at most 34 MB, read from the device as held_memory.rs reads it`, (ctx) => {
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
    const cascades = cast!.held - bare!.held;
    const each = cascades / sets;
    console.log(`#2888 AC1: the every-pass scene at ${EVERY_PASS_PIXELS.join(' × ')} holds ${mb(cast!.held)}, ${mb(bare!.held)} with the sun's shadow off: ${mb(cascades)} of cascades over ${sets} renderer${sets === 1 ? '' : 's'} (the view${sets === 2 ? ' and its mirror\'s' : ''}), ${mb(each)} a set of four`);
    expect(cascades, 'the sun\'s cascades hold bytes on the device').toBeGreaterThan(0);
    expect(each, `the every-pass scene's four cascades hold ${mb(each)} on the device (${mb(cascades)} over ${sets} set${sets === 1 ? '' : 's'}), over ${mb(CASCADES_MOST)}`).toBeLessThanOrEqual(CASCADES_MOST);
  }, 3_600_000);
});
