import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { reachesText } from '../scripts/proof-change.mjs';

const reachesThrough = (literal, held = 'fixtures/held.txt') => {
  const root = mkdtempSync(join(tmpdir(), 'reaches-text-'));
  try {
    mkdirSync(join(root, 'tests', held, '..'), { recursive: true });
    writeFileSync(join(root, 'tests', held), 'the #91456.abcdef12 tag\n');
    writeFileSync(join(root, 'tests/held.test.mjs'), `read(${literal});\n`);
    return reachesText(root, null, '#91456.abcdef12')('tests/held.test.mjs');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('a quoted path continued over a line feed reaches the file it names', () => {
  assert.equal(reachesThrough(`'./fix\\\ntures/held.txt'`), true);
});

test('a quoted path continued over a carriage return and line feed reaches the file it names', () => {
  assert.equal(reachesThrough(`'./fix\\\r\ntures/held.txt'`), true);
});

test('a quoted path whose dot is a code point escape with leading zeros reaches the file it names', () => {
  assert.equal(reachesThrough(`'\\u{0000002e}/fixtures/held.txt'`), true);
});

test('a quoted path holding a line separator reaches the file it names', () => {
  assert.equal(reachesThrough(`'./fixtures/held\u2028one.txt'`, 'fixtures/held\u2028one.txt'), true);
});
