import { describe, it } from 'vitest';
import { AC, TIMEOUT, asset, failsNaming, mediaMixCall, mixOf, none, once, pcmOf, prebuild, runShow, secs, useTemp, voiceText, type ShowPlanted } from './helpers.ts';
import { BAR_LINE_3, LINE_AT_6S, TRACK_B, TRACK_C, loneEntryFailures, threeTrackFixture, trackNoise } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const STARTS_BOTH = 'ends_starts_both';

function lineFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of tracks A, B and C, the Spawns of B and C each naming A's and one another in ends${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const [a, b, c] = [asset(evidence, trackNoise('a', 12)), asset(evidence, trackNoise('b', 12)), asset(evidence, trackNoise('c', 12))];
  const eightSeconds = [{ from: 0, to: secs(8), write: true }];
  const [reply] = runShow(evidence, [mediaMixCall(threeTrackFixture(a, b, c), eightSeconds)], what, planted);
  const mix = mixOf(reply!, eightSeconds, what);
  const failures: string[] = [];
  const onLine = mix.voices.filter((v) => v.start === LINE_AT_6S);
  if (onLine.length !== 1 || onLine[0]!.spawn !== TRACK_C) failures.push(`${what}: ${BAR_LINE_3}: ${onLine.length} new voices are planned on it, not C's alone: ${onLine.map(voiceText).join('; ') || 'none'}`);
  const ofB = mix.voices.filter((v) => v.spawn === TRACK_B);
  if (ofB.length) failures.push(`${what}: ${BAR_LINE_3}: B's occurrence at 5.2 s is the earlier of the two, yet a voice of B is planned: ${ofB.map(voiceText).join('; ')}`);
  return [...failures, ...loneEntryFailures(pcmOf(evidence, mix.segments[0]!, what), b.samples, c.samples, what)];
}

const ownLine = once(() => lineFailures());

describe(`${AC[11]} Spawns that end one another start one voice a grid line`, () => {
  it(`${AC[11]} occurrences at 5.2 s on B's Spawn and at 5.6 s on C's start only C at 6.0 s`, () => {
    none(ownLine(), 'only the voice of the latest occurrence starts on the line, and it ends A');
  }, TIMEOUT);

  it(`${AC[11]} a planted Spawn that starts both (${STARTS_BOTH}) has two new voices at 6.0 s and fails, naming the line`, () => {
    none(ownLine(), 'the Spawn\'s own line passes');
    failsNaming(lineFailures(STARTS_BOTH), /bar line 3 \(6\.000 s, 4,233,600,000 flicks\): 2 new voices are planned on it/, `the scenario's planted ${STARTS_BOTH}`);
  }, TIMEOUT);
});
