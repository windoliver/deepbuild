import { describe, expect, it } from 'vitest';
import {
  AC, BALL, FLICKS, FLOOR, LAB, STEP, TIMEOUT, bakedOf, docId, dropDoc, firstContact, none, presentedFailures, putEvidence, rulesProgram,
  runShow, scenario, secs, showCall, useBin, useFolders, worldCall, failsSomeNaming, type Baked, type Planted,
} from './helpers.ts';

const SPAN = 6;
const QUARTER_STEPS = (SPAN / 4) * 120;
const WHOLE_STEPS = SPAN * 120;
const NEAR = 0.05;

const show = useBin('deep-show');
const folders = useFolders();

function dropAtTwoRates(planted?: Planted): { slow: Baked; whole: Baked } {
  const quarter = rulesProgram({ name: 'quarter', rates: [[0, 0.25]] });
  const whole = rulesProgram({ name: 'whole', rates: [[0, 1]] });
  const ev = folders();
  putEvidence(ev, [quarter, whole]);
  const [a, b] = [docId(11), docId(12)];
  const r = runShow(show(), scenario(ev, [a, b], [
    showCall(a, dropDoc(quarter, SPAN)), showCall(b, dropDoc(whole, SPAN)), worldCall(a, LAB), worldCall(b, LAB),
  ], planted), 'the drop at 1/4 and at 1');
  none([...presentedFailures(r[0]!, 'the drop at 1/4'), ...presentedFailures(r[1]!, 'the drop at 1')], 'both drops are presented');
  return { slow: bakedOf(r[2]!, 'the drop at 1/4'), whole: bakedOf(r[3]!, 'the drop at 1') };
}

function dropFailures(slow: Baked, whole: Baked): string[] {
  const out: string[] = [];
  const n = Math.min(slow.hashes.length, whole.hashes.length);
  for (let k = 0; k < n; k++) {
    if (slow.hashes[k] !== whole.hashes[k]) { out.push(`world step ${k}: its state hash is ${slow.hashes[k]} at 1/4 and ${whole.hashes[k]} in the rate 1 run`); break; }
  }
  const ref = firstContact(whole, BALL, FLOOR);
  const got = firstContact(slow, BALL, FLOOR);
  if (!ref || !got) out.push(`the first contact_begin of ball and floor: ${got ? 'written' : 'none'} at 1/4, ${ref ? 'written' : 'none'} at rate 1`);
  if (ref && got) {
    if (got.step !== ref.step) out.push(`world step ${ref.step}: the first contact_begin is at world step ${got.step} at 1/4, not at ${ref.step} as at rate 1`);
    const t = slow.times[got.step];
    if (t !== 4 * got.step * STEP || Math.abs(t - 4 * FLICKS) > 4 * NEAR * FLICKS) {
      out.push(`world step ${got.step}: its first contact_begin comes at ${secs(t)} of the document's, not ${secs(4 * got.step * STEP)}, near 4.0 s`);
    }
  }
  for (let k = 0; k < slow.times.length; k++) {
    if (slow.times[k] !== 4 * k * STEP) { out.push(`world step ${k}: it is reached at ${secs(slow.times[k])} of the document's, not at ${secs(4 * k * STEP)}`); break; }
  }
  if (slow.steps !== QUARTER_STEPS || slow.hashes.length !== QUARTER_STEPS + 1) out.push(`world step ${slow.steps}: over the ${SPAN} s document at 1/4 the world takes ${slow.steps} steps (${slow.hashes.length} hashes), not ${QUARTER_STEPS}`);
  return out;
}

describe(`${AC[1]} a ball dropped from 4.905 m under a remap whose logic stores 1/4 lands at the rate 1 run's world step, near 4.0 s of the document's, with every step hash equal`, () => {
  it(`${AC[1]} at 1/4 the first contact_begin is at the same world step as at rate 1, near 1.0 s of world time and 4.0 s of the document's, and every step's hash equals the rate 1 run's`, () => {
    const { slow, whole } = dropAtTwoRates();
    const ref = firstContact(whole, BALL, FLOOR);
    expect(ref, 'the rate 1 run writes a contact_begin of ball and floor').toBeDefined();
    expect(Math.abs(ref!.step * STEP - FLICKS), `the rate 1 run's first contact_begin, at world step ${ref!.step}, is near 1.0 s`).toBeLessThanOrEqual(NEAR * FLICKS);
    expect([whole.steps, whole.hashes.length], `the rate 1 run takes ${WHOLE_STEPS} steps over ${SPAN} s`).toEqual([WHOLE_STEPS, WHOLE_STEPS + 1]);
    expect(whole.times.every((t, k) => t === k * STEP), 'the rate 1 run reaches each world step at its own time').toBe(true);
    none(dropFailures(slow, whole), 'the drop at 1/4 against the rate 1 run');
  }, TIMEOUT);

  it(`${AC[1]} a planted world that steps every document step with its step length times the rate (world_steps_scaled_length) differs at its first step and fails, naming it`, () => {
    const { slow, whole } = dropAtTwoRates('world_steps_scaled_length');
    failsSomeNaming(dropFailures(slow, whole), /^world step 1: its state hash/, 'the world that steps a scaled step length');
  }, TIMEOUT);

  it(`${AC[1]} a planted world that ignores the rate (world_ignores_rate) lands near 1.0 s of the document's and fails, naming the step`, () => {
    const { slow, whole } = dropAtTwoRates('world_ignores_rate');
    const ref = firstContact(whole, BALL, FLOOR);
    expect(ref, 'the rate 1 run writes a contact_begin of ball and floor').toBeDefined();
    failsSomeNaming(dropFailures(slow, whole), new RegExp(`^world step ${ref!.step}: its first contact_begin comes at`), 'the world that ignores the rate');
  }, TIMEOUT);
});
