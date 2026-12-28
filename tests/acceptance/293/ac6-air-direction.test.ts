import { describe, it } from 'vitest';
import {
  AC, SAMPLE, TIMEOUT, asset, mediaMixCall, mixOf, none, once, pcmOf, prebuild, runShow, useTemp,
  type Pcm, type ShowPlanted,
} from './helpers.ts';
import { SHOT_GAP, airDoc, cutoffFailures, probe, sameAirFailures, sendAt, sendFailures, shotSample, type Point } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const DULLS_BEHIND = 'air_dulls_voice_behind';
const AHEAD: Point = [0, 0, -35];
const BEHIND: Point = [0, 0, 35];
const VOICE_AHEAD = 'the voice ahead of the listener (spawn shots, occurrence 0)';
const VOICE_BEHIND = 'the voice behind the listener (spawn shots, occurrence 1)';

function directionFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of a shot 35 m ahead and a shot 35 m behind, with air at its defaults${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const source = asset(evidence, probe());
  const whole = [{ from: 0, to: 2 * SHOT_GAP * SAMPLE, write: true }];
  const replies = runShow(evidence, (['sent', 'none'] as const).map((send) => mediaMixCall(airDoc(source.sha, [AHEAD, BEHIND], send), whole)), what, planted);
  const [sent, dry] = replies.map((r, i): Pcm => pcmOf(evidence, mixOf(r, whole, `${what}, mix ${i}`).segments[0]!, `${what}, mix ${i}`));
  return [
    ...[VOICE_AHEAD, VOICE_BEHIND].flatMap((named, i) => [...cutoffFailures(dry!, shotSample(i), source.samples, named, what), ...sendFailures(sent!, dry!, shotSample(i), sendAt(35), named, what)]),
    ...sameAirFailures(sent!, dry!, source.samples, VOICE_BEHIND, what),
  ];
}

const ownAir = once(() => directionFailures());

describe(`${AC[6]} only distance moves a voice's filter and send`, () => {
  it(`${AC[6]} two voices 35 m from the listener, one ahead and one behind, get the same cutoff and the same send`, () => {
    none(ownAir(), 'the voice behind is filtered and sent as the voice ahead is');
  }, TIMEOUT);

  it(`${AC[6]} a planted air that dulls the voice behind (${DULLS_BEHIND}) fails, naming it`, () => {
    none(ownAir(), 'air\'s own cutoffs and sends pass');
    const failures = directionFailures(DULLS_BEHIND);
    none(failures.filter((f) => !f.includes(VOICE_BEHIND)), `the scenario's planted ${DULLS_BEHIND} fails no voice but the one behind`);
    none(failures.length ? [] : [`the scenario's planted ${DULLS_BEHIND} passed: no failure names ${VOICE_BEHIND}`], 'the check fails the planted air');
  }, TIMEOUT);
});
