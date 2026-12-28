import { describe, expect, it } from 'vitest';
import {
  AC, SAMPLE, TIMEOUT, asset, failsNaming, fmt, mediaMixCall, mixOf, none, once, pcmOf, prebuild, runShow, useTemp,
  type Pcm, type ShowPlanted,
} from './helpers.ts';
import { SHOT_GAP, airDoc, cutoffAt, cutoffFailures, probe, sendAt, sendFailures, sendLevelOf, shotSample, type Point } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const LINEAR_IN_HZ = 'air_cutoff_linear_in_hz';
const FAR: Point = [0, 0, -35];
const NEARER: Point = [0, 0, -21.5];
const FILTERED = 'the voice 35 m from the listener (spawn shots, occurrence 0)';
const SENT = 'the voice 21.5 m from the listener (spawn shots, occurrence 1)';

function airFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of two shots with air at its defaults${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const source = asset(evidence, probe());
  const whole = [{ from: 0, to: 2 * SHOT_GAP * SAMPLE, write: true }];
  const replies = runShow(evidence, (['sent', 'none', 'bus muted'] as const).map((send) => mediaMixCall(airDoc(source.sha, [FAR, NEARER], send), whole)), what, planted);
  const [sent, dry, muted] = replies.map((r, i): Pcm => pcmOf(evidence, mixOf(r, whole, `${what}, mix ${i}`).segments[0]!, `${what}, mix ${i}`));
  const failures = [...cutoffFailures(dry!, shotSample(0), source.samples, FILTERED, what), ...sendFailures(sent!, dry!, shotSample(1), -23, SENT, what)];
  const withBusMuted = sendLevelOf(muted!, dry!, shotSample(1));
  if (!(withBusMuted <= -100)) failures.push(`${what}: ${SENT} is not sent to the bus reverb: with that bus muted its send still reads ${fmt(withBusMuted)} dB`);
  return failures;
}

const ownAir = once(() => airFailures());

describe(`${AC[5]} air at its defaults dulls a far voice and sends it to the reverb bus by its distance`, () => {
  it(`${AC[5]} a voice 35 m from the listener is filtered at 4,242.6 Hz, the −3 dB point of its measured response within 0.1 dB, and a voice at 21.5 m is sent to the reverb bus at −23 dB`, () => {
    expect([cutoffAt(35), sendAt(21.5)].map((x) => Number(x.toFixed(1))), 'halfway from 20,000 Hz to 900 Hz in log frequency, and halfway from −40 dB to −6 dB').toEqual([4242.6, -23]);
    none(ownAir(), 'the far voice\'s cutoff and the nearer voice\'s send are what their distances give');
  }, TIMEOUT);

  it(`${AC[5]} a planted cutoff linear in Hz (${LINEAR_IN_HZ}) filters the voice 35 m away at 10,450 Hz and fails, naming the voice`, () => {
    none(ownAir(), 'air\'s own cutoff and send pass');
    failsNaming(airFailures(LINEAR_IN_HZ), /the voice 35 m from the listener \(spawn shots, occurrence 0\) is not filtered at 4,242\.6 Hz/, `the scenario's planted ${LINEAR_IN_HZ}`);
  }, TIMEOUT);
});
