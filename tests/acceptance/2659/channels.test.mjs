import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { HERE, ID, deepMotion } from './lib.mjs';
import { SUITES, TIMES, hashesOf } from './channels.mjs';

const read = (name) => {
  const path = join(HERE, 'fixtures', name);
  assert.ok(existsSync(path), `BLOCKED: fixtures/${name} is not recorded; run record-base.mjs on the merge base first`);
  return JSON.parse(readFileSync(path, 'utf8'));
};

function recordedFixtures() {
  const { base, fixtures } = read('documents.json');
  const recorded = read('base-hashes.json');
  assert.equal(recorded.base, base, 'BLOCKED: the base hashes and the fixtures were recorded on different commits');
  for (const suite of SUITES) assert.ok(fixtures.some((f) => f.suite === suite), `BLOCKED: no fixture of tests/acceptance/${suite} was recorded`);
  return { fixtures, was: new Map(recorded.hashes.map((h) => [h.fixture, h])) };
}

function differencesFromBase(now, was) {
  const differ = [];
  for (const h of now) {
    const b = was.get(h.fixture);
    if (!b) { differ.push(`${h.suite} ${h.fixture.slice(0, 12)}: no merge-base hash`); continue; }
    for (const how of ['played', 'sought']) if (h[how] !== b[how]) differ.push(`${h.suite} ${h.fixture.slice(0, 12)} (${h.via}) ${how}: ${h[how].slice(0, 12)}, merge base ${b[how].slice(0, 12)}`);
  }
  return differ;
}

test(`${ID[6]} the evaluated channels of every #489 and #495 fixture hash as on the merge base at ${TIMES} sampled times each, played and sought`, { timeout: 4 * 3_600_000 }, () => {
  const { fixtures, was } = recordedFixtures();
  const differ = differencesFromBase(hashesOf(deepMotion(), fixtures), was);
  assert.deepEqual(differ, [], `fixtures whose evaluated channels differ from the merge base's (${differ.length} of ${fixtures.length}):\n${differ.slice(0, 40).join('\n')}`);
});

test(`${ID[6]} a motion program that drops a spring key's velocity fails the hash comparison, naming the fixtures it changes`, { timeout: 4 * 3_600_000 }, () => {
  const { fixtures, was } = recordedFixtures();
  const differ = differencesFromBase(hashesOf(deepMotion(), fixtures, { planted: 'spring_drops_velocity' }), was);
  assert.ok(differ.length > 0, 'the planted spring_drops_velocity program hashes every fixture as the merge base does');
});
