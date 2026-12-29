import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MERGE_BASE_SKILL, RUN_MS, detailGaps, fieldNamesByKind, linesOf, missingBaseFields, useKindReadings } from './helpers.ts';

const C3 = '#3829.7973d6f1';
const C5 = '#3829.15ba35fd';
const read = useKindReadings();

describe(`${C3} one deep_kinds call gives each listed kind's fields`, () => {
  // deadline: the readings are made in the hook before the test, so reading them takes seconds
  it(`${C3} ${C5} for every kind the canvas skill lists, one deep_kinds call returns the fields the core's dump gives it, each with the dump's name, type, unit, range and default`, () => {
    const { listed, dumped, answers } = read();
    expect(listed.length, "the canvas skill's Kinds section lists kinds the core's dump holds").toBeGreaterThan(0);
    const gaps = listed.flatMap((kind) => detailGaps(kind, dumped.get(kind) ?? [], linesOf(answers.get(kind))));
    expect(gaps, "each listed kind's deep_kinds fields against the core's dump").toEqual([]);
  }, RUN_MS);

  // deadline: the readings are made in the hook before the test, so reading them takes seconds
  it(`${C3} for every kind the canvas skill lists, every field the merge base's skill lists for it is among the fields one deep_kinds call returns, by name`, () => {
    const { listed, answers } = read();
    const base = fieldNamesByKind(readFileSync(MERGE_BASE_SKILL, 'utf8'));
    const checked = listed.filter((kind) => (base.get(kind) ?? []).length > 0);
    expect(checked.length, "the canvas skill lists kinds whose fields the merge base's skill lists").toBeGreaterThan(0);
    const gaps = checked.flatMap((kind) => missingBaseFields(kind, base.get(kind) ?? [], linesOf(answers.get(kind))));
    expect(gaps, "each listed kind's deep_kinds field names against the merge base's skill").toEqual([]);
  }, RUN_MS);
});
