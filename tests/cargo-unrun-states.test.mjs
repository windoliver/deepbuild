import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { cargoResults } from '../scripts/lanes.mjs';

const STATES = ['ok', 'FAILED', 'BLOCKED', 'INVALID', 'INCONCLUSIVE'];
const UNRUN = ['BLOCKED', 'INVALID', 'INCONCLUSIVE'];
const crate = fc.stringMatching(/^[a-z][a-z0-9_]{0,7}$/);
const cases = fc.uniqueArray(fc.tuple(fc.stringMatching(/^[a-z][a-z0-9_]{0,9}$/), fc.constantFrom(...STATES)), { selector: ([name]) => name, minLength: 1, maxLength: 6 });
const targets = fc.uniqueArray(fc.record({ crate, cases, result: fc.constantFrom(...STATES) }), { selector: ({ crate: c }) => c, minLength: 1, maxLength: 3 });

const rerunOf = (c) => `-p ${c} --test ${c}`;
const outputOf = (list) => list.flatMap(({ crate: c, cases: rows, result }) => [
  `     Running tests/${c}.rs (target/debug/deps/${c}-0123456789abcdef)`,
  ...rows.map(([name, state]) => `test ${name} ... ${state}`),
  `test result: ${result}. ${rows.length} reported`,
]).join('\n');

test('every case a Cargo harness reports other than ok is a failure in its own state, and none of them passes', () => {
  fc.assert(fc.property(targets, (list) => {
    const workspace = [{ targets: list.map(({ crate: c }) => ({ key: `${c} tests/${c}.rs`, rerun: rerunOf(c) })) }];
    const { failures, passed } = cargoResults(outputOf(list), 101, workspace);
    for (const { crate: c, cases: rows } of list) {
      for (const [name, state] of rows) {
        const id = `cargo ${rerunOf(c)} › ${name}`;
        assert.equal(passed.includes(id), state === 'ok', id);
        assert.deepEqual(failures.filter((f) => f.id === id).map((f) => f.state), state === 'ok' ? [] : [state === 'FAILED' ? 'FAIL' : state], id);
      }
    }
  }), { includeErrorInReport: true });
});

test('a Cargo target whose result line says BLOCKED, INVALID or INCONCLUSIVE fails as that state', () => {
  fc.assert(fc.property(targets, (list) => {
    const workspace = [{ targets: list.map(({ crate: c }) => ({ key: `${c} tests/${c}.rs`, rerun: rerunOf(c) })) }];
    const { failures } = cargoResults(outputOf(list), 101, workspace);
    for (const { crate: c, result } of list) {
      assert.deepEqual(failures.filter((f) => f.id === `cargo ${rerunOf(c)}`).map((f) => f.state), UNRUN.includes(result) ? [result] : [], c);
    }
  }), { includeErrorInReport: true });
});
