import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC1, HUB_SRC, plantAtEnd, ratchetCopy, runRatchet, shownRun } from './helpers.mjs';

const CASES = [
  [`${HUB_SRC}/core.ts`, 'core.ts, a file whose branches the allowlist holds'],
  [`${HUB_SRC}/zorvanthic-route.ts`, 'a new hub file the allowlist has never named'],
];

for (const [file, what] of CASES) {
  test(`${AC1} AC1: the lint passes on the hub as it is and fails on a planted meta.agent === 'codex' in ${what}, naming the file and line`, (t) => {
    const clean = ratchetCopy(t);
    const before = runRatchet(clean);
    t.diagnostic(shownRun(before, clean, 12));
    assert.equal(before.status, 0, `the lint fails on the hub as it is, with nothing planted, so its allowlist doesn't list every branch on an agent's name in ${HUB_SRC}\n${shownRun(before, clean)}`);
    const copy = ratchetCopy(t);
    const line = plantAtEnd(copy, file);
    const r = runRatchet(copy);
    t.diagnostic(shownRun(r, copy, 20));
    assert.notEqual(r.status, 0, `the lint passes with meta.agent === 'codex' planted at ${file}:${line}\n${shownRun(r, copy)}`);
    const at = new RegExp(`${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(?:\\d+,)*${line}\\b`);
    assert.ok(r.lines.some((l) => at.test(l) && l.includes("meta.agent === 'codex'")), `no line of the lint's failure names ${file}:${line} with the planted meta.agent === 'codex'\n${shownRun(r, copy)}`);
  });
}
