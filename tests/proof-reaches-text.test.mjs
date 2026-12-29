import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { reachesText } from '../scripts/proof-change.mjs';

const reachesThroughContinuation = (lineEnd) => {
  const root = mkdtempSync(join(tmpdir(), 'reaches-text-'));
  try {
    mkdirSync(join(root, 'tests/fixtures'), { recursive: true });
    writeFileSync(join(root, 'tests/fixtures/held.txt'), 'the #91456.abcdef12 tag\n');
    writeFileSync(join(root, 'tests/held.test.mjs'), `read('./fix\\${lineEnd}tures/held.txt');\n`);
    return reachesText(root, null, '#91456.abcdef12')('tests/held.test.mjs');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('a quoted path continued over a line feed reaches the file it names', () => {
  assert.equal(reachesThroughContinuation('\n'), true);
});

test('a quoted path continued over a carriage return and line feed reaches the file it names', () => {
  assert.equal(reachesThroughContinuation('\r\n'), true);
});
