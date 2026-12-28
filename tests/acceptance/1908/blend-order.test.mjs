import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { assertTheRunWasGranted, checkoutOfTheChange, describeRun, failedTests, git, root, runUnderBuildGrant } from './helpers.mjs';

const LISTS = [
  { name: 'deep_canvas::blend::MODES', file: 'crates/deep-canvas/src/blend.rs', declaration: /^\s*pub const MODES\s*:.*=\s*\[\s*$/ },
  { name: 'deep_canvas_marks::scene::Blend::ALL', file: 'crates/deep-canvas-marks/src/scene.rs', declaration: /^\s*pub const ALL\s*:.*=\s*\[\s*$/ },
];
const HOSTS = ['crates/deep-canvas', 'crates/deep-canvas-marks'];

function listEntries(lines, list) {
  const at = lines.findIndex((line) => list.declaration.test(line));
  assert.ok(at >= 0, `${list.file} declares no ${list.name} as a list of one entry a line, so the reorder can't be planted`);
  const entries = [];
  for (let i = at + 1; i < lines.length && !/^\s*\];/.test(lines[i]); i++) if (lines[i].trim()) entries.push(i);
  assert.equal(entries.length, 28, `${list.name} in ${list.file} holds ${entries.length} lines of entries, not the 28 blend modes`);
  return entries;
}

function plantReorder(dir, list) {
  const path = join(dir, list.file);
  const lines = readFileSync(path, 'utf8').split('\n');
  const [, second, third] = listEntries(lines, list);
  const swapped = [lines[third], lines[second]];
  [lines[second], lines[third]] = swapped;
  writeFileSync(path, lines.join('\n'));
  return `${swapped[1].trim()} and ${swapped[0].trim()} swapped`;
}

function hostCrates(dir) {
  const found = git(['grep', '-l', '--all-match', '-w', '-e', 'MODES', '-e', 'Blend::ALL', '--', ':(glob)crates/**/*.rs'], { cwd: dir }).stdout.split('\n').filter(Boolean);
  const dirs = new Set([...HOSTS, ...found.map((path) => path.split('/').slice(0, 2).join('/'))]);
  return [...dirs].map((crate) => readFileSync(join(dir, crate, 'Cargo.toml'), 'utf8').match(/^name\s*=\s*"([^"]+)"/m)?.[1]).filter(Boolean);
}

function cargoTest(dir, crates) {
  const run = runUnderBuildGrant(['cargo', 'test', '--locked', '--no-fail-fast', ...crates.flatMap((name) => ['-p', name])], {
    cwd: dir,
    env: { CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(root, 'target') },
  });
  assertTheRunWasGranted(run);
  const output = `${run.stdout}\n${run.stderr}`;
  assert.doesNotMatch(output, /^error: could not compile/m, `BLOCKED: cargo test of ${crates.join(', ')} did not build\n${describeRun(run)}`);
  return { run, failed: failedTests(output) };
}

function definedAtTheMergeBase(base, testName) {
  const fn = testName.split('::').at(-1);
  return git(['grep', '-q', '-E', '-e', `fn\\s+${fn}\\b`, base, '--', ':(glob)**/*.rs']).status === 0;
}

test('#1908.9d7ba11e a planted reorder of either blend-mode list (deep_canvas::blend::MODES, deep_canvas_marks::scene::Blend::ALL) fails a test the merge base doesn\'t have, which passes on the unplanted change', { timeout: 3_600_000 }, (t) => { // deadline: three cargo test builds of the blend crates under a loaded machine's grant end inside an hour
  const change = checkoutOfTheChange(t);
  const crates = hostCrates(change.dir);
  const unplanted = cargoTest(change.dir, crates);
  const lines = [];
  for (const list of LISTS) {
    const original = readFileSync(join(change.dir, list.file), 'utf8');
    const planted = plantReorder(change.dir, list);
    const { run, failed } = cargoTest(change.dir, crates);
    writeFileSync(join(change.dir, list.file), original);
    const caught = failed.filter((name) => !unplanted.failed.includes(name) && !definedAtTheMergeBase(change.base, name));
    if (!caught.length) lines.push(`${list.name} (${planted}): no new test fails; the tests that fail are [${failed.join(', ')}], [${unplanted.failed.join(', ')}] already fail unplanted (cargo test exit ${run.status}, -p ${crates.join(' -p ')})`);
  }
  assert.deepEqual(lines, [], `a reorder of one blend-mode list fails no test the merge base ${change.base.slice(0, 9)} lacks:\n  ${lines.join('\n  ')}`);
});
