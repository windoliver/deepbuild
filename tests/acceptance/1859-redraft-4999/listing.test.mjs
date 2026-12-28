import assert from 'node:assert/strict';
import test from 'node:test';
import { FILE_MS, VECTOR, baseDump, checkoutDump, interfaceDifferences, kindDifferences, vectorInterfaceOf, vectorKindOf } from './helper.mjs';

let dumps;
const bothDumps = () => (dumps ??= { base: baseDump(), now: checkoutDump() });

test('#1859.76255b25 vector@1\'s kind@1 entry in deep-show kinds --dump equals the merge base\'s, lines and hotspot among its params', { timeout: FILE_MS }, () => {
  const { base, now } = bothDumps();
  const baseKind = vectorKindOf(base);
  assert.ok(baseKind, `the base listing holds no ${VECTOR} in kind@1`);
  const baseParams = baseKind.fields.map((f) => f.name);
  assert.ok(baseParams.includes('lines') && baseParams.includes('hotspot'), `the base ${VECTOR} lists ${baseParams.join(', ')}`);
  assert.deepEqual(kindDifferences(baseKind, vectorKindOf(now)), []);
});

test('#1859.76255b25 vector@1\'s interface digest in deep-show kinds --dump equals the merge base\'s', { timeout: FILE_MS }, () => {
  const { base, now } = bothDumps();
  assert.match(vectorInterfaceOf(base)?.digest ?? '', /\S/, `the base listing holds no ${VECTOR} interface digest`);
  assert.deepEqual(interfaceDifferences(vectorInterfaceOf(base), vectorInterfaceOf(now)), []);
});
