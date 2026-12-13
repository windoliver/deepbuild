import { describe, expect, it } from 'vitest';
import { CLEAR, SHIFT, cornerCells, creature, cropped, frameOf, indexAt, outlined, painted } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, colorAt, drawn, flat, holds, named, pixelHash, storedFrame, type Image } from './helpers.ts';

const WITHOUT_PIXELS = 'c96bd1754312bede6d9d585d35fccc93dc5897c0f1d6f6f42ea00e8af75d5b21';
const OUTLINED_PIXELS = 'd4dbe4d849b3a5f69b76025e661b600dd57db10b15095ce6e78a5fca3958e17a';
const RESULT_PIXELS = '50cb33801700272f80c7402a7f0278b4417f87804baa447ce42bcafc28ecd079';
const PROMPT = 'flat shapes in a few tones, no outline: the round creature again, standing';
const OUTLINE = 0;

function outlineOff(frame: Image): string[] {
  const without = creature();
  if (frame.width !== 64 || frame.height !== 64) return [`the outlined frame is ${frame.width} × ${frame.height}, not the asked 64 × 64`];
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const touched = indexAt(without, x, y) === CLEAR && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => indexAt(without, x + dx!, y + dy!) !== CLEAR);
    if (touched && !holds(frame, x, y, OUTLINE)) return [`the transparent cell (${x}, ${y}) that touched the figure is ${colorAt(frame, x, y)}, not palette index ${OUTLINE}; first at (${x}, ${y})`];
    if (!touched && !holds(frame, x, y, indexAt(without, x, y))) return [`the cell (${x}, ${y}) differs from the frame reduced without the outline, ${named(without, x, y)}: it is ${colorAt(frame, x, y)}; first at (${x}, ${y})`];
  }
  return [];
}

async function outlinedRun(plant?: string): Promise<string[]> {
  const source = painted(cropped(creature(), 1), 16, SHIFT, 2425);
  expect([pixelHash(frameOf(creature())), pixelHash(frameOf(outlined(creature(), OUTLINE))), pixelHash(source), source.width], 'the fixture: the figure reduced into 62 × 62 cells inside a 64 × 64 frame without and with its outline, and its 992 px flat result').toEqual([WITHOUT_PIXELS, OUTLINED_PIXELS, RESULT_PIXELS, 992]);
  const ran = await drawn(source, PROMPT, [64, 64], flat(16, { outline: OUTLINE }), plant);
  const { frame, failures } = storedFrame(ran.w, ran.r, 'the 64 × 64 flat drawing with outline: 0');
  return frame ? outlineOff(frame) : failures;
}

describe(`${AC[4]} outline: 0 draws index 0 on every transparent cell that touched the figure, and nothing else`, () => {
  it(`${AC[4]} the 992 px flat result asked at 64 × 64 with outline: 0 keeps the asked size, every transparent cell that touched the figure above, below, left or right holds palette index 0, and every other cell is the frame reduced without it, the figure in the asked size less one cell on each side`, async () => {
    const found = await outlinedRun();
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} planted ${PLANTS.corners} also outlines the cells that touch the figure only across a corner and fails, naming the first corner cell`, async () => {
    const found = await outlinedRun(PLANTS.corners);
    const [x, y] = cornerCells(creature())[0]!;
    expect(found.join('\n'), `the planted job fails at the first corner cell (${x}, ${y})`).toMatch(new RegExp(`^the cell \\(${x}, ${y}\\) differs from the frame reduced without the outline`));
  }, TIMEOUT);
});
