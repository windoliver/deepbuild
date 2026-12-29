import assert from 'node:assert/strict';
import test from 'node:test';
import * as proofRuns from '../../../scripts/proof-runs.mjs';
import { CHECKOUT, filesNamedImportedOrExtendedByPackageBuilds, wrongProgramsOfTheTree } from './helpers.mjs';

test("#6505.732231c0 on the repository's own tree, no wrong program the lane gives no build changes a file a package's build script names, a script it runs imports, or a package's tsconfig.json extends", () => {
  const read = new Set(filesNamedImportedOrExtendedByPackageBuilds());
  const reaching = wrongProgramsOfTheTree().filter(({ paths }) => paths.some((path) => read.has(path)));
  assert.ok(reaching.length, `no wrong program of the tree edits one of ${[...read].join(', ')}`);
  const givenABuild = (scope) => scope === null || (Array.isArray(scope) && scope.length > 0);
  const unbuilt = reaching.filter(({ paths }) => !givenABuild(proofRuns.twinScope(CHECKOUT, paths))).map(({ folder, paths }) => `${folder} (${paths.filter((path) => read.has(path)).join(', ')})`);
  assert.deepEqual(unbuilt, [], 'wrong programs given no build though they edit a file a package build reads');
});
