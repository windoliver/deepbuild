import { expect, test } from 'vitest';
import { readSequence } from './glb.ts';
import { AC3, CHANGED, LIFTED, ORIGINAL, RECEIPT, SQUARE, TWINS, VALID, WINDINGS, checkFixture, glb, jobChecks, namesSheetAtHalf, PATH, shown, type Checks } from './helpers.ts';

const honestOf = (wind: (i: number[]) => number[]) => glb([{ P: SQUARE, indices: wind(ORIGINAL) }, { P: LIFTED, indices: wind(ORIGINAL) }]);
const plantOf = (wind: (i: number[]) => number[]) => glb([{ P: SQUARE, indices: wind(ORIGINAL) }, { P: LIFTED, indices: wind(CHANGED) }]);

// The output check, on the valid sheet: the plant (frame 1's diagonal 1-3, every position and count as the
// honest sequence's) fails, naming /sheet and frame 1, in each winding whose honest sequence passes.
async function catches(check: Checks): Promise<string[]> {
  const problems: string[] = [];
  let passed = 0;
  for (const [w, wind] of Object.entries(WINDINGS)) {
    if ((await check(VALID, { mesh: honestOf(wind), receipt: RECEIPT })).length) continue;
    passed++;
    const found = await check(VALID, { mesh: plantOf(wind), receipt: RECEIPT });
    if (!namesSheetAtHalf(found)) problems.push(`${w} winding: the plant isn't failed naming ${PATH} at frame 1: ${shown(found)}`);
  }
  if (!passed) problems.push('the job\'s checks fail the honest sequence in either winding');
  return problems;
}

test(`${AC3} a planted GLB with only frame 1's diagonal changed fails the output check at /sheet, frame 1, with positions and counts intact`, async () => {
  checkFixture();
  for (const wind of Object.values(WINDINGS)) {
    const [h, p] = [readSequence(honestOf(wind), PATH), readSequence(plantOf(wind), PATH)];
    expect(p.frames.map((f) => f.P), 'every position intact').toEqual(h.frames.map((f) => f.P));
    expect(p.frames.map((f) => f.indices.length), 'every count intact').toEqual(h.frames.map((f) => f.indices.length));
    expect(p.frames[0]!.indices).toEqual(h.frames[0]!.indices);
    expect(p.frames[1]!.indices, 'only frame 1\'s triangles differ').not.toEqual(h.frames[1]!.indices);
    expect(p.frames.map((f) => [f.P.length, f.indices.length / 3]), 'a counts-only comparison with the source (4 vertices, 2 triangles a sample) misses the changed diagonal').toEqual([[4, 2], [4, 2]]);
  }
  for (const twin of ['firstFrameIndicesOnly', 'unnamed']) expect(await catches(TWINS[twin]!), `planted twin ${twin} fails this criterion`).not.toEqual([]);
  expect(await catches(jobChecks)).toEqual([]);
});
