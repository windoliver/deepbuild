import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, asset, failsNaming, firstSampleThatDiffers, fmt, inBlock, mediaMixCall, mixOf, none, once, pcmOf, prebuild, runShow, secs, useTemp,
  type ShowPlanted,
} from './helpers.ts';
import { fadeOfA, firstFixture, trackNoise } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const NEW_VOICE_ONLY = 'seek_restores_only_new_voice';
const SEEK = secs(6.2);

function fadeSeekFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of the first fixture${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const [a, b] = [asset(evidence, trackNoise('a', 12)), asset(evidence, trackNoise('b', 12))];
  const doc = firstFixture(a, b);
  const played = [{ from: 0, to: secs(8), write: true }, { from: SEEK, to: secs(8), write: true }];
  const cold = [{ from: SEEK, to: secs(8), write: true }];
  const [playedReply, coldReply] = runShow(evidence, [mediaMixCall(doc, played), mediaMixCall(doc, cold)], what, planted);
  const [straight, back] = mixOf(playedReply!, played, `${what}, played straight then seeked back to 6.2 s`).segments;
  const [fresh] = mixOf(coldReply!, cold, `${what}, seeked to 6.2 s from nothing`).segments;
  const pcm = pcmOf(evidence, straight!, `${what}: the straight play`);
  const failures: string[] = [];
  const fading = fadeOfA(pcm, a.samples, 6.2);
  if (!(fading < -0.5 && fading > -6)) failures.push(`${what}: the seek to 6.2 s is not into A's fade: played straight, A's gain there reads ${fmt(fading)} dB of its gain at 3 s, not between −0.5 dB and −6 dB`);
  for (const [seeked, how] of [[back!, 'seeked back to 6.2 s then played'], [fresh!, 'seeked to 6.2 s with nothing played before, then played']] as const) {
    const first = firstSampleThatDiffers(pcm, seeked, pcmOf(evidence, seeked, `${what}: ${how}`));
    if (first !== null) failures.push(`${what}: ${how}, the PCM is not the straight play's bit for bit: it differs first at ${inBlock(first)}; the seek's first sample is ${inBlock(seeked.first)}`);
  }
  return failures;
}

const ownSeeks = once(() => fadeSeekFailures());

describe(`${AC[12]} a seek into a fade reads the same starts, ends and gains`, () => {
  it(`${AC[12]} the first fixture played from a seek to 6.2 s, inside A's fade, equals the same span of a straight play bit for bit`, () => {
    none(ownSeeks(), 'each seek to 6.2 s gives the straight play\'s samples, A\'s fade with them');
  }, TIMEOUT);

  it(`${AC[12]} a planted planner that restores only the new voice (${NEW_VOICE_ONLY}) drops A's fade, differs and fails, naming the first block`, () => {
    none(ownSeeks(), 'the planner\'s own seeks pass');
    failsNaming(fadeSeekFailures(NEW_VOICE_ONLY), /it differs first at sample 297600 \(6\.2000 s\), in block 2325 /, `the scenario's planted ${NEW_VOICE_ONLY}`);
  }, TIMEOUT);
});
