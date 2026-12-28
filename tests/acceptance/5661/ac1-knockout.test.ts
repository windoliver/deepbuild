import { describe, expect, it } from 'vitest';
import {
  AC, type Box, type Image, type JsonObject, PLANTED, boxShows, exportedPng, filmDoc, fromHex, multiply, none, separatedLook, solid,
  useDirs, useShowFull,
} from './helpers.ts';

const show = useShowFull();
const dir = useDirs();
const SIZE: [number, number] = [400, 300];
const PAPER_HEX = '#ffffff';
const CYAN_HEX = '#28aae6';
const PAPER = fromHex(PAPER_HEX);
const INKED = multiply(fromHex(CYAN_HEX), PAPER);
const INK_BOX: Box = [100, 75, 200, 150];
const PAPER_BOX: Box = [150, 125, 100, 50];
const LOOK = separatedLook('knockout-5661', { ground: PAPER_HEX, accent: CYAN_HEX }, [solid('accent', 0)]);

const rectItem = (id: string, order: string, box: Box, role: string): JsonObject =>
  ({ id, kind: 'rect@1', name: `Rect ${id}`, order, params: { box: [...box], paint: { fill: { role } } } });

function exported(paperOver: boolean, planted?: string): Image {
  const items = paperOver
    ? [rectItem('ink_sheet', 'a1', INK_BOX, 'accent'), rectItem('paper_sheet', 'a2', PAPER_BOX, 'ground')]
    : [rectItem('paper_sheet', 'a1', PAPER_BOX, 'ground'), rectItem('ink_sheet', 'a2', INK_BOX, 'accent')];
  const evidence = dir();
  const doc = filmDoc(evidence, { size: SIZE, frames: 1, sound: 'none', plain: true, look: LOOK, items });
  return exportedPng(show(), evidence, doc, {}, `the export of the paper-colored rect drawn ${paperOver ? 'over' : 'under'} the separated rect`, planted);
}

const inkAround = (img: Image): string[] => [
  ...boxShows(img, [100, 75, 50, 150], 2, INKED, 'the separated rect left of the paper-colored one (the ink on the paper)'),
  ...boxShows(img, [250, 75, 50, 150], 2, INKED, 'the separated rect right of the paper-colored one (the ink on the paper)'),
  ...boxShows(img, [10, 10, 80, 280], 0, PAPER, 'the bare paper left of the separated rect'),
];

describe(`${AC[1]} an export knocks a separated ink out under a paper-colored rect drawn over it`, () => {
  it(`${AC[1]} an export of a paper-colored rect drawn over a solid separated rect shows the paper within one code value`, () => {
    const img = exported(true);
    none([
      ...boxShows(img, PAPER_BOX, 2, PAPER, 'the paper-colored rect drawn over the ink (the paper)'),
      ...inkAround(img),
    ], `${AC[1]} drawn over`);
  });

  it(`${AC[1]} an export of the same paper-colored rect drawn under the separated rect shows the ink`, () => {
    const img = exported(false);
    none([
      ...boxShows(img, PAPER_BOX, 2, INKED, 'the paper-colored rect drawn under the ink (the ink on the paper)'),
      ...inkAround(img),
    ], `${AC[1]} drawn under`);
  });

  it(`${AC[1]} a planted export that prints hidden coverage fails the paper check, naming the pixel`, () => {
    const img = exported(true, PLANTED);
    const failures = boxShows(img, PAPER_BOX, 2, PAPER, 'the paper-colored rect drawn over the ink (the paper)');
    expect(failures.length, `the paper check fails under the scenario's planted ${PLANTED}`).toBeGreaterThan(0);
    expect(failures.join('\n'), 'the failure names a pixel inside the paper-colored rect and its color').toMatch(/\((?:1[5-9]\d|2[0-4]\d), (?:12[5-9]|1[3-6]\d|17[0-4])\) is #[0-9a-f]{6}/);
  });
});
