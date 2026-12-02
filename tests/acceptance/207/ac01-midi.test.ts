import { describe, expect, it } from 'vitest';
import { DOC, RATES, Script, TIMEOUT, criterion, first, logicOf, names, none, obj, on, prebuild, presented, runShow, scenario, show, suiteOf, trackOf, useTemp, type JsonObject } from './helpers.ts';
import { MIDI_WRITES, NOTE_COUNT, VELOCITY_SUM, deviceControl, fallbackSlider, midiProgram, midiRecording, midiValue, piece } from './fixtures.ts';

const CRITERION = "A fixture piece whose logic counts MIDI note-on entries and sums their velocities, fed a recorded file of 200 notes whose velocities sum to 15,873 through a virtual port, reads 200 and 15,873; the same recording played into a replica at 30, 60 and 120 fps gives one input track hash; and a planted backend that stamps each note at the frame it arrives in gives different hashes at 30 and 120 fps and fails the midi@1 part of the input suite, naming the class";
const AC = criterion(1, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(1);
const CLASS = 'midi@1';
const PLANTED = 'input_midi_stamps_at_arrival_frame';
const STEPS = 15 * 60;
const recording = midiRecording();
const fixture = (): JsonObject[] => recording.map((m) => ({ t: m.t, value: midiValue(m) }));
const suiteCall = (): JsonObject => ({ call: 'seam_suite', seam: 'input', class: CLASS, fixture: fixture() });

describe(`${AC} MIDI through a virtual port, its replica and a planted backend`, () => {
  it(`${AC} a fixture piece whose logic counts MIDI note-on entries and sums their velocities, fed a recorded file of 200 notes whose velocities sum to 15,873 through a virtual port, reads 200 and 15,873`, () => {
    const ons = recording.filter((m) => (m.status & 0xf0) === 0x90 && m.data2 > 0);
    expect([ons.length, ons.reduce((a, m) => a + m.data2, 0), ons.every((m) => m.data2 <= 127)], 'the recording holds 200 note-ons whose velocities, each at most 127, sum to 15,873').toEqual([NOTE_COUNT, VELOCITY_SUM, true]);
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, piece(evidence, { title: 'MIDI notes', controls: { notes: deviceControl(CLASS), level: fallbackSlider('Velocity') }, rules: { id: 'rules', program: midiProgram(), reads: ['notes'], writes: MIDI_WRITES } }));
    for (const m of recording) s.device(CLASS, midiValue(m), m.t);
    const track = s.track(D);
    const logic = s.logic(D, STEPS);
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), 'the MIDI piece fed the recording');
    presented(r[shown]!, 'the MIDI piece');
    const held = on(trackOf(r[track]!, 'the MIDI piece\'s track'), 'notes');
    const failures: string[] = [];
    if (held.length !== recording.length) failures.push(`the notes control holds ${held.length} entries, want one per message of the recording, ${recording.length}`);
    held.forEach((e, i) => {
      const want = recording[i] ? midiValue(recording[i]) : null;
      if (JSON.stringify(e.value) !== JSON.stringify(want)) failures.push(`entry ${i} of notes is ${show(e.value)}, want the recorded message ${show(want)}`);
      if (e.writer !== 'you' || e.serial === null || e.serial <= 0) failures.push(`entry ${i} of notes is not yours with a gesture serial: writer ${e.writer}, serial ${String(e.serial)}`);
    });
    none(failures.slice(0, 12), 'the recording on the input track');
    const steps = logicOf(r[logic]!, 'the MIDI piece\'s logic');
    const last = STEPS - 1;
    expect([first(steps, last, 'rules.notes'), first(steps, last, 'rules.velocity')], `the logic's count of note-ons and its sum of their velocities at step ${last}`).toEqual([NOTE_COUNT, VELOCITY_SUM]);
  }, TIMEOUT);

  it(`${AC} the same recording played into a replica at 30, 60 and 120 fps gives one input track hash`, () => {
    const [reply] = runShow({ evidence: temp(), calls: [suiteCall()] }, `the input suite's ${CLASS} part on the recording`);
    const suite = suiteOf(reply!, `the ${CLASS} part`);
    const failures: string[] = [];
    for (const rate of RATES) if (suite.tracks[rate]!.entries !== recording.length) failures.push(`at ${rate} fps the replica's track holds ${suite.tracks[rate]!.entries} entries, want ${recording.length}`);
    const hashes = new Set(RATES.map((rate) => suite.tracks[rate]!.hash));
    if (hashes.size !== 1) failures.push(`the replica's track hashes at 30, 60 and 120 fps are ${RATES.map((rate) => suite.tracks[rate]!.hash).join(', ')}, want one`);
    if (suite.status !== 'PASS') failures.push(`the ${CLASS} part is ${suite.status}: ${show(suite.failures)}`);
    none(failures, 'the recording in the replica');
  }, TIMEOUT);

  it(`${AC} a planted backend that stamps each note at the frame it arrives in gives different hashes at 30 and 120 fps and fails the midi@1 part of the input suite, naming the class`, () => {
    const [reply] = runShow({ evidence: temp(), calls: [suiteCall()] }, `the input suite's ${CLASS} part on the planted ${PLANTED}`, PLANTED);
    const suite = suiteOf(reply!, `the ${CLASS} part on ${PLANTED}`);
    expect(suite.tracks['30']!.entries, `the planted backend still writes every message at 30 fps`).toBe(recording.length);
    expect(suite.tracks['30']!.hash, 'the planted backend gives different track hashes at 30 and 120 fps').not.toBe(suite.tracks['120']!.hash);
    expect(suite.status, `the ${CLASS} part fails on the planted backend: ${show(suite.raw, 800)}`).toBe('FAIL');
    expect(suite.failures.some((f) => names(f, CLASS)), `a failure names the class ${CLASS}: ${show(suite.failures)}`).toBe(true);
    expect(obj(reply, 'the reply')['part'], `the failing part is ${CLASS}'s`).toBe(CLASS);
  }, TIMEOUT);
});
