import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BARE, FILE_MS, TEXT_LINE, TILE, brief, buildShow, described, dumped, entryNamed, listed, naming, registryNamed } from './helper.mjs';

const KEEPS_LINE = 'keeps_generated_kind_line';

function kindLineProblems(bin, planted) {
  const problems = [];
  const kinds = listed(bin, 'kind@1', planted);
  const tile = entryNamed(kinds, TILE);
  if (tile.description !== undefined && tile.description !== null) problems.push(`${TILE}: deep_kinds list gives it the description ${brief(tile.description)}`);
  const text = entryNamed(kinds, 'text@1');
  if (text.description !== TEXT_LINE) problems.push(`text@1: deep_kinds list gives it the description ${brief(text.description)}`);
  const row = registryNamed(dumped(bin, planted).dump, 'kind@1');
  const entries = row?.entries ?? [];
  const inDump = (name) => entries.find((e) => e.name === name);
  if (!inDump(TILE) || described(inDump(TILE))) problems.push(`${TILE}: the dump's kind@1 holds it as ${brief(inDump(TILE))}`);
  if (inDump('text@1')?.description !== TEXT_LINE) problems.push(`text@1: the dump's kind@1 holds it as ${brief(inDump('text@1'))}`);
  const withOne = entries.filter(described).map((e) => e.name);
  if (row?.described !== withOne.length || row?.total !== entries.length || withOne.includes(TILE)) {
    problems.push(`kind@1: the dump counts described ${brief(row?.described)} of ${brief(row?.total)} over ${entries.length} entries, ${withOne.length} with a description${withOne.includes(TILE) ? `, ${TILE} among them` : ''}`);
  }
  return problems;
}

test('#2041 AC5 a new module kind with two params and no description is listed with none and counted missing in kind@1, a listing keeping the per-kind generated line fails naming the kind, and text@1 keeps its hand-written line as a description', { timeout: FILE_MS }, () => {
  const bin = buildShow(BARE);
  assert.deepEqual(kindLineProblems(bin), []);
  const planted = kindLineProblems(bin, KEEPS_LINE);
  assert.ok(naming(planted, TILE).length > 0, `the listing planted ${KEEPS_LINE} meets this test: ${brief(planted, 1200)}`);
});
