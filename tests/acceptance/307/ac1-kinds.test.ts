import { describe, expect, it } from 'vitest';
import type { JsonValue } from './fixtures.ts';
import { kindsProblems, type FieldRow } from './judge.ts';
import { AC, TIMEOUT, brief, isObject, kindsCall, none, runShow, useBins, useOut } from './helpers.ts';

const ID = AC[1];
const bin = useBins(['deep-show']);
const out = useOut();
const FIELDS = ['instance@1.cycle', 'instance@1.cycle.phase', 'instance@1.cycle.rate'];

describe(`${ID} deep_kinds lists the cycle fields`, () => {
  it(`${ID} deep_kinds lists instance@1's cycle with its phase and rate, a column or hashed and a column or a range, and their defaults hashed and [1, 1]`, () => {
    const replies = runShow(bin('deep-show'), out(), [], FIELDS.map(kindsCall), `${ID} deep_kinds of ${FIELDS.join(', ')}`);
    expect(replies[0]!['error'], `deep_kinds lists ${FIELDS[0]}, not refuses it: ${brief(replies[0]!['error'], 600)}`).toBeUndefined();
    const rows: FieldRow[] = [];
    for (const reply of replies) {
      const lines: JsonValue[] = Array.isArray(reply['lines']) ? reply['lines'] : [];
      for (const line of lines) {
        const row = typeof line === 'string' ? JSON.parse(line) as JsonValue : line;
        if (isObject(row)) rows.push({ name: row['name'], forms: row['forms'], default: row['default'] });
      }
    }
    none(kindsProblems(rows), `deep_kinds lists ${FIELDS[0]} with its phase and rate`);
  }, TIMEOUT);
});
