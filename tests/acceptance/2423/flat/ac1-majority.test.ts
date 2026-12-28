import { describe, expect, it } from 'vitest';
import { PALETTE, SHIFT, creature, frameOf, indexAt, painted } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, colorAt, drawn, firstNamed, flat, frameAgainst, holds, passesPixelGrid, pixelHash, type Ran } from './helpers.ts';

const EXPECTED_PIXELS = 'c96bd1754312bede6d9d585d35fccc93dc5897c0f1d6f6f42ea00e8af75d5b21';
const RESULT_PIXELS = '0e06b1a6735d6e19a5d96242c8050e6ab78e6a5a6e90802d75e31beef6ddb8e9';
const PROMPT = 'flat shapes in a few tones, no outline: a round creature with an antenna, standing';

function recordedFlat1024(): ReturnType<typeof painted> {
  const result = painted(creature(), 16, SHIFT, 2423);
  expect([pixelHash(frameOf(creature())), pixelHash(result), result.width, result.height], 'the fixture: the expected 64 × 64 frame and its recorded 1,024 × 1,024 flat result').toEqual([EXPECTED_PIXELS, RESULT_PIXELS, 1024, 1024]);
  return result;
}

async function reduced(plant?: string): Promise<Ran & ReturnType<typeof frameAgainst>> {
  const ran = await drawn(recordedFlat1024(), PROMPT, [64, 64], flat(16), plant);
  return { ...ran, ...frameAgainst(ran, creature(), 'the 64 × 64 flat drawing of the 1,024 px result') };
}

describe(`${AC[1]} a recorded flat result reduces to its cells by majority`, () => {
  it(`${AC[1]} the recorded 1,024 × 1,024 flat result asked at 64 × 64 with from: flat in the 16-color fixture palette reduces to the fixture's expected frame pixel for pixel and passes pixel.grid, printing the frame's file and pixel hashes for the second machine`, async () => {
    const { w, r, failures } = await reduced();
    const found = [...failures, ...(await passesPixelGrid(w, r, PALETTE, 16))];
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} planted ${PLANTS.mean} averages each cell's pixels and maps the mean, gives an edge cell a color neither side holds, and its frame differs from the expected frame, naming the first pixel`, async () => {
    const { frame, failures } = await reduced(PLANTS.mean);
    const at = firstNamed(failures);
    expect(at, `the planted job's frame differs from the expected frame, naming its first pixel: ${failures.join(' | ') || 'no failure'}`).toBeTruthy();
    const [x, y] = at!;
    const sides = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => indexAt(creature(), x + dx!, y + dy!));
    expect(sides.some((i) => holds(frame!, x, y, i)), `the planted frame's (${x}, ${y}) is ${colorAt(frame!, x, y)}, a color neither that cell nor its neighbours hold in the expected frame`).toBe(false);
  }, TIMEOUT);
});
