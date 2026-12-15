import { describe, expect, it } from 'vitest';
import {
  AC, type Box, type Image, type Planted, boxShows, doc2d, film2d, flatLook, frameAt, fromHex, multiply, none, readFinal, rect, requireGpu, runGpu, solid,
  useDeepGpu, useOut,
} from './helpers.ts';

const bin = useDeepGpu();
const out = useOut();
const SIZE: [number, number] = [800, 600];
const PAPER_HEX = '#ffffff';
const CYAN_HEX = '#28aae6';
const PAPER = fromHex(PAPER_HEX);
const INKED = multiply(fromHex(CYAN_HEX), PAPER);
const INK_BOX: Box = [200, 150, 400, 300];
const PAPER_BOX: Box = [300, 250, 200, 100];
const LOOK = flatLook('knockout-3890', { ground: PAPER_HEX, cyan: CYAN_HEX }, { separations: [solid('cyan', 0)] });

function drawn(paperOver: boolean, planted?: Planted): Image {
  const items = paperOver
    ? [rect('ink-sheet', 'a0', INK_BOX, 'cyan'), rect('paper-sheet', 'a1', PAPER_BOX, 'ground')]
    : [rect('paper-sheet', 'a0', PAPER_BOX, 'ground'), rect('ink-sheet', 'a1', INK_BOX, 'cyan')];
  const what = `the paper-colored rect drawn ${paperOver ? 'over' : 'under'} the separated rect`;
  const [r] = runGpu(bin(), out(), [film2d(doc2d(`knockout-${paperOver ? 'over' : 'under'}`, SIZE, items), LOOK, { frames: 1, capture: [0] })], planted);
  return readFinal(out(), frameAt(r!, 0, what), what);
}

const inkAround = (img: Image): string[] => [
  ...boxShows(img, [200, 150, 100, 300], 2, INKED, 'the separated rect left of the paper-colored one (the ink on the paper)'),
  ...boxShows(img, [500, 150, 100, 300], 2, INKED, 'the separated rect right of the paper-colored one (the ink on the paper)'),
  ...boxShows(img, [20, 20, 160, 560], 0, PAPER, 'the bare paper left of the separated rect'),
];

describe(`${AC[1]} a paper-colored rect over a solid separated rect knocks out its ink`, () => {
  it(`${AC[1]} a paper-colored rect drawn over a solid separated rect shows the paper within one code value`, () => {
    requireGpu();
    const img = drawn(true);
    none([
      ...boxShows(img, PAPER_BOX, 2, PAPER, 'the paper-colored rect drawn over the ink (the paper)'),
      ...inkAround(img),
    ], `${AC[1]} drawn over`);
  });

  it(`${AC[1]} the same paper-colored rect drawn under the separated rect shows the ink`, () => {
    requireGpu();
    const img = drawn(false);
    none([
      ...boxShows(img, PAPER_BOX, 2, INKED, 'the paper-colored rect drawn under the ink (the ink on the paper)'),
      ...inkAround(img),
    ], `${AC[1]} drawn under`);
  });

  it(`${AC[1]} a renderer planted to print hidden coverage fails the paper check, naming the pixel`, () => {
    requireGpu();
    const img = drawn(true, 'prints_hidden_coverage');
    const failures = boxShows(img, PAPER_BOX, 2, PAPER, 'the paper-colored rect drawn over the ink (the paper)');
    expect(failures.length, 'the paper check fails under --planted prints_hidden_coverage').toBeGreaterThan(0);
    expect(failures.join('\n'), 'the failure names a pixel inside the paper-colored rect and its color').toMatch(/\((?:3\d\d|4\d\d), (?:2[5-9]\d|3[0-4]\d)\) is #[0-9a-f]{6}/);
  });
});
