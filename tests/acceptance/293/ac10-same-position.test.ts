import { describe, it } from 'vitest';
import { AC, RATE, TIMEOUT, asset, failsNaming, flicks, mediaMixCall, mixOf, none, once, pcmOf, prebuild, runShow, secs, useTemp, voiceText, type ShowPlanted } from './helpers.ts';
import { LEFT, RIGHT, SECOND_VOICE_A, TRACK_A, TRACK_B, VOICE_B, entryFailures, goneFailures, samePositionFixture, trackNoise } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const ENTERS_AT_ZERO = 'enter_same_position_at_zero';

function samePositionFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of two 60 s tracks whose Spawns name one another in ends with enter: same_position${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const [a, b] = [asset(evidence, trackNoise('a', 60)), asset(evidence, trackNoise('b', 60))];
  const spans = [{ from: 0, to: secs(7), write: true }, { from: secs(37.5), to: secs(39), write: true }];
  const [reply] = runShow(evidence, [mediaMixCall(samePositionFixture(a, b), spans)], what, planted);
  const mix = mixOf(reply!, spans, what);
  const [first, later] = mix.segments.map((g, i) => pcmOf(evidence, g, `${what}, segment ${i}`));
  const failures: string[] = [];
  for (const [named, spawn, occurrence, start] of [[VOICE_B, TRACK_B, 1, secs(6)], [SECOND_VOICE_A, TRACK_A, 2, secs(38)]] as const) {
    if (!mix.voices.some((v) => v.spawn === spawn && v.occurrence === occurrence && v.start === start)) failures.push(`${what}: ${named} is not planned from its bar line, ${flicks(start)} flicks: ${mix.voices.map(voiceText).join('; ')}`);
  }
  return [
    ...failures,
    ...entryFailures(first!, RIGHT, 6 * RATE, b.samples, VOICE_B, what),
    ...entryFailures(later!, LEFT, 38 * RATE, a.samples, SECOND_VOICE_A, what),
    ...goneFailures(later!, RIGHT, 38.5, 39, `${VOICE_B}, which A's Spawn names in ends and whose fade started on the bar line at 38 s,`, what),
  ];
}

const ownEntries = once(() => samePositionFailures());

describe(`${AC[10]} under enter: same_position a new track enters where the ending one has reached`, () => {
  it(`${AC[10]} with two 60 s strips B's first sample at 6.0 s is its strip's sample at 6.0 s, and A, changing back on the bar line at 38 s from an occurrence at 37.2 s, enters at 38.0 s of its strip`, () => {
    none(ownEntries(), 'each new voice enters on its bar line at the strip time the ending voice has reached');
  }, TIMEOUT);

  it(`${AC[10]} a planted Spawn that enters at 0 (${ENTERS_AT_ZERO}) fails, naming the voice`, () => {
    none(ownEntries(), 'the Spawn\'s own entries pass');
    failsNaming(samePositionFailures(ENTERS_AT_ZERO), /the voice of track B \(spawn b, occurrence 1\) doesn't enter at 6\.0 s of its strip/, `the scenario's planted ${ENTERS_AT_ZERO}`);
  }, TIMEOUT);
});
