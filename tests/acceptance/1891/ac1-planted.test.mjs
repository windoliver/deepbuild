import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeCopy, namesFileAndForm, plant, runRatchet, shown } from './helpers.mjs';

const ID = '#1891.dcb2ba58';
const CASES = [
  ['set', 'a set of agent names'],
  ['sql', 'SQL text that names an agent'],
  ['registry', "a registry literal, registry().get('codex')"],
];

for (const [form, what] of CASES) {
  test(`${ID} AC1: the ratchet fails on a planted hub file holding ${what}, naming the file and the form`, (t) => {
    const copy = makeCopy(t);
    const file = plant(copy, form);
    const r = runRatchet(copy);
    t.diagnostic(shown(r, 20));
    assert.notEqual(r.status, 0, `the ratchet passes with ${what} planted in ${file}\n${shown(r)}`);
    assert.ok(r.lines.some((line) => line.includes(file.split('/').at(-1))), `the ratchet's failure does not name ${file}, where ${what} was planted\n${shown(r)}`);
    assert.ok(namesFileAndForm(r, file, form), `no line of the ratchet's failure names both ${file} and the ${form} form\n${shown(r)}`);
    const clean = runRatchet(makeCopy(t));
    assert.equal(clean.status, 0, `the ratchet fails on the hub as it is, with nothing planted, so its failure with ${file} planted shows nothing of the plant\n${shown(clean)}`);
  });
}
