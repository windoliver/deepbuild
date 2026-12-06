import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const README = 'vendor/gpui-pre-apple/upstream/README.md';
const MARK = 'DeepBuild patch \\((windoliver/deepbuild)?#[0-9]+\\)';
const RETIRED = ['vendor/quickjs-jit-runtime/', 'vendor/quickjs-jit-stdlib/'];

function carriedRows(text) {
  const lines = text.split('\n');
  const start = lines.indexOf('## Carried patches');
  if (start < 0) return null;
  const rows = [];
  for (let at = start + 1; at < lines.length && !lines[at].startsWith('#'); at += 1) if (lines[at].startsWith('|')) rows.push(lines[at]);
  return rows.slice(2).map((line) => {
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
    return { behavior: cells[0], files: [...(cells[2] ?? '').matchAll(/`([^`]+)`/g)].map(([, file]) => file) };
  });
}

const markedFiles = (root) => spawnSync('git', ['grep', '-lE', MARK, '--', 'vendor'], { cwd: root, encoding: 'utf8' })
  .stdout.split('\n').filter((path) => path && path !== README);

function tableProblems(rows, marked, exists) {
  if (!rows) return [`${README} has no table under ## Carried patches`];
  const listed = new Set(rows.flatMap((row) => row.files));
  return [
    ...marked.filter((path) => !listed.has(path)).map((path) => `${path} carries a DeepBuild patch mark and no row lists it`),
    ...rows.flatMap((row) => row.files.filter((path) => !exists(path)).map((path) => `the row "${row.behavior.slice(0, 60)}" lists ${path}, which the tree doesn't hold`)),
    ...rows.flatMap((row) => row.files.filter((path) => RETIRED.some((folder) => path.startsWith(folder))).map((path) => `the row "${row.behavior.slice(0, 60)}" lists ${path}, under a retired vendor folder`)),
  ];
}

const realRows = () => carriedRows(readFileSync(join(ROOT, README), 'utf8'));
const inTree = (path) => existsSync(join(ROOT, path));

test('#1426.ed3ed529 every vendored file that carries our mark, in every tree under vendor/, has a row, and no row lists a file the tree no longer holds or a retired vendor folder', () => {
  assert.deepEqual(tableProblems(realRows(), markedFiles(ROOT), inTree), []);
});

test('#1426.ed3ed529 planted: a marked file whose row is dropped and a row left naming a retired vendor file are each refused, naming the file, while the clean plant passes', () => {
  const kept = 'vendor/mitex-spec/Cargo.toml';
  const rows = [{ behavior: 'The planted allow', files: [kept] }];
  const exists = (path) => path === kept;
  assert.deepEqual(tableProblems(rows, [kept], exists), []);
  assert.deepEqual(tableProblems([{ behavior: 'The planted allow', files: [] }], [kept], exists), [`${kept} carries a DeepBuild patch mark and no row lists it`]);
  const left = [...rows, { behavior: 'The planted switch', files: ['vendor/quickjs-jit-runtime/src/lib.rs'] }];
  assert.deepEqual(tableProblems(left, [kept], exists), [
    'the row "The planted switch" lists vendor/quickjs-jit-runtime/src/lib.rs, which the tree doesn\'t hold',
    'the row "The planted switch" lists vendor/quickjs-jit-runtime/src/lib.rs, under a retired vendor folder',
  ]);
});
