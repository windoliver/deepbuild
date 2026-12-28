import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliRow, helpCommands, run } from './helpers.mjs';

test('AC2 #3848.84329c3b the CLI row names every command deep --help --all lists, with the command cell as scripts/command-lint.mjs requires', { timeout: 300_000 }, () => {
  const listed = helpCommands();
  const row = cliRow();
  const unnamed = listed.filter((command) => !row.names.includes(command));
  assert.deepEqual(unnamed, [], `the CLI row (${row.where}) names ${row.names.length} commands and leaves out ${unnamed.length} of the ${listed.length} that deep --help --all lists: ${unnamed.join(', ')}`);
  const lint = run(['scripts/command-lint.mjs']);
  assert.equal(lint.status, 0, lint.shown);
});

test('AC2 #3848.84329c3b the CLI row names no command that deep --help --all does not list', { timeout: 300_000 }, () => {
  const listed = helpCommands();
  const row = cliRow();
  const gone = row.names.filter((command) => !listed.includes(command));
  assert.deepEqual(gone, [], `the CLI row (${row.where}) names ${gone.length} commands that deep --help --all does not list: ${gone.join(', ')}`);
});
