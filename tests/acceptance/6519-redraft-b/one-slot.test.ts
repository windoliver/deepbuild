import { describe, expect, it } from 'vitest';
import { GAS, SLOT_DOC, STEP, THROTTLE_INPUT, TIMEOUT, brief, readEveryEntry, throttledPuckDocument, useDeepShow, useScratch, whyOf, type InputRead, type Press } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

const PAIRS: { step: number; first: number; second: number }[] = [
  { step: 10, first: 9, second: 2 },
  { step: 40, first: 3, second: 7 },
];

const twoSetsEachStep = (): Press[] => PAIRS.flatMap((p) => [
  { t: p.step * STEP - STEP / 2, control: GAS, value: p.first },
  { t: p.step * STEP, control: GAS, value: p.second },
]);

function slotFailures(read: InputRead): string[] {
  const out: string[] = [];
  const name = `the entry {step ${read.entry.step}, seq ${read.entry.seq}} (gas ${brief(read.entry.value)})`;
  const rows = read.inputs.filter((i) => i['input'] === THROTTLE_INPUT);
  const replaced = rows.filter((r) => r['applied'] === false && whyOf(r).kind === 'not_applied' && whyOf(r).why === 'replaced');
  const applied = rows.filter((r) => r['applied'] === true);
  if (read.entry.seq === 0) {
    if (!replaced.length) out.push(`${name}, the first set on its slot, reads no throttle row not_applied {why: replaced}: ${brief(read.inputs, 600)}`);
    if (applied.length) out.push(`${name}, the first set on its slot, reads the throttle applied though the second set replaces it`);
  } else {
    if (!applied.length) out.push(`${name}, the second set on its slot, reads no throttle row applied: true: ${brief(read.inputs, 600)}`);
    if (replaced.length) out.push(`${name}, the second set on its slot, reads the throttle replaced though nothing after it writes the slot`);
  }
  return out;
}

describe('#6519.3314d455: two entries at one step on the same slot read the first replaced and the second applied, never swapped', () => {
  it('#6519.3314d455 two gas entries at one step that each set the push strength read the first not_applied replaced and the second applied, whichever value is greater', () => {
    const reads = readEveryEntry(bin(), scratch(), SLOT_DOC, throttledPuckDocument(), twoSetsEachStep(), 'the throttle');
    expect(reads.map((r) => [r.entry.step, r.entry.seq]), 'the two entries of each step are its seq 0 and seq 1').toEqual(PAIRS.flatMap((p) => [[p.step, 0], [p.step, 1]]));
    expect(reads.flatMap(slotFailures), `every entry reads its own place on the slot: ${reads.map((r) => brief(r.raw, 500)).join(' ')}`).toEqual([]);
  }, TIMEOUT);
});
