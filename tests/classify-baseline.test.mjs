import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { classify } from '../scripts/affected.mjs';

const IDS = ['tests/a.test.ts › old', 'tests/b.test.ts › budget', 'crates::r › three', 'tests/c.test.mjs › four'];
const KEYS = ['clippy: crates/x/src/a.rs a lint', 'fmt: crates/x/src/b.rs', 'canvas-lint: crates/y/src/c.rs a static item'];
const state = fc.constantFrom('FAIL', 'FAIL', 'BLOCKED', 'INVALID', 'INCONCLUSIVE');
const failure = fc.record({ id: fc.constantFrom(...IDS), state, message: fc.constant('x') });
const finding = fc.record({ key: fc.constantFrom(...KEYS), state });
const baseline = fc.record({
  failures: fc.dictionary(fc.constantFrom(...IDS), fc.constant('fails on main'), { noNullPrototype: true }),
  timing: fc.subarray(IDS),
  lint: fc.dictionary(fc.constantFrom(...KEYS), fc.integer({ min: 0, max: 3 }), { noNullPrototype: true }),
});
const idle = fc.option(fc.integer({ min: 0, max: 4000 }), { nil: null });
const named = (rows) => rows.map(({ id, state: at }) => `${at} ${id}`);

test('a failure is main\'s exactly when the baseline lists it, and a listed timing budget is INCONCLUSIVE only with a reading under one idle core', () => {
  fc.assert(fc.property(fc.array(failure, { maxLength: 8 }), baseline, idle, (failures, listed, reading) => {
    const loaded = reading !== null && reading < 1000;
    const expected = { known: [], fresh: [], unsure: [] };
    for (const { id, state: at } of failures) {
      if (at !== 'FAIL') expected.unsure.push(`${at} ${id}`);
      else if (loaded && listed.timing.includes(id)) expected.unsure.push(`INCONCLUSIVE ${id}`);
      else (listed.failures[id] ? expected.known : expected.fresh).push(`FAIL ${id}`);
    }
    const { known, fresh, unsure } = classify(failures, [], listed, reading);
    assert.deepEqual({ known: named(known), fresh: named(fresh), unsure: named(unsure) }, expected);
  }), { includeErrorInReport: true });
});

test('a lint finding is main\'s up to as many times as the baseline counts its key, and every later one is new', () => {
  fc.assert(fc.property(fc.array(finding, { maxLength: 10 }), baseline, idle, (findings, listed, reading) => {
    const seen = new Map(), expected = { known: [], fresh: [], unsure: [] };
    for (const { key, state: at } of findings) {
      if (at !== 'FAIL') { expected.unsure.push(`${at} ${key}`); continue; }
      seen.set(key, (seen.get(key) ?? 0) + 1);
      (seen.get(key) <= (listed.lint[key] ?? 0) ? expected.known : expected.fresh).push(`FAIL ${key}`);
    }
    const { known, fresh, unsure } = classify([], findings, listed, reading);
    assert.deepEqual({ known: named(known), fresh: named(fresh), unsure: named(unsure) }, expected);
  }), { includeErrorInReport: true });
});
