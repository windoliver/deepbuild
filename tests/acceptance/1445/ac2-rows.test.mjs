import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CANVAS, DESIGN, ID, NAMES_A_MODEL, decisionRows, docAtBase, firstCell, headingSections, linksSection, readDoc, sectionOrFail, tableRows } from './helpers.mjs';

const THREATS = ['Code in a piece', "A shared piece's network"];

function placesToMatch(design, canvas) {
  const rows = tableRows(design, 0, undefined);
  const threats = THREATS.map((name) => ({ name: `the threat row "${name}"`, doc: DESIGN, text: rows.find((row) => firstCell(row).toLowerCase() === name.toLowerCase()) }));
  const player = { name: "the web player's Decided row, the one holding back the hub and secrets", doc: DESIGN, text: decisionRows(design).find((row) => /web player/i.test(row) && /holds? back/i.test(row) && /secrets/i.test(row)) };
  const readings = { name: 'Logic: readings', doc: CANVAS, text: headingSections(CANVAS, canvas).find((s) => /^Logic: readings\b/.test(s.heading))?.text };
  return [...threats, player, readings];
}

const unmatched = (places, section) => places
  .filter(({ text, doc }) => !text || !(NAMES_A_MODEL.test(text) || linksSection(text, section, doc)))
  .map(({ name, text }) => (text ? name : `${name} (not found)`));

test(`${ID.matched} the two threat rows, the web player's Decided row and Logic: readings each name the model route or link the new section`, () => {
  const section = sectionOrFail(assert);
  const missing = unmatched(placesToMatch(readDoc(DESIGN), readDoc(CANVAS)), section);
  assert.deepEqual(missing, [], `these don't name a model or link ${section.doc}#${section.anchors[0]}: ${missing.join('; ')}`);
});

test(`${ID.matched} a planted design whose "Code in a piece" row is the merge base's fails the check, naming that row`, () => {
  const section = sectionOrFail(assert);
  const was = tableRows(docAtBase(DESIGN), 0, undefined).find((row) => firstCell(row) === 'Code in a piece');
  const design = readDoc(DESIGN).split('\n').map((line) => (/^\|/.test(line) && firstCell(line).toLowerCase() === 'code in a piece' ? was : line)).join('\n');
  const missing = unmatched(placesToMatch(design, readDoc(CANVAS)), section);
  assert.ok(missing.includes('the threat row "Code in a piece"'), `the check passes the merge base's "Code in a piece" row: ${missing.join('; ') || 'nothing named'}`);
});
