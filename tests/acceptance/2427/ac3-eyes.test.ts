import { describe, it } from 'vitest';
import { BELT, EYES, eyesShut } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, editMade, failsNaming, none, outsideDiffers, ranEdit, show, storedFrame, takenAsDrawn } from './helpers.ts';

async function eyes(plant?: string): Promise<string[]> {
  const ran = await ranEdit(eyesShut(), { plant, asked: { change: 'shut the eyes', region: EYES } });
  const { frame, failures } = storedFrame(ran);
  if (!frame) return [...ran.failures, ...failures];
  const out = [...ran.failures, ...failures];
  const outside = outsideDiffers(ran, frame, ran.e.taken);
  if (outside.count) out.push(`${outside.count} cells outside the region ${show(EYES)} differ from the source's, first ${outside.first}`);
  const belt = ran.e.outside.filter(([x, y]) => outside.cells.has(`${x},${y}`));
  if (belt.length) out.push(`the belt isn't as the source has it: ${belt.length} of its cells in rows ${BELT.y} and ${BELT.to} differ, first (${belt[0]!.join(', ')})`);
  out.push(...takenAsDrawn(ran, frame, ran.e.taken));
  const region = editMade(ran.r)['region'];
  if (show(region) !== show(EYES)) out.push(`made_by.edit.region is ${show(region)}, not the region asked, ${show(EYES)}`);
  return out;
}

describe(`${AC[3]} an edit with a region set changes only that region`, () => {
  it(`${AC[3]} with region set to the 6 × 3 cells of the eyes, the stored frame differs from the source only inside those cells, and the recorded result that also moved the belt leaves the belt as the source has it`, async () => {
    none(await eyes(), 'the eyes edit');
  }, TIMEOUT);

  it(`${AC[3]} planted ${PLANTS.everyChange} takes every cell that came back different, ignoring the region, and moves the belt`, async () => {
    failsNaming(await eyes(PLANTS.everyChange), /^the belt isn't as the source has it/, PLANTS.everyChange);
  }, TIMEOUT);
});
