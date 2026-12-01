import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, asset, bakeCall, bakeOf, firstFailureNames, mediaMixCall, mixOf, none, once, pcmOf, prebuild, putEvidence, runLogic, runShow, show, useTemp,
  type LogicPlanted, type ShowPlanted,
} from './helpers.ts';
import { sequencer } from './programs.ts';
import { EIGHT_BARS, SEQ, SEQ_STEPS, noteRowFailures, noteSoundFailures, noteTone, noteVoiceListFailures, sequencerDoc, sequencerPiece } from './fixtures.ts';

prebuild(['deep-logic', 'deep-show']);
const temp = useTemp();

const DROPS_OFFSET = 'occurrences_drop_offset';
const FIRST_NOTE = /note 1 \(line 1 at 75,600,000 flicks, in step 6\)/;

function rowFailures(planted?: LogicPlanted): string[] {
  const what = `the bake of the sequencer, its note kind declared with offset: true${planted ? ` (planted ${planted})` : ''}`;
  const [reply] = runLogic([bakeCall(sequencerPiece(), SEQ_STEPS)], planted);
  const bake = bakeOf(reply!, what);
  return [...bake.traps.map((t) => `${what}: a step trapped: ${show(t, 400)}`), ...noteRowFailures(bake.occurrences[SEQ], what)];
}

function voiceFailures(planted?: ShowPlanted): { listed: string[]; heard: string[] } {
  const what = `media_mix of the sequencer over its 8 bars${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const program = putEvidence(evidence, sequencer().bytes);
  const sound = asset(evidence, noteTone());
  const eightBars = [{ from: 0, to: EIGHT_BARS, write: true }];
  const [reply] = runShow(evidence, [mediaMixCall(sequencerDoc(program, sound.sha), eightBars)], what, planted);
  const mix = mixOf(reply!, eightBars, what);
  return { listed: noteVoiceListFailures(mix.voices, what), heard: noteSoundFailures(pcmOf(evidence, mix.segments[0]!, what), sound.samples, what) };
}

const ownRows = once(() => rowFailures());
const ownVoices = once(() => voiceFailures());

describe(`${AC[1]} a 60 Hz sequencer's sixteenths at 140 beats a minute fall on their lines, not on its steps`, () => {
  it(`${AC[1]} the note kind with offset holds 128 rows over 8 bars, row n at the step holding line n with the line's offset, its flick n × 75,600,000 exactly`, () => {
    none(ownRows(), 'every row sits at its step with its line\'s offset, and its flick is its line');
  }, TIMEOUT);

  it(`${AC[1]} a Spawn on the list starts each of the 128 voices on the first sample at or after its row's flick`, () => {
    const voices = ownVoices();
    none(voices.listed, 'the Spawn plans one voice a row, at the row\'s flick');
    none(voices.heard, 'each voice sounds from the first sample at or after its row\'s flick, with silence before it');
  }, TIMEOUT);

  it(`${AC[1]} a planted logic module that drops the offset (${DROPS_OFFSET}) puts every row at its step's time and starts every voice there, up to 16.7 ms early, and fails, naming the first note`, () => {
    none(ownRows(), 'the logic module\'s own rows pass');
    firstFailureNames(rowFailures(DROPS_OFFSET), FIRST_NOTE, `deep-logic --planted ${DROPS_OFFSET}: the rows`);
    const clean = ownVoices();
    none([...clean.listed, ...clean.heard], 'the Spawn\'s own voices pass');
    const planted = voiceFailures(DROPS_OFFSET);
    firstFailureNames(planted.listed, FIRST_NOTE, `the scenario's planted ${DROPS_OFFSET}: the voices planned`);
    firstFailureNames(planted.heard, FIRST_NOTE, `the scenario's planted ${DROPS_OFFSET}: the voices heard`);
  }, TIMEOUT);
});
