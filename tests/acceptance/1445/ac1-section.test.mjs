import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESIGN, ID, NAMES_A_MODEL, decisionRows, describeUnanswered, docAtBase, linksSection, readDoc, sectionOrFail, unanswered } from './helpers.mjs';

test(`${ID.section} the design holds a section answering each decision of the Scope, with what was not taken`, () => {
  const section = sectionOrFail(assert);
  assert.deepEqual(unanswered(section.text), []);
});

test(`${ID.section} a planted design whose section drops the Shared play lines fails the check, naming Shared play`, () => {
  const section = sectionOrFail(assert);
  const planted = section.text.split('\n').filter((line) => !/relay|\bmatch(es)?\b/i.test(line)).join('\n');
  const named = describeUnanswered(unanswered(planted));
  assert.match(named, /^Shared play|; Shared play/, `the planted section's findings don't name Shared play: ${named}`);
});

test(`${ID.section} the Decided table gains rows that name the model route or link the new section`, () => {
  const section = sectionOrFail(assert);
  const before = new Set(decisionRows(docAtBase(DESIGN)));
  const gained = decisionRows(readDoc(DESIGN)).filter((row) => !before.has(row) && (NAMES_A_MODEL.test(row) || linksSection(row, section, DESIGN)));
  assert.ok(gained.length, `no row of ${DESIGN}'s Decisions tables, absent at the merge base, names a model or links ${section.doc}#${section.anchors[0]}`);
});
