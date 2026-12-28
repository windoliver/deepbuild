import { describe, it } from 'vitest';
import { AC, TIMEOUT, asset, failsNaming, flicks, mediaMixCall, mixOf, none, once, pcmOf, prebuild, runShow, secs, useTemp, voiceText, type ShowPlanted } from './helpers.ts';
import { FADE_ENDS, LINE_AT_6S, TRACK_A, TRACK_B, VOICE_A, VOICE_B, firstFixture, handoverFailures, trackNoise } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const NEVER_ENDS = 'ends_never_ends';
const FADES_EARLY = 'ends_fade_from_occurrence';

function musicFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of the first fixture, B's Spawn quantized on the bar at 120 beats a minute with ends naming A's${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const [a, b] = [asset(evidence, trackNoise('a', 12)), asset(evidence, trackNoise('b', 12))];
  const eightSeconds = [{ from: 0, to: secs(8), write: true }];
  const [reply] = runShow(evidence, [mediaMixCall(firstFixture(a, b), eightSeconds)], what, planted);
  const mix = mixOf(reply!, eightSeconds, what);
  const failures = handoverFailures(pcmOf(evidence, mix.segments[0]!, what), a.samples, b.samples, what);
  const startOfB = mix.voices.filter((v) => v.spawn === TRACK_B).map((v) => v.start);
  if (startOfB.length !== 1 || startOfB[0] !== LINE_AT_6S) failures.push(`${what}: ${VOICE_B} is planned from ${startOfB.map(flicks).join(', ') || 'nowhere'} flicks, not from bar line 3, 4,233,600,000 flicks (6.0 s): ${mix.voices.map(voiceText).join('; ')}`);
  const endOfA = mix.voices.filter((v) => v.spawn === TRACK_A).map((v) => v.end);
  if (endOfA.length !== 1 || endOfA[0] !== FADE_ENDS) failures.push(`${what}: ${VOICE_A} is planned to end at ${endOfA.map(flicks).join(', ') || 'no'} flicks, not at 4,586,400,000 flicks (6.5 s): ${mix.voices.map(voiceText).join('; ')}`);
  return failures;
}

const ownHandover = once(() => musicFailures());

describe(`${AC[9]} a new track on the bar ends the old one over a beat`, () => {
  it(`${AC[9]} at 120 beats a minute an occurrence at 5.2 s starts B at 4,233,600,000 flicks (6.0 s); A's gain reads −3.01 dB within 0.05 dB at 6.25 s, and A is gone from 4,586,400,000 flicks (6.5 s)`, () => {
    none(ownHandover(), 'B starts on bar line 3, and A fades from that line over one beat by the equal-power curve, then ends');
  }, TIMEOUT);

  it(`${AC[9]} a planted Spawn that never ends A (${NEVER_ENDS}) still sounds A at 7 s and fails, naming the voice`, () => {
    none(ownHandover(), 'the Spawn\'s own ends passes');
    failsNaming(musicFailures(NEVER_ENDS), /the voice of track A \(spawn a, occurrence 0\) still sounds at 7\.000 s/, `the scenario's planted ${NEVER_ENDS}`);
  }, TIMEOUT);

  it(`${AC[9]} a planted Spawn that starts the fade at the occurrence (${FADES_EARLY}) is already fading at 5.5 s and fails, naming the sample`, () => {
    none(ownHandover(), 'the Spawn\'s own ends passes');
    failsNaming(musicFailures(FADES_EARLY), /sample 264000 \(5\.5000 s\): A is already fading/, `the scenario's planted ${FADES_EARLY}`);
  }, TIMEOUT);
});
