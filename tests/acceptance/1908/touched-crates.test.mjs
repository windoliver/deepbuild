import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { assertTheRunWasGranted, changedPaths, describeRun, failedTests, mergeBase, root, runUnderBuildGrant, workspacePackages } from './helpers.mjs';

function touchedCrates(paths) {
  const members = workspacePackages();
  const dirs = [...new Set(paths.filter((path) => path.startsWith('crates/')).map((path) => path.split('/').slice(0, 2).join('/')))].filter((dir) => existsSync(join(root, dir, 'Cargo.toml')));
  return {
    inWorkspace: members.filter((pkg) => dirs.includes(pkg.dir)).map((pkg) => pkg.name),
    ownManifest: dirs.filter((dir) => !members.some((pkg) => pkg.dir === dir)),
  };
}

function cargoTest(args) {
  const run = runUnderBuildGrant(['cargo', 'test', '--locked', '--no-fail-fast', ...args]);
  assertTheRunWasGranted(run);
  const output = `${run.stdout}\n${run.stderr}`;
  return { args: args.join(' '), run, failed: failedTests(output), unbuilt: [...output.matchAll(/^error: could not compile `([^`]+)`.*$/gm)].map((match) => match[0]) };
}

test('#1908.2296f9bd the tests of every crate the change touches (files changed between the merge base with origin/main and this checkout) pass', { timeout: 3_600_000 }, () => { // deadline: cargo test of the touched crates under a loaded machine's grant ends inside an hour
  const base = mergeBase();
  const { inWorkspace, ownManifest } = touchedCrates(changedPaths(base));
  assert.ok(inWorkspace.length + ownManifest.length > 0, `the change touches no crate between the merge base ${base.slice(0, 9)} and this checkout, so no crate's tests ran; the issue deletes dead items from crates`);
  const runs = [
    ...(inWorkspace.length ? [cargoTest(inWorkspace.flatMap((name) => ['-p', name]))] : []),
    ...ownManifest.map((dir) => cargoTest(['--manifest-path', join(root, dir, 'Cargo.toml')])),
  ];
  const broken = runs.filter(({ run }) => run.status !== 0);
  assert.deepEqual(
    broken.map(({ args, failed, unbuilt }) => ({ args, failed, unbuilt })),
    [],
    `the touched crates' tests (${[...inWorkspace, ...ownManifest].join(', ')}) don't all pass:\n${broken.map(({ args, run }) => `cargo test ${args}\n${describeRun(run)}`).join('\n')}`,
  );
});
