import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ID = '#1905.d9c49b8b';
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const CONTRACT = 'packages/contracts/schemas/doctor.item@1.json';
const PLANTED = 'packages/conformance/src/planted.ts';

const fixLines = () => {
  const text = readFileSync(join(ROOT, PLANTED), 'utf8');
  const start = text.search(/\bconst DOCTOR_FIXES\b[^=]*=\s*\{/);
  assert.ok(start >= 0, `${PLANTED} holds no DOCTOR_FIXES`);
  const open = text.indexOf('{', text.indexOf('=', start));
  const end = text.indexOf('\n};', open);
  assert.ok(end > open, `DOCTOR_FIXES in ${PLANTED} has no end`);
  const fixes = new Map();
  for (const line of text.slice(open + 1, end).split('\n')) {
    const m = /^\s*(['"]?)([a-z0-9_]+)\1\s*:\s*(['"`])(.*)\3\s*,?\s*$/.exec(line);
    if (m) fixes.set(m[2], m[4].trim());
  }
  return fixes;
};

test(`${ID} AC2: every doctor code in the contract has a fix line of its own in DOCTOR_FIXES`, () => {
  const codes = JSON.parse(readFileSync(join(ROOT, CONTRACT), 'utf8')).properties.code.enum;
  assert.ok(Array.isArray(codes) && codes.length > 0, `${CONTRACT} lists no doctor codes`);
  const fixes = fixLines();
  const missing = codes.filter((code) => !fixes.get(code));
  const shared = codes.filter((code) => fixes.get(code) && codes.some((other) => other !== code && fixes.get(other) === fixes.get(code)));
  assert.deepEqual(missing, [], `doctor codes in ${CONTRACT} with no fix line in DOCTOR_FIXES (${PLANTED}), so their planted cases carry the fallback "See deep doctor.": ${missing.join(', ')}`);
  assert.deepEqual(shared, [], `doctor codes whose fix line in DOCTOR_FIXES is another code's, not their own: ${shared.join(', ')}`);
});
