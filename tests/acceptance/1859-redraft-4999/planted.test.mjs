import assert from 'node:assert/strict';
import test from 'node:test';
import { FILE_MS, VECTOR, baseDump, kindDifferences, vectorKindOf } from './helper.mjs';

let base;
const baseKind = () => vectorKindOf((base ??= baseDump()));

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
