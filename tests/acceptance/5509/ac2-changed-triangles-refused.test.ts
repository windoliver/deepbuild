import { expect, test } from 'vitest';
import { polyMesh, readOgawa } from './abc.ts';
import {
  AC2, CHANGED, CHANGED_SOURCE, LIFTED, ORIGINAL, PATH, RECEIPT, SQUARE, TWINS, VALID, WINDINGS, checkFixture, convertAlembic, glb, jobChecks,
  namesSheetAtHalf, output, realConvert, shown, storedGlbs, type Checks,
} from './helpers.ts';

// The job's checks, on the sheet whose second sample draws (0,1,3) and (1,2,3): every sequence a tool could
// write for it fails, naming /sheet and sample 1 at 0.5 s, so no output is kept; the valid sheet still passes.
async function refuses(check: Checks): Promise<string[]> {
  const problems: string[] = [];
  let validPasses = false;
  for (const [w, wind] of Object.entries(WINDINGS)) {
    const first = { mesh: glb([{ P: SQUARE, indices: wind(ORIGINAL) }, { P: LIFTED, indices: wind(ORIGINAL) }]), receipt: RECEIPT };
    if (!(await check(VALID, first)).length) validPasses = true;
    const each = { mesh: glb([{ P: SQUARE, indices: wind(ORIGINAL) }, { P: LIFTED, indices: wind(CHANGED) }]), receipt: RECEIPT };
    for (const [what, outputs] of [['the first sample\'s triangles kept', first], ['each sample\'s own triangles', each]] as const) {
      const found = await check(CHANGED_SOURCE, outputs);
      if (!namesSheetAtHalf(found)) problems.push(`${w} winding, ${what}: the job's checks keep it or don't name ${PATH} and sample 1 at 0.5 s: ${shown(found)}`);
    }
  }
  if (!validPasses) problems.push('the job\'s checks fail the valid sheet\'s honest sequence too, so the refusal isn\'t the triangles\'');
  return problems;
}

test(`${AC2} changing only the second sample's triangles to (0,1,3),(1,2,3) is refused, naming /sheet and sample 1 at 0.5 s, with no verified asset`, async () => {
  checkFixture();
  for (const twin of ['cornersFromFirstSample', 'unnamed', 'refusesEveryChange']) expect(await refuses(TWINS[twin]!), `planted twin ${twin} fails this criterion`).not.toEqual([]);
  expect(await refuses(jobChecks)).toEqual([]);

  const w = await realConvert({ 'sheet-changed.abc': CHANGED_SOURCE });
  const before = storedGlbs(w);
  const o = await convertAlembic(w, 'sheet-changed.abc');
  console.log(JSON.stringify({ source: polyMesh(readOgawa(CHANGED_SOURCE), PATH), status: o.value.status, reason: o.value.reason, outputs: o.value.outputs }));
  expect(o.value.status, o.text).toBe('failed');
  expect(namesSheetAtHalf([{ check: 'job', message: String(o.value.reason ?? '') }]), `the reason names ${PATH} and sample 1 at 0.5 s: ${o.text}`).toBe(true);
  expect(output(o, 'mesh'), 'no mesh output').toEqual({});
  expect(storedGlbs(w), 'no new .glb in the evidence store').toEqual(before);
}, 3_600_000);
