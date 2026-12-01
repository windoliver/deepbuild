import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, asset, failsNaming, flicks, mediaMixCall, mixOf, none, once, pcmOf, prebuild, putEvidence, runShow, secs, sOf, useTemp, voiceText,
  type ShowPlanted,
} from './helpers.ts';
import { CUE_STEP, cue } from './programs.ts';
import { CUE_T, DRIFT_OCCURRENCES, STING, barLine, cueDoc, driftDoc, startFailures, stingTone } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const AT_OCCURRENCE = 'spawn_starts_at_occurrence';
const ROUNDED_LENGTHS = 'quantize_adds_rounded_lengths';
const BAR_LINE_4_AT_140 = 4_838_400_000;
const BAR_LINE_1000_AT_124 = 1_365_677_419_354;
const BAR_LINE_1001_AT_124 = 1_367_043_096_774;
const THE_OCCURRENCE = `the occurrence at step ${CUE_STEP} (${flicks(CUE_T)} flicks, ${sOf(CUE_T)})`;

function barLineFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of a Spawn with quantize {tempo: 140, grid: bar} on ${THE_OCCURRENCE}${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const program = putEvidence(evidence, cue().bytes);
  const sound = asset(evidence, stingTone());
  const eightSeconds = [{ from: 0, to: secs(8), write: true }];
  const [reply] = runShow(evidence, [mediaMixCall(cueDoc(program, sound.sha), eightSeconds)], what, planted);
  const mix = mixOf(reply!, eightSeconds, what);
  const failures: string[] = [];
  const planned = mix.voices.map((v) => `${v.spawn} occurrence ${v.occurrence} start ${v.start}`);
  if (planned.length !== 1 || planned[0] !== `${STING} occurrence 0 start ${BAR_LINE_4_AT_140}`) failures.push(`${what}: ${THE_OCCURRENCE}: its voice is planned as ${mix.voices.map(voiceText).join('; ') || 'none'}, not from bar line 4, ${flicks(BAR_LINE_4_AT_140)} flicks (${sOf(BAR_LINE_4_AT_140)})`);
  return [...failures, ...startFailures(pcmOf(evidence, mix.segments[0]!, what), BAR_LINE_4_AT_140, sound.samples, THE_OCCURRENCE, what)];
}

function driftFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of a Spawn with quantize {tempo: 124, grid: bar}${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const sound = asset(evidence, stingTone());
  const lines = [{ n: 1000, at: BAR_LINE_1000_AT_124, occurrence: 'one flick after line 999' }, { n: 1001, at: BAR_LINE_1001_AT_124, occurrence: 'on line 1,001' }];
  const around = lines.map((l) => ({ from: l.at - secs(0.25), to: l.at + secs(0.25), write: true }));
  const [reply] = runShow(evidence, [mediaMixCall(driftDoc(sound.sha), around)], what, planted);
  const mix = mixOf(reply!, around, what);
  const failures: string[] = [];
  lines.forEach((l, i) => {
    const named = `bar line ${l.n.toLocaleString('en-US')}, at ${flicks(l.at)} flicks, for the occurrence ${l.occurrence} (${flicks(DRIFT_OCCURRENCES[i]!)} flicks)`;
    const v = mix.voices.find((x) => x.spawn === STING && x.occurrence === i);
    if (!v) failures.push(`${what}: ${named}: no voice is planned for it: ${mix.voices.map(voiceText).join('; ') || 'none'}`);
    else if (v.start !== l.at) failures.push(`${what}: ${named}: its voice starts at ${flicks(v.start)} flicks, ${flicks(Math.abs(v.start - l.at))} flicks ${v.start < l.at ? 'early' : 'late'}`);
    failures.push(...startFailures(pcmOf(evidence, mix.segments[i]!, what), l.at, sound.samples, named, what));
  });
  return failures;
}

const ownBarLine = once(() => barLineFailures());
const ownDrift = once(() => driftFailures());

describe(`${AC[4]} a quantized Spawn starts on the first line of its tempo grid at or after its occurrence, and the lines never drift`, () => {
  it(`${AC[4]} at 140 beats a minute a Spawn on the bar starts its strip at bar line 4, 4,838,400,000 flicks (6.857 s), for an occurrence at step 400 of a 60 Hz item (6.667 s)`, () => {
    expect([CUE_T, barLine(140, 3), barLine(140, 4)], 'step 400 lies between bar lines 3 and 4 at 140 beats a minute').toEqual([4_704_000_000, 3_628_800_000, BAR_LINE_4_AT_140]);
    none(ownBarLine(), 'the voice starts on bar line 4, to the sample, and not before');
  }, TIMEOUT);

  it(`${AC[4]} at 124 beats a minute bar line 1,000 sits at 1,365,677,419,354 flicks, and an occurrence on a line starts on it`, () => {
    expect([barLine(124, 1000), barLine(124, 1001)], 'line n is ⌊n × 240 × 705,600,000 ÷ 124⌋ flicks').toEqual([BAR_LINE_1000_AT_124, BAR_LINE_1001_AT_124]);
    none(ownDrift(), 'each voice starts on its line, computed from the line\'s number');
  }, TIMEOUT);

  it(`${AC[4]} a planted Spawn that starts at the occurrence (${AT_OCCURRENCE}) fails, naming it`, () => {
    none(ownBarLine(), 'the Spawn\'s own start passes');
    failsNaming(barLineFailures(AT_OCCURRENCE), /the occurrence at step 400 \(4,704,000,000 flicks, 6\.667 s\): its voice sounds from sample 320000/, `the scenario's planted ${AT_OCCURRENCE}`);
  }, TIMEOUT);

  it(`${AC[4]} a planted grid that adds a rounded bar length 1,000 times (${ROUNDED_LENGTHS}) sits 354 flicks early and fails, naming the line`, () => {
    none(ownDrift(), 'the grid\'s own lines pass');
    none(barLineFailures(ROUNDED_LENGTHS), 'at 140 beats a minute a bar is a whole number of flicks, so the planted grid still starts on bar line 4');
    failsNaming(driftFailures(ROUNDED_LENGTHS), /bar line 1,000, at 1,365,677,419,354 flicks, .*: its voice starts at 1,365,677,419,000 flicks, 354 flicks early/, `the scenario's planted ${ROUNDED_LENGTHS}`);
  }, TIMEOUT);
});
