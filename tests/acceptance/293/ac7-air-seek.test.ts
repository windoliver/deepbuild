import { describe, it } from 'vitest';
import {
  AC, RATE, TIMEOUT, asset, failsNaming, firstSampleThatDiffers, fmt, inBlock, mediaMixCall, mixOf, none, once, pcmOf, prebuild, runShow, secs, useTemp,
  type ShowPlanted,
} from './helpers.ts';
import { MOVE_SPAN, brightnessAt, engine, movingDoc } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const RESTARTS = 'air_filter_restarts_at_seek';
const SEEK = secs(1.3);
const NEAR_WINDOW: [number, number] = [0.05 * RATE, 0.15 * RATE];
const FAR_WINDOW: [number, number] = [1.85 * RATE, 1.95 * RATE];

function movingFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of an Emitter with air whose item moves from 10 m to 60 m over 2 s${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const source = asset(evidence, engine());
  const doc = movingDoc(source.sha);
  const played = [{ from: 0, to: MOVE_SPAN, write: true }, { from: SEEK, to: MOVE_SPAN, write: true }];
  const cold = [{ from: SEEK, to: MOVE_SPAN, write: true }];
  const [playedReply, coldReply] = runShow(evidence, [mediaMixCall(doc, played), mediaMixCall(doc, cold)], what, planted);
  const [straight, back] = mixOf(playedReply!, played, `${what}, played straight then seeked back to 1.3 s`).segments;
  const [fresh] = mixOf(coldReply!, cold, `${what}, seeked to 1.3 s from nothing`).segments;
  const pcm = pcmOf(evidence, straight!, `${what}: the straight play`);
  const failures: string[] = [];
  const [near, far] = [brightnessAt(pcm, ...NEAR_WINDOW), brightnessAt(pcm, ...FAR_WINDOW)];
  if (!(near - far >= 20)) failures.push(`${what}: the voice doesn't grow duller as it moves away: its 6,000 Hz tone against its 300 Hz tone reads ${fmt(near)} dB at 12.5 m and ${fmt(far)} dB at 57.5 m, not 20 dB lower`);
  for (const [seeked, how] of [[back!, 'seeked back to 1.3 s then played'], [fresh!, 'seeked to 1.3 s with nothing played before, then played']] as const) {
    const at = firstSampleThatDiffers(pcm, seeked, pcmOf(evidence, seeked, `${what}: ${how}`));
    if (at !== null) failures.push(`${what}: ${how}, the PCM is not the straight play's bit for bit: it differs first at ${inBlock(at)}; the seek's first sample is ${inBlock(seeked.first)}`);
  }
  return failures;
}

const ownSeeks = once(() => movingFailures());

describe(`${AC[7]} a moving voice's filter is carried across a seek`, () => {
  it(`${AC[7]} a voice that moves from 10 m to 60 m over 2 s grows duller, and seeked to 1.3 s and played it equals playing straight bit for bit`, () => {
    none(ownSeeks(), 'the voice is filtered by its distance as it moves, and each seek to 1.3 s gives the straight play\'s samples');
  }, TIMEOUT);

  it(`${AC[7]} a planted filter that restarts its state at the seek (${RESTARTS}) differs and fails, naming the first block`, () => {
    none(ownSeeks(), 'the filter\'s own seeks pass');
    failsNaming(movingFailures(RESTARTS), /it differs first at sample 624\d\d \(1\.30\d\d s\), in block 487 /, `the scenario's planted ${RESTARTS}`);
  }, TIMEOUT);
});
