import { describe, expect, it } from 'vitest';
import { PALETTE, WALK, WALK_CHANGED, WALK_EQUAL, WALK_LEGEND, stripPng } from './fixtures.ts';
import { AC, TIMEOUT, canvasCore, putEvidence, readsOnCore, show, useTemp, type Json, type ReadPlant } from './helpers.ts';

const temp = useTemp();
const { from, to, count, box, opaqueBoth } = WALK_CHANGED;

async function changedOn(planted?: ReadPlant): Promise<[Json, Json]> {
  const ev = temp();
  const of = putEvidence(ev, stripPng(WALK, WALK_LEGEND));
  const [moved, still] = readsOnCore(await canvasCore(), ev, [
    { of, frame: from, against: to, palette: PALETTE },
    { of, frame: WALK_EQUAL.frame, against: WALK_EQUAL.against, palette: PALETTE },
  ], planted);
  return [moved!, still!];
}

describe(`${AC[4]} what changed between two frames`, () => {
  it(`${AC[4]} frames ${from} and ${to} of the walk strip, which differ in ${count} pixels inside a 3 × 4 box with one turning transparent, return changed.count ${count} and box [${box.join(', ')}], and the equal frames ${WALK_EQUAL.frame} and ${WALK_EQUAL.against} return 0`, async () => {
    const [moved, still] = await changedOn();
    expect(moved['changed'], `frame ${from} against frame ${to}: ${show(moved)}`).toEqual({ count, box });
    expect((still['changed'] as Json | undefined)?.['count'], `frame ${WALK_EQUAL.frame} against the equal frame ${WALK_EQUAL.against}: ${show(still)}`).toBe(0);
  }, TIMEOUT);

  it(`${AC[4]} planted pixels_changed_opaque_only misses the pixel that turned transparent and returns ${opaqueBoth} for frames ${from} and ${to}`, async () => {
    const [moved] = await changedOn('pixels_changed_opaque_only');
    expect((moved['changed'] as Json | undefined)?.['count'], `the planted read of frame ${from} against frame ${to}: ${show(moved)}`).toBe(opaqueBoth);
  }, TIMEOUT);
});
