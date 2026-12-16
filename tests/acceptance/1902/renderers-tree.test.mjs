import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function cargoTree(crate) {
  const run = spawnSync('cargo', ['tree', '-p', crate], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(run.status, 0, `cargo tree -p ${crate} failed: ${run.stderr}`);
  return run.stdout;
}

function linesNaming(tree, crates) {
  return tree.split('\n').filter((line) => crates.some((c) => new RegExp(`(^|[^\\w-])${c} v`).test(line)));
}

for (const crate of ['deep-marks-render', 'deep-text-render']) {
  test(`cargo tree -p ${crate} lists neither deep-replica nor deep-app`, () => {
    const named = linesNaming(cargoTree(crate), ['deep-replica', 'deep-app']);
    assert.deepEqual(named, [], `${crate} still reaches the app:\n${named.join('\n')}`);
  });
}
