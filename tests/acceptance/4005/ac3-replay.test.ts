import { describe, expect, it } from 'vitest';
import { AC, CAUSTICS, TIMEOUT, finalFrame, sphereOnFloorDoc, sub, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[3]} a final with caustics replays byte for byte`, () => {
  it(`${AC[3]} frame 10 with path.caustics.enabled true rendered twice gives byte-identical hashes, and differs from the same frame without caustics`, () => {
    const doc = sphereOnFloorDoc(4005);
    const first = finalFrame(gpu(), sub(dir(), 'first'), doc, 10, { samples: 64, caustics: CAUSTICS });
    const second = finalFrame(gpu(), sub(dir(), 'second'), doc, 10, { samples: 64, caustics: CAUSTICS });
    expect(second, 'the second render of frame 10 against the first').toEqual(first);
    const without = finalFrame(gpu(), sub(dir(), 'without'), doc, 10, { samples: 64 });
    expect(without.linear, 'frame 10 with caustics traces other light than without them').not.toBe(first.linear);
  }, TIMEOUT);
});
