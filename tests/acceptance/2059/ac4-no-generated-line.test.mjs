import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FILE_MS, brief, buildShow, described, dumped, kindRow, listedKinds, naming, startsGenerated } from './helper.mjs';

const WALL_GENERATED = 'arch_wall_generated_line';
const WALL = 'arch.wall@1';

function generatedLineProblems(bin, planted) {
  const problems = [];
  const sources = [['deep_kinds list', listedKinds(bin, planted)], ['the dump', kindRow(dumped(bin, planted).dump)?.entries ?? []]];
  for (const [where, entries] of sources) {
    if (!entries.length) problems.push(`${where} holds no kind`);
    for (const e of entries) if (typeof e.description === 'string' && startsGenerated(e.description)) problems.push(`${e.name}: ${where} gives it the generated line ${brief(e.description)}`);
  }
  return problems;
}

test('#2059 AC4 no kind line is the old generated one starting "a kind (" or "a core kind", and a table writing the old generated line of arch.wall@1 reads as described and fails naming it', { timeout: FILE_MS }, () => {
  const bin = buildShow('full');
  assert.deepEqual(generatedLineProblems(bin), []);
  const clean = kindRow(dumped(bin).dump);
  const row = kindRow(dumped(bin, WALL_GENERATED).dump);
  const wall = row?.entries?.find((e) => e.name === WALL);
  assert.ok(wall && described(wall) && wall.description.startsWith('a kind (building): '), `the dump planted ${WALL_GENERATED} holds ${WALL} as ${brief(wall)}`);
  assert.equal(row.described, clean?.described, `the dump planted ${WALL_GENERATED} reads kind@1 described ${brief(row.described)}, the clean one ${brief(clean?.described)}`);
  const planted = generatedLineProblems(bin, WALL_GENERATED);
  assert.ok(naming(planted, WALL).length > 0, `the listing planted ${WALL_GENERATED} meets this test: ${brief(planted, 1500)}`);
});
