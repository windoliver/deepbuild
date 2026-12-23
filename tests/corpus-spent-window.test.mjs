import assert from 'node:assert/strict';
import { test } from 'node:test';
import { corpusFailures } from './corpus-failures.mjs';

const spentWindowFailures = (plant) => corpusFailures('adapters/claude-code.facts.json', /^FAIL corpus: .*spentWindow/, (facts) => plant(facts.stop.cause));

test("the shipped Claude Code facts pass the spent-window case", () => {
  assert.deepEqual(spentWindowFailures(() => undefined), []);
});

test('Claude Code facts with no spentWindow entry fail the check, naming it', () => {
  const failures = spentWindowFailures((cause) => { delete cause.spentWindow; });
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /no stop\.cause\.spentWindow/);
});

test('a spentWindow entry without its share fails the check, naming the field', () => {
  const failures = spentWindowFailures((cause) => { delete cause.spentWindow.share; });
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /lacks stop\.cause\.spentWindow\.share/);
});

test('a spentWindow entry that reads the windows at an error its payload does not map to rate_limited fails the check, naming the error', () => {
  const failures = spentWindowFailures((cause) => { cause.spentWindow.errors = ['rate_limit', 'server_error']; });
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /at server_error, which the stop's payload maps to timed_out, not rate_limited/);
});

test('a spentWindow entry that names no error fails the check', () => {
  const failures = spentWindowFailures((cause) => { cause.spentWindow.errors = []; });
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /names no error that reads the account's windows/);
});

test('a share outside a whole percent from 1 to 100 fails the check, naming the share', () => {
  for (const share of [0, 101, 95.5]) {
    const failures = spentWindowFailures((cause) => { cause.spentWindow.share = share; });
    assert.equal(failures.length, 1, `share ${share}: ${failures.join('\n')}`);
    assert.match(failures[0], new RegExp(`share \\(claude-code\\.facts\\.json\\) is ${String(share).replace('.', '\\.')}, not a whole percent`));
  }
});
