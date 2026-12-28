import assert from 'node:assert/strict';
import test from 'node:test';
import { probe } from './drive.mjs';
import { rowProblems } from './judges.mjs';

const AC = 'AC2 #1997.e253822b';
const TIMEOUT = 90 * 60_000;

const none = (problems, what) => assert.equal(problems.length, 0, `${what}:\n  ${problems.join('\n  ')}`);
const rowsOf = async (key) => (await probe('table')).json[key];

test(`${AC} normalize of the zero vector returns the zero vector, never a non-finite value, for each public normalize`, { timeout: TIMEOUT }, async () => {
  const rows = (await rowsOf('rows')).filter((r) => r.row.startsWith('normalize'));
  none(rowProblems(rows), 'the normalize rows');
});

test(`${AC} slerp between q and -q returns q within 1e-15 at t = 0, 0.25, 0.5 and 1, and 179 degrees apart stays unit within 1e-12, with three.js's slerp cases`, { timeout: TIMEOUT }, async () => {
  const rows = (await rowsOf('rows')).filter((r) => r.row.startsWith('slerp') || r.row.startsWith('three.js'));
  none(rowProblems(rows), 'the slerp rows');
});

test(`${AC} a planted normalize that divides by the length fails on the zero-vector row, naming it`, { timeout: TIMEOUT }, async () => {
  const problems = rowProblems((await rowsOf('planted')).filter((r) => r.def === 'planted_normalize_dividing_by_length'));
  assert.ok(problems.some((p) => p.includes('planted_normalize_dividing_by_length: normalize of the zero vector returns a non-finite value')), `the judge must fail the planted normalize on its first row: ${problems.join(' | ')}`);
});

test(`${AC} a planted slerp without sign alignment misses the q and -q row and fails, naming it`, { timeout: TIMEOUT }, async () => {
  const problems = rowProblems((await rowsOf('planted')).filter((r) => r.def === 'planted_slerp_without_sign_alignment'));
  assert.ok(problems.some((p) => p.includes('planted_slerp_without_sign_alignment: slerp between q and -q')), `the judge must fail the planted slerp on the q and -q row: ${problems.join(' | ')}`);
});
