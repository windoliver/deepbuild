import assert from 'node:assert/strict';
import test from 'node:test';
import { differences, repositoryBuilds } from './workspace.mjs';

test("#6508.8ff4fc7a on the repository's own tree every package's dist from scripts/build-packages.mjs is byte for byte the serial build's", { timeout: 3_600_000 }, (t) => {
  const { serial, serialFiles, scriptFiles, shown } = repositoryBuilds(t);
  assert.equal(serial.status, 0, `the serial build\n${shown}`);
  assert.deepEqual(differences(serialFiles, scriptFiles), [], `files under the packages' dist folders that differ from the serial build's\n${shown}`);
});
