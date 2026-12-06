import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ID, built, canonicalDifferences, recordedBase, roundtripAnswers, roundtripDifferences } from './helpers.mjs';

const TIMEOUT = 6 * 3_600_000;

describe(`${ID[1]} canonical bytes and revision hashes match the merge base, unknown kinds and order keys included`, () => {
  before(() => built(['--bin', 'deep-canvas']), { timeout: TIMEOUT });

  test(`${ID[1]} every fixture document of the canvas suites and this suite canonicalizes to the merge base's bytes and SHA-256`, () => {
    const { documents } = recordedBase();
    const { problems, count } = canonicalDifferences(documents);
    console.log(`${count} fixture documents compared with the merge base`);
    assert.ok(count >= Object.keys(documents).length && count > 0, 'every recorded fixture document is read');
    assert.deepEqual(problems, [], problems.join('\n'));
  });

  test(`${ID[1]} unknown kinds' items roundtrip byte for byte, fields in their saved order, through apply and merge, with the merge base's revision hashes`, () => {
    const problems = roundtripDifferences(roundtripAnswers(), recordedBase().roundtrips);
    assert.deepEqual(problems, [], problems.join('\n'));
  });

  test(`${ID[1]} a planted arena that drops an unknown kind's field fails the roundtrip test, naming the item`, () => {
    const answers = roundtripAnswers(['--planted', 'unknown_field_dropped']);
    const problems = roundtripDifferences(answers, recordedBase().roundtrips);
    assert.ok(problems.some((p) => /unknown item (bravo\.gizmo|bravo\.widget|alpha\.rig|bravo\.rig) .*dropping/.test(p)), `the roundtrip test names the unknown item that lost a field:\n${problems.join('\n')}`);
  });

  test(`${ID[1]} a planted arena that reorders an unknown kind's fields fails the roundtrip test, naming the item`, () => {
    const answers = roundtripAnswers(['--planted', 'unknown_fields_reordered']);
    const problems = roundtripDifferences(answers, recordedBase().roundtrips);
    assert.ok(problems.some((p) => /changed the unknown item (bravo\.gizmo|bravo\.widget|alpha\.rig|bravo\.rig)/.test(p)), `the roundtrip test names the unknown item whose fields moved:\n${problems.join('\n')}`);
  });
});
