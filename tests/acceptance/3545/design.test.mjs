import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ID, REPO } from './helpers.mjs';

const HEADING = '## Numbers version 0 has to hold';
const THIRTY = /\b30 days\b|\b30-day\b|\bthirty days\b/i;
const YEAR = /\b12 months\b|\btwelve months\b|\b12-month\b|\ba year\b|\bone year\b|\b365 days\b/i;
const SIZE = /\d[\d.,]*\s*(?:GB|MB|TB)\b/;

function rows() {
  const text = readFileSync(join(REPO, 'docs', 'technical-design.md'), 'utf8');
  const at = text.indexOf(`\n${HEADING}\n`);
  assert.ok(at >= 0, `docs/technical-design.md has no section ${HEADING}`);
  const rest = text.slice(at + HEADING.length + 2);
  const end = rest.search(/^## /m);
  return (end >= 0 ? rest.slice(0, end) : rest).split('\n').filter((line) => /^\|/.test(line) && !/^\|[\s:|-]+\|$/.test(line));
}
const cells = (line) => line.split('|').slice(1, -1).map((cell) => cell.trim());

test(`${ID.design} AC5: each row of Numbers version 0 has to hold that names 30 days of history also states twelve months, and the record's size row says what a year of heavy months holds`, () => {
  const table = rows();
  const named = table.filter((line) => THIRTY.test(line));
  assert.ok(named.length, `no row of ${HEADING} names 30 days of history`);
  const missing = named.filter((line) => !YEAR.test(cells(line).slice(1).join(' | '))).map((line) => `  ${cells(line)[0]}: ${cells(line)[1]}`);
  assert.deepEqual(missing, [], `rows of ${HEADING} that name 30 days of history and state nothing for twelve months:\n${missing.join('\n')}`);
  const size = table.filter((line) => /^record size$/i.test(cells(line)[0] ?? ''));
  assert.equal(size.length, 1, `${HEADING} has ${size.length} rows named Record size, not one`);
  const said = cells(size[0]).slice(1).join(' | ').split(/(?<=[.;])\s+/).filter((sentence) => YEAR.test(sentence) && SIZE.test(sentence));
  assert.ok(said.length, `the Record size row of ${HEADING} says no size for a year of heavy months: ${cells(size[0])[1]}`);
});
