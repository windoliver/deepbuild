import assert from 'node:assert/strict';
import test from 'node:test';
import { CRITERIA, SEVEN, SIX, start } from './helpers.mjs';

const TODAY = {
  'agent-lines-lint': /^PASS agent lines: [1-9]\d* strings read/,
  'cache-lint': /^PASS cache: [1-9]\d* long-lived caches declare a bound in entries and in bytes/,
  'bounded-wait-lint': /^PASS bounded wait: .*\b[1-9]\d* (?:files?|lines?)\b/,
  'color-literal-guard': /^PASS color literal: .*\b[1-9]\d* (?:files?|lines?)\b/,
  'main-guard-lint': /^PASS main guard: [1-9]\d* files under scripts and packages\/jobs read/,
  'selection-lint': /^PASS selection: .*\b[1-9]\d* (?:files?|lines?)\b/,
  'blocking-call-guard': /^PASS blocking call\b/,
  'command-lint': /^PASS commands: [1-9]\d* top-level words/,
  'exit-lint': /^PASS exits: [1-9]\d* rows/,
  'loads-lint': /^PASS loads\b/,
  'plant-lint': /^PASS plant\b/,
  'record-reader-guard': /^PASS record reader\b/,
  'render-lint': /^PASS render\b/,
};

for (const { script } of [...SIX, ...SEVEN]) {
  test(`${CRITERIA.main} scripts/${script}.mjs at main's own tree prints its PASS line, with how much it read where it gains a count, and exits 0`, () => {
    const run = start(`${script}.mjs`);
    assert.equal(run.status, 0, run.shown);
    assert.ok(run.lines.some((line) => TODAY[script].test(line)), run.shown);
  });
}
