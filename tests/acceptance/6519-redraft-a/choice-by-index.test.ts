import { describe, expect, it } from 'vitest';
import { STEP, TIMEOUT, brief, readEntries, rowsOf, stepOf, useDeepShow, useScratch, yardDocument, type JsonObject, type JsonValue, type Loaded } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

const CONTROL = 'wind';
const INPUT = 'gust';
const OPTIONS = ['calm', 'breezy', 'gale'];

const windDocument = (): JsonObject => yardDocument(
  { [CONTROL]: { kind: 'choice', class: 'document', label: 'Wind', role: 'radiogroup', options: OPTIONS, default: 'calm' } },
  'breeze', INPUT,
  { kind: 'set', targets: ['breeze'], path: 'strength', value: 0, on: { control: CONTROL, each: 'change' }, data: { value: CONTROL } },
);

const STAMP = 30;
const oneStep = (values: JsonValue[]): Loaded[] => values.map((value, i) => ({ t: STAMP * STEP - (values.length - i) * 1000, control: CONTROL, value }));

function answerOf(reply: JsonObject): JsonObject {
  return { stamped: reply['stamped'] ?? null, inputs: reply['inputs'] ?? null, read_by: reply['read_by'] ?? null, changed: reply['changed'] ?? null, dropped: reply['dropped'] ?? null, why: reply['why'] ?? null };
}

function secondEntryRead(values: JsonValue[], what: string): JsonObject {
  const entries = oneStep(values);
  expect(entries.map((e) => stepOf(e.t)), `${what}: every entry is stamped at step ${STAMP}`).toEqual(entries.map(() => STAMP));
  return readEntries(bin(), scratch(), windDocument(), entries, [{ step: STAMP, seq: 1 }], what)[0]!;
}

describe('#6519.e3d0d095: a choice written by name then by the index of the same option reads the second as no change', () => {
  it('#6519.e3d0d095 the entry written by index after the same option by name derives no row of the change-only input and answers as the track written by name twice', () => {
    const byIndex = secondEntryRead(['breezy', OPTIONS.indexOf('breezy'), 'gale'], 'breezy by name, then by index, then gale');
    const byName = secondEntryRead(['breezy', 'breezy', 'gale'], 'breezy by name twice, then gale');
    expect(rowsOf(byName, INPUT), `the track written by name twice derives no ${INPUT} row from its second entry: ${brief(byName['inputs'], 600)}`).toEqual([]);
    expect(rowsOf(byIndex, INPUT), `the entry {step ${STAMP}, seq 1} written by index reads as a change: it derives a row of the change-only input ${INPUT}: ${brief(byIndex['inputs'], 600)}`).toEqual([]);
    expect(answerOf(byIndex), `the entry {step ${STAMP}, seq 1} written by index answers as the one written by name`).toEqual(answerOf(byName));
  }, TIMEOUT);
});
