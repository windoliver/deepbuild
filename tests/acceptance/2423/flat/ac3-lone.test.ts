import { describe, expect, it } from 'vitest';
import { FACE, PALETTE, SHIFT, face, frameOf, loneCells, painted } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, drawn, firstNamed, flat, frameAgainst, lightness, pixelHash, type Ran } from './helpers.ts';

const EXPECTED_PIXELS = '6c3d8c736c1021549f1eddf4e66baa71ff97eab2447e4b057d5a622b3741b42b';
const RESULT_PIXELS = '755853053fff442ec45f1937b0fb4322d1885b9351467fdeffa590b53cf4b136';
const PROMPT = 'flat shapes in a few tones, no outline: a face, front view';
const STEP = 0.22;

async function reduced(plant?: string): Promise<Ran & ReturnType<typeof frameAgainst>> {
  const source = painted(face(true), 16, SHIFT, 2424);
  expect([pixelHash(frameOf(face(false))), pixelHash(source), loneCells(face(true))], 'the fixture: a 512 px flat face for a 32 × 32 ask whose lone cells are its two eyes and the speck').toEqual([EXPECTED_PIXELS, RESULT_PIXELS, [...FACE.eyes, FACE.speck]]);
  const ran = await drawn(source, PROMPT, [32, 32], flat(16), plant);
  return { ...ran, ...frameAgainst(ran, face(false), 'the 32 × 32 flat drawing of the face') };
}

describe(`${AC[3]} lone pixels: an eye is kept and a speck takes its neighbours' color`, () => {
  it(`${AC[3]} the flat face keeps each eye, one ${PALETTE[FACE.eye]} cell on ${PALETTE[FACE.skin]} skin, and its ${PALETTE[FACE.speckIndex]} speck on the cheek takes the skin's color, the frame equal to the face without the speck`, async () => {
    const [skin, eye, speck] = [await lightness(PALETTE[FACE.skin]!), await lightness(PALETTE[FACE.eye]!), await lightness(PALETTE[FACE.speckIndex]!)];
    expect([Math.abs(eye - skin) >= STEP, Math.abs(speck - skin) < STEP], `in the pinned OKLab the eye is ${STEP} or more in lightness from the skin and the speck less (skin ${skin.toFixed(3)}, eye ${eye.toFixed(3)}, speck ${speck.toFixed(3)})`).toEqual([true, true]);
    const { failures } = await reduced();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} planted ${PLANTS.everyLone} changes every lone pixel, loses an eye and fails, naming the eye's pixel`, async () => {
    const { failures } = await reduced(PLANTS.everyLone);
    const at = firstNamed(failures);
    expect(at, `the planted job's frame differs from the expected face: ${failures.join(' | ') || 'no failure'}`).toBeTruthy();
    expect(FACE.eyes.map(([x, y]) => `(${x}, ${y})`), 'the first pixel off is an eye').toContain(`(${at![0]}, ${at![1]})`);
  }, TIMEOUT);
});
