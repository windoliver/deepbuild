import { describe, expect, it } from 'vitest';
import { none, useDir, useShow } from '../433/helpers.ts';
import { AC, SLOW, centreOf, frame, landingProblems, wordProblems, type Framing, type Planted, type Size, type V2, type V3 } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const POINT: V3 = [1, 1, -4];
const AXIS: V3 = [0, 0, -4];
const TABLE: { size: Size; keep: string; at: V2 }[] = [
  { size: [1600, 900], keep: 'KEEP_HEIGHT', at: [912.5, 337.5] },
  { size: [1600, 900], keep: 'KEEP_WIDTH', at: [1000, 250] },
  { size: [900, 1600], keep: 'KEEP_HEIGHT', at: [650, 600] },
  { size: [900, 1600], keep: 'KEEP_WIDTH', at: [562.5, 687.5] },
];
const FRAMINGS: Framing[] = TABLE.map((row) => ({
  title: `${row.size[0]} × ${row.size[1]} ${row.keep}`, size: row.size, params: { fov: 90, keep_aspect: row.keep }, points: [POINT, AXIS],
}));

function problemsByCase(planted?: Planted): { word: string[]; cases: string[][] } {
  const r = frame(bin(), dir(), FRAMINGS, planted);
  return { word: wordProblems(r.word), cases: r.seen.map((s, i) => landingProblems(s, [TABLE[i]!.at, centreOf(TABLE[i]!.size)], 0.5)) };
}

describe(`${AC[1]} a Camera3D at the origin with a 90° field of view frames (1, 1, −4) m by its fitted axis`, () => {
  it(`${AC[1]} the Camera3D alias puts (1, 1, −4) m at the table's four positions within 0.5 px and keeps the optical axis at the frame's centre`, () => {
    const p = problemsByCase();
    none([...p.word, ...p.cases.flat()], 'the four framings');
  }, SLOW);

  it(`${AC[1]} the planted camera_fov_across_wider fails the landscape KEEP_HEIGHT and portrait KEEP_WIDTH cases and only those`, () => {
    const p = problemsByCase('camera_fov_across_wider');
    const failing = FRAMINGS.filter((_, i) => p.cases[i]!.length > 0).map((f) => f.title);
    expect(failing, `the cases the twin fails:\n  ${p.cases.flat().join('\n  ')}`).toEqual(['1600 × 900 KEEP_HEIGHT', '900 × 1600 KEEP_WIDTH']);
  }, SLOW);
});
