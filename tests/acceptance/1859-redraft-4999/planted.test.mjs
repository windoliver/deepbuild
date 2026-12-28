import assert from 'node:assert/strict';
import test from 'node:test';
import { FILE_MS, VECTOR, baseDump, interfaceDifferences, kindDifferences, vectorInterfaceOf, vectorKindOf } from './helper.mjs';

let base;
const baseKind = () => vectorKindOf((base ??= baseDump()));
const baseInterfaces = () => (base ??= baseDump()).interfaces;

const withParams = (kind, edit) => ({ ...structuredClone(kind), fields: edit(structuredClone(kind.fields)) });

test('#1859.76255b25 planted: a listing whose vector@1 drops lines and hotspot fails, naming both params', { timeout: FILE_MS }, () => {
  const kind = baseKind();
  assert.ok(kind, `the base listing holds no ${VECTOR} in kind@1`);
  const planted = withParams(kind, (fields) => fields.filter((f) => f.name !== 'lines' && f.name !== 'hotspot'));
  assert.deepEqual(kindDifferences(kind, planted), [`${VECTOR} param lines removed`, `${VECTOR} param hotspot removed`]);
});

test('#1859.76255b25 planted: a listing whose vector@1 adds one param fails, naming it', { timeout: FILE_MS }, () => {
  const kind = baseKind();
  assert.ok(kind, `the base listing holds no ${VECTOR} in kind@1`);
  const planted = withParams(kind, (fields) => [...fields, { ...fields.find((f) => f.name === 'alt'), name: 'planted_param' }]);
  assert.deepEqual(kindDifferences(kind, planted), [`${VECTOR} param planted_param added`]);
});

test('#1859.76255b25 planted: a listing whose vector@1 lists a base param twice fails, naming it and both counts', { timeout: FILE_MS }, () => {
  const kind = baseKind();
  assert.ok(kind, `the base listing holds no ${VECTOR} in kind@1`);
  const planted = withParams(kind, (fields) => [...fields, fields.find((f) => f.name === 'hotspot')]);
  assert.deepEqual(kindDifferences(kind, planted), [`${VECTOR} param hotspot listed 2 times, the base lists it 1`]);
});

test('#1859.76255b25 planted: a listing whose vector@1 interface digest is altered fails, naming both digests', { timeout: FILE_MS }, () => {
  const interfaces = baseInterfaces();
  const was = vectorInterfaceOf({ interfaces });
  assert.match(was?.digest ?? '', /\S/, `the base listing holds no ${VECTOR} interface digest`);
  const altered = `${was.digest.slice(0, -1)}${was.digest.endsWith('0') ? '1' : '0'}`;
  const planted = structuredClone(interfaces).map((i) => (i.name === VECTOR ? { ...i, digest: altered } : i));
  assert.deepEqual(interfaceDifferences(was, vectorInterfaceOf({ interfaces: planted })), [`interface ${VECTOR} digest changed: ${was.digest} -> ${altered}`]);
});
