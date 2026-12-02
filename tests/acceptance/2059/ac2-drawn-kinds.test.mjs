import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAWN, FILE_MS, brief, buildShow, described, listedKinds, naming, sheetLinesOf, sheetText, startsGenerated } from './helper.mjs';

const TABLE_WITHOUT_MATTE = 'drawn_table_without_matte';
const MATTE = 'matte@1';

function drawnLineProblems(bin, planted) {
  const problems = [];
  const entries = listedKinds(bin, planted);
  const sheet = sheetText(bin, planted);
  for (const name of DRAWN) {
    const found = entries.filter((e) => e.name === name);
    if (found.length !== 1) {
      problems.push(`${name}: deep_kinds list holds ${found.length} entries of that name`);
      continue;
    }
    const entry = found[0];
    if (!described(entry) || startsGenerated(entry.description)) {
      problems.push(`${name}: deep_kinds list gives it the line ${brief(entry.description)}`);
      continue;
    }
    const lines = sheetLinesOf(sheet, name);
    if (lines.length !== 1 || !lines[0].startsWith(`- ${name}: ${entry.description}`)) problems.push(`${name}: the sheet reads ${brief(lines)}, not its line ${brief(entry.description)}`);
  }
  return problems;
}

test('#2059 AC2 each of the 13 drawn kinds with no registry entry carries a written line in deep_kinds list and on its sheet, and a table with no line for matte@1 lists it with none and fails naming it', { timeout: FILE_MS }, () => {
  const bin = buildShow('full');
  assert.deepEqual(drawnLineProblems(bin), []);
  const matte = listedKinds(bin, TABLE_WITHOUT_MATTE).find((e) => e.name === MATTE);
  assert.ok(matte && (matte.description === undefined || matte.description === null), `deep_kinds list planted ${TABLE_WITHOUT_MATTE} gives ${MATTE} ${brief(matte)}`);
  const planted = drawnLineProblems(bin, TABLE_WITHOUT_MATTE);
  assert.ok(naming(planted, MATTE).length > 0, `the listing planted ${TABLE_WITHOUT_MATTE} meets this test: ${brief(planted, 1500)}`);
});
