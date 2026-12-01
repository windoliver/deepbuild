import { describe, expect, it } from 'vitest';
import { claudeFacts, corpusCheck, factsFolderWhoseStopEntryHasNoRowFor, hasRowFor, namesAsAWord, REFERENCE_STOP_FAILURE_ERRORS, REPO } from './helpers.ts';

describe('AC6: each value the hooks reference lists for a StopFailure\'s error has its row in the facts, and a facts file with a listed value and no row fails the conformance case, naming the value', () => {
  it('AC6: each of the eleven listed values has its row in the stop entry of adapters/claude-code.facts.json, and the corpus check names none of them', () => {
    const stop = claudeFacts().stop;
    const withoutRow = REFERENCE_STOP_FAILURE_ERRORS.filter((value) => !hasRowFor(stop, value));
    expect(withoutRow, `listed values with no row in the facts' stop entry: ${withoutRow.join(', ')}`).toEqual([]);
    const { code, fails } = corpusCheck(`${REPO}adapters`);
    const naming = fails.filter((line) => REFERENCE_STOP_FAILURE_ERRORS.some((value) => namesAsAWord(value)(line)));
    expect({ code, naming }, 'node scripts/corpus.mjs check passes the shipped facts').toEqual({ code: 0, naming: [] });
  }, 120_000);

  it.each(REFERENCE_STOP_FAILURE_ERRORS)('AC6: a facts file whose stop entry has no row for the listed value %s fails node scripts/corpus.mjs check, naming the value', (value) => {
    const { code, fails } = corpusCheck(factsFolderWhoseStopEntryHasNoRowFor(value));
    const naming = fails.filter(namesAsAWord(value));
    expect(
      { failed: code !== 0, namesTheValue: naming.length > 0 },
      `with no row for \`${value}\` the check exits ${code} with ${fails.length} FAIL lines, ${naming.length} naming ${value}: ${fails.join(' | ').slice(0, 2000) || 'none'}`,
    ).toEqual({ failed: true, namesTheValue: true });
  }, 120_000);
});
