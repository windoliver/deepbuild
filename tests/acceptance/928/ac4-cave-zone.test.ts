import { describe, expect, it } from 'vitest';
import { AC, RATE, TIMEOUT, asset, failsNaming, mediaMixCall, mixOf, none, once, prebuildShow, runShow, secs, tone, useTemp, voiceBlocks, type ShowPlanted } from './helpers.ts';
import { CAVE_SECONDS, CAVE_VOICES, caveDoc, caveFailures } from './fixtures.ts';

prebuildShow();
const temp = useTemp();

const LISTENER_POSITION = 'zone_tests_listener_position';

function zoneFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of three voices by the cave zone, the listener outside it${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const whole = [{ from: 0, to: secs(CAVE_SECONDS) }];
  const replies = runShow(evidence, [mediaMixCall(caveDoc(asset(evidence, tone(330, CAVE_SECONDS * RATE, 0.25))), whole)], what, planted);
  return caveFailures(voiceBlocks(mixOf(replies[0]!, whole, what), what), what);
}

const own = once(() => zoneFailures());

describe(`${AC[4]} a cave zone sends a voice whose source lies in it to bus cave, faded over 1 m inside its faces`, () => {
  it(`${AC[4]} the voice 2 m inside sends −6.0 dB, the voice 0.5 m inside −12.0 dB, each within 0.1 dB, and the voice outside sends nothing`, () => {
    expect(Number((-6 + 20 * Math.log10(0.5)).toFixed(1)), 'half the amplitude of −6 dB').toBe(-12);
    expect(CAVE_VOICES.map((v) => v.dB), 'the three voices\' expected sends').toEqual([-6, -12, null]);
    none(own(), 'each voice\'s send to bus cave in every block');
  }, TIMEOUT);

  it(`${AC[4]} a planted zone that tests the listener's position in place of the source's (${LISTENER_POSITION}) sends nothing while the listener stands outside and fails, naming the voice`, () => {
    none(own(), 'the real zone passes');
    failsNaming(zoneFailures(LISTENER_POSITION), /the voice 2 m inside the cave \(spawn steps, occurrence 0\) sends nothing to bus cave/, `the scenario's planted ${LISTENER_POSITION}`);
  }, TIMEOUT);
});
