import { expect, test } from 'vitest';
import { polyMesh, readOgawa } from './abc.ts';
import { readSequence } from './glb.ts';
import {
  AC1, ORIGINAL, CHANGED, LIFTED, PATH, RECEIPT, SQUARE, TWINS, VALID, WINDINGS, checkFixture, convertAlembic, glb, jobChecks, namesSheetAtHalf,
  output, realConvert, shown, stored, storedReceipt, type Checks,
} from './helpers.ts';

// The output check, on the valid sheet: passes the honest sequence in the converter's winding, and fails an
// output that leaves corner 2 down at 0.5 s or draws the other diagonal there, naming /sheet and that sample.
async function observes(check: Checks): Promise<string[]> {
  const problems: string[] = [];
  const refused: string[] = [];
  for (const [w, wind] of Object.entries(WINDINGS)) {
    const honest = await check(VALID, { mesh: glb([{ P: SQUARE, indices: wind(ORIGINAL) }, { P: LIFTED, indices: wind(ORIGINAL) }]), receipt: RECEIPT });
    if (honest.length) { refused.push(`${w}: ${shown(honest)}`); continue; }
    const down = await check(VALID, { mesh: glb([{ P: SQUARE, indices: wind(ORIGINAL) }, { P: SQUARE, indices: wind(ORIGINAL) }]), receipt: RECEIPT });
    if (!namesSheetAtHalf(down)) problems.push(`${w} winding: an output with corner 2 still down at 0.5 s isn't failed naming ${PATH} at sample 1: ${shown(down)}`);
    const other = await check(VALID, { mesh: glb([{ P: SQUARE, indices: wind(ORIGINAL) }, { P: LIFTED, indices: wind(CHANGED) }]), receipt: RECEIPT });
    if (!namesSheetAtHalf(other)) problems.push(`${w} winding: an output drawing the diagonal 1-3 at 0.5 s isn't failed naming ${PATH} at frame 1: ${shown(other)}`);
  }
  if (refused.length === Object.keys(WINDINGS).length) problems.push(`the job's checks fail the honest sequence of the valid sheet in either winding: ${refused.join('; ')}`);
  return problems;
}

const key = (v: number[]) => v.map((x) => x.toFixed(5)).join(',');
const triangles = (f: { P: number[][]; indices: number[] }) => f.indices.flatMap((_, k) => (k % 3 ? [] : [[0, 1, 2].map((c) => key(f.P[f.indices[k + c]!]!)).sort().join(' | ')])).sort();

test(`${AC1} the sheet with corner 2 lifted at 0.5 s converts, and the output check observes the lift and the diagonal 0-2 there`, async () => {
  checkFixture();
  for (const twin of ['firstFrameIndicesOnly', 'framePositionsUnread', 'unnamed']) expect(await observes(TWINS[twin]!), `planted twin ${twin} fails this criterion`).not.toEqual([]);
  expect(await observes(jobChecks)).toEqual([]);

  const w = await realConvert({ 'sheet.abc': VALID });
  const o = await convertAlembic(w, 'sheet.abc');
  const mesh = stored(w, output(o, 'mesh').sha256);
  console.log(JSON.stringify({ source: polyMesh(readOgawa(VALID), PATH), status: o.value.status, receipt: storedReceipt(w, o), decoded: mesh && readSequence(mesh, PATH).frames.map(triangles) }));
  expect(o.value.status, o.text).toBe('done');
  expect(mesh, 'the verified mesh is in the evidence store').not.toBeNull();
  const seq = readSequence(mesh!, PATH);
  expect([seq.rate, seq.frames.length]).toEqual([2, 2]);
  expect(seq.frames[1]!.P.map(key), 'frame 1 holds the lifted corner').toContain(key(LIFTED[2]!));
  expect(triangles(seq.frames[0]!)).toEqual(triangles({ P: SQUARE, indices: ORIGINAL }));
  expect(triangles(seq.frames[1]!), 'frame 1 draws the lifted corner on the diagonal 0-2').toEqual(triangles({ P: LIFTED, indices: ORIGINAL }));
}, 3_600_000);
