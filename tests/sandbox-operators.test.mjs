import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const table = readFileSync(join(root, 'crates/deep-canvas-sandbox/src/operators.rs'), 'utf8');
const ARM = /Operator::(\w+) \{ \.\. \} =>\s*\{?\s*\(\s*"(\w+)",\s*"(visit_\w+)",?\s*\)/g;
const armsOf = (text) => [...text.matchAll(ARM)].map(([, op, proposal, visit]) => `${proposal} ${op} ${visit}`);

function pinned() {
  const run = spawnSync('cargo', ['metadata', '--format-version', '1', '--locked'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.equal(run.status, 0, run.stderr.slice(-2000));
  const { packages, resolve } = JSON.parse(run.stdout);
  const sandbox = packages.find(({ name }) => name === 'deep-canvas-sandbox');
  const parser = resolve.nodes.find(({ id }) => id === sandbox.id).deps.find(({ name }) => name === 'wasmparser').pkg;
  const { manifest_path: manifest, version } = packages.find(({ id }) => id === parser);
  const source = readFileSync(join(dirname(manifest), 'src/lib.rs'), 'utf8').replace(/\/\/[^\n]*/g, '');
  const from = source.indexOf('macro_rules! _for_each_operator_group');
  const list = source.slice(from, source.indexOf('\n}\n', from));
  const arms = [];
  for (const group of list.matchAll(/@(\w+)\s*\{/g)) {
    let end = group.index + group[0].length;
    for (let depth = 1; depth; end++) depth += (list[end] === '{') - (list[end] === '}');
    const body = list.slice(group.index + group[0].length, end - 1);
    for (const [, op, visit] of body.matchAll(/(\w+)\s*(?:\{[^{}]*\})?\s*=>\s*(visit_\w+)\s*\(/g)) arms.push(`${group[1]} ${op} ${visit}`);
  }
  return { version, arms };
}

test("the sandbox's operator table holds the pinned parser's operators, each with its proposal and visit name, in the parser's order", () => {
  const { version, arms } = pinned();
  assert.ok(table.includes(`wasmparser ${version}`), `the table names the version it was written out from, ${version}`);
  assert.ok(arms.length > 600, `${arms.length} operators read from wasmparser ${version}`);
  assert.deepEqual(armsOf(table), arms);
});

test('a table with an operator under another proposal, or with one left out, differs from the parser\'s list', () => {
  const { arms } = pinned();
  const moved = table.replace('("mvp", "visit_nop")', '("simd", "visit_nop")');
  const dropped = table.replace(/^\s*Operator::Nop \{ \.\. \} => .*\n/m, '');
  assert.notEqual(moved, table);
  assert.notEqual(dropped, table);
  assert.notDeepEqual(armsOf(moved), arms);
  assert.notDeepEqual(armsOf(dropped), arms);
});
