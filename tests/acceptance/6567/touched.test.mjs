import assert from 'node:assert/strict';
import test from 'node:test';
import { FIRST, FIRST_HELPER, FIRST_LINES, FIRST_TWINS, buildsOf, compactJson, firstHelperSource, firstTestSource, linesOfFirst, partOf, proofOnTwoSuites, provenByTwinLine, twinsOfFirst } from './helpers.mjs';

const LIMIT = { timeout: 3_600_000 };

const TOUCHES = [
  { file: FIRST.test, content: firstTestSource('\nexport const reviewed = true;\n') },
  { file: FIRST_HELPER, content: firstHelperSource('export const MORE = [];\n') },
  { file: FIRST_TWINS, content: compactJson(twinsOfFirst()) },
  { file: FIRST_LINES, content: compactJson(linesOfFirst()) },
];

test('#6567.a82a8c94 the first suite is proven on its wrong program, not left alone, when a Part of change touches its test file, an imported helper, its twins.json or a file of its wrong program', LIMIT, (t) => {
  for (const { file, content } of TOUCHES) {
    const result = proofOnTwoSuites(t, { commits: partOf({ [file]: content }), lanes: ['before'] });
    assert.equal(buildsOf(result, FIRST), 1, `the change touches only ${file}: workspace builds of ${FIRST.twin}\n${result.shown}`);
    assert.ok(result.lines.includes(provenByTwinLine(FIRST)), `the change touches only ${file}: missing ${provenByTwinLine(FIRST)}\n${result.shown}`);
  }
});
