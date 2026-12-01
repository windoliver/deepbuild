import { describe, it } from 'vitest';
import {
  AC, SAMPLE, TIMEOUT, asset, failsNaming, firstSampleThatDiffers, inBlock, mediaMixCall, mixOf, none, once, pcmOf, prebuild, putEvidence, runShow, useTemp,
  type ShowPlanted,
} from './helpers.ts';
import { sequencer } from './programs.ts';
import { BAR_5, EIGHT_BARS, noteFlick, noteName, noteSoundFailures, noteSoundingAt, noteTone, sequencerDoc } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const LIVE_CLOCK = 'spawn_offsets_from_live_clock';
const INSIDE_NOTE_66 = noteFlick(66) + 1_000 * SAMPLE;

function seekFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of the sequencer${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const program = putEvidence(evidence, sequencer().bytes);
  const sound = asset(evidence, noteTone());
  const doc = sequencerDoc(program, sound.sha);
  const played = [{ from: 0, to: EIGHT_BARS, write: true }, { from: BAR_5, to: EIGHT_BARS, write: true }];
  const cold = [{ from: INSIDE_NOTE_66, to: EIGHT_BARS, write: true }];
  const [playedReply, coldReply] = runShow(evidence, [mediaMixCall(doc, played), mediaMixCall(doc, cold)], what, planted);
  const [straight, back] = mixOf(playedReply!, played, `${what}, played straight then seeked back to bar 5`).segments;
  const [inside] = mixOf(coldReply!, cold, `${what}, seeked into bar 5 from nothing`).segments;
  const pcm = pcmOf(evidence, straight!, `${what}: the straight play`);
  const failures = noteSoundFailures(pcm, sound.samples, `${what}: the straight play`);
  for (const [seeked, how] of [[back!, 'seeked back to bar 5\'s line, 4,838,400,000 flicks, then played'], [inside!, 'seeked 1,000 samples into note 66, in bar 5, with nothing played before, then played']] as const) {
    const at = firstSampleThatDiffers(pcm, seeked, pcmOf(evidence, seeked, `${what}: ${how}`));
    if (at !== null) failures.push(`${what}: ${how}, the PCM is not the straight play's bit for bit: it differs first at ${inBlock(at)}, where the voice of ${noteName(noteSoundingAt(at))} sounds, the first voice that differs after the seek to sample ${seeked.first}`);
  }
  return failures;
}

const ownSeeks = once(() => seekFailures());

describe(`${AC[3]} the sequencer seeked into bar 5 sounds as it does played straight`, () => {
  it(`${AC[3]} played straight, seeked back to bar 5's line and seeked into bar 5 from nothing, the PCM from the seek on is the same bit for bit`, () => {
    none(ownSeeks(), 'each seek into bar 5 gives the straight play\'s samples from there to the end of bar 8');
  }, TIMEOUT);

  it(`${AC[3]} a planted Spawn that reads offsets from the live step clock (${LIVE_CLOCK}) differs after the seek and fails, naming the first voice`, () => {
    none(ownSeeks(), 'the Spawn\'s own seeks pass');
    failsNaming(seekFailures(LIVE_CLOCK), /seeked back to bar 5's line.*the voice of note 64 \(line 64 at 4,838,400,000 flicks, in step 411\)/, `the scenario's planted ${LIVE_CLOCK}`);
  }, TIMEOUT);
});
