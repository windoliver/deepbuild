import { describe, it } from 'vitest';
import {
  AC, AO_HALF, YARD_FRAMES, drive, failsNaming, framesOf, hashMismatches, none, requireMetal, useBaseGpu, useDir, useGpu, writeJson,
  yardCall, yardDoc, type JsonObject, type Plant, type ViewFrame,
} from './helpers.ts';

const change = useGpu();
const base = useBaseGpu();
const dir = useDir();

function yardFrames(bin: string, ao: JsonObject | 'none', frames: number, who: string, plant?: Plant): ViewFrame[] {
  const out = dir();
  const doc = writeJson(out, 'yard', yardDoc());
  const [reply] = drive(bin, out, [yardCall(doc, ao, { frames, fps: 10, capture: 'every', targets: ['final'] })], plant);
  return framesOf(reply!, who);
}

const turning = (bin: string, who: string, plant?: Plant): ViewFrame[] => yardFrames(bin, 'none', YARD_FRAMES, who, plant);
const bothOn = (bin: string, who: string, plant?: Plant): ViewFrame[] => yardFrames(bin, AO_HALF, 1, who, plant);

describe(`${AC[2]} ao off with a contact shadow: no pixel changes when the blur stops being drawn`, () => {
  it(`${AC[2]} ten frames of the yard with ao: none, a contact shadow and the camera turning hash the same on the merge base, with the blur drawn as the issue read it, and on the change`, () => {
    requireMetal();
    const merged = turning(base(), 'the merge base');
    const changed = turning(change(), 'the change');
    none(hashMismatches(merged, changed, 'the change', 'the merge base'), 'the yard\'s ten turning frames against the merge base');
    const blurred = turning(change(), 'the blur drawn (--planted ao_contact_blur)', 'ao_contact_blur');
    none(hashMismatches(blurred, changed, 'the change', 'the blur drawn'), 'the yard\'s ten turning frames against the blur drawn');
  }, 3_600_000);

  it(`${AC[2]} a renderer that reads the blur's target after the blur stops being drawn fails, naming the frame`, () => {
    requireMetal();
    const merged = turning(base(), 'the merge base');
    const stale = turning(change(), 'deep-gpu --planted ao_stale_blur', 'ao_stale_blur');
    failsNaming(hashMismatches(merged, stale, 'the stale blur', 'the merge base'), ['frame 1'], 'deep-gpu --planted ao_stale_blur');
  }, 3_600_000);
});

describe(`${AC[3]} ao on at half with a contact shadow draws today's frame`, () => {
  it(`${AC[3]} a frame of the yard with ao on at resolution half and a contact shadow hashes the same on the merge base and on the change`, () => {
    requireMetal();
    none(hashMismatches(bothOn(base(), 'the merge base'), bothOn(change(), 'the change'), 'the change', 'the merge base'), 'the yard with ao on at half and a contact shadow');
  }, 3_600_000);

  it(`${AC[3]} a renderer that drops the blur whenever a contact shadow is on, ao on included, fails naming the frame`, () => {
    requireMetal();
    const merged = bothOn(base(), 'the merge base');
    const skipped = bothOn(change(), 'deep-gpu --planted ao_contact_skips_blur', 'ao_contact_skips_blur');
    failsNaming(hashMismatches(merged, skipped, 'the skipped blur', 'the merge base'), ['frame 0'], 'deep-gpu --planted ao_contact_skips_blur');
  }, 3_600_000);
});
