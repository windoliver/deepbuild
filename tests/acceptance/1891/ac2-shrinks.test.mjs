import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeCopy, mentions, neutralize, plant, runRatchet, shown, sitesOf } from './helpers.mjs';

const ID = '#1891.1b1f7f81';
const FORMS = [
  ['set', 'a set of agent names'],
  ['sql', 'SQL text that names an agent'],
  ['registry', 'a registry literal that names an agent'],
];

for (const [form, what] of FORMS) {
  test(`${ID} AC2: the ${form} form's recorded count fails the ratchet when the code drops below it, and when the code goes above it`, (t) => {
    const site = sitesOf(makeCopy(t), form).find(({ alone }) => alone);
    if (site) {
      const copy = makeCopy(t);
      const before = runRatchet(copy);
      const now = neutralize(copy, site);
      const lowered = runRatchet(copy);
      t.diagnostic(`${site.file}:${site.line} now reads: ${now.trim()}\n${shown(lowered, 20)}`);
      assert.notEqual(lowered.status, 0, `the ratchet passes after ${site.file}:${site.line}, ${what}, stopped naming an agent: its count is not recorded, or a recorded count above the code passes\n${shown(lowered)}`);
      assert.ok(mentions(lowered, site.file, form) > mentions(before, site.file, form), `the ratchet says nothing new, naming ${site.file} or the ${form} form, after ${site.file}:${site.line}, ${what}, stopped naming an agent: its count is not recorded, or a recorded count above the code passes\nbefore:\n${shown(before, 20)}\nafter:\n${shown(lowered)}`);
    } else t.diagnostic(`the hub holds no ${form} site alone on its line, so only a count above the record is checked`);
    const copy = makeCopy(t);
    const before = runRatchet(copy);
    const file = plant(copy, form);
    const raised = runRatchet(copy);
    assert.notEqual(raised.status, 0, `the ratchet passes with one ${form} site more than recorded, in ${file}\n${shown(raised)}`);
    assert.ok(mentions(raised, file, form) > mentions(before, file, form), `the ratchet says nothing new, naming ${file} or the ${form} form, with one ${form} site more than recorded there\n${shown(raised)}`);
    assert.equal(before.status, 0, `the ratchet fails on the hub as it is, with nothing edited or planted: some ${form} site, or another, is not as its list records\n${shown(before)}`);
  });
}
