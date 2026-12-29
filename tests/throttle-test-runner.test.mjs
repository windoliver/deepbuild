import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { testRunner } from '../scripts/throttle.mjs';

const vitest = (word = '') => /(^|\/)vitest(\.m?js)?$|\/vitest\/(vitest\.m?js|dist\/)/.test(word);
const program = fc.constantFrom('node', '/opt/node/bin/node', 'node24', 'bash', 'python3', 'vitest', 'node_modules/.bin/vitest');
const option = fc.constantFrom('--test', '--no-warnings', '--test-reporter=tap', '--test-concurrency=1', '--experimental-vm-modules');
const script = fc.option(fc.constantFrom('scripts/throttle.mjs', 'tests/a.test.mjs', 'node_modules/vitest/vitest.mjs', 'node_modules/.bin/vitest'), { nil: undefined });
const rest = fc.array(fc.constantFrom('--test', 'test', '--', 'node', 'run', '--wait', '60'), { maxLength: 5 });

test('a command line is a test run when its program is vitest, or node with --test among its own options or vitest as its script', () => {
  fc.assert(fc.property(program, fc.array(option, { maxLength: 3 }), script, rest, (exe, options, file, after) => {
    const words = [exe, ...options, ...(file === undefined ? [] : [file, ...after])];
    const node = /^node/.test(exe.split('/').at(-1));
    const expected = vitest(exe) || (node && (options.includes('--test') || vitest(file)));
    assert.equal(testRunner(`  ${words.join(' ')} `), expected, words.join(' '));
  }), { includeErrorInReport: true });
});
