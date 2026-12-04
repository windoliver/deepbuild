import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const AC2 = '#4370.5a89ee7d';
const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const CRATE = join(root, 'crates/deep-typeset');
const TOOL = join(root, 'packages/jobs/typeset/tool/typeset.wasm');

function cargo(args, cwd) {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  assert.equal(run.status, 0, `cargo ${args.join(' ')} in ${cwd} exited ${run.status}: ${(run.error?.message ?? run.stderr).slice(-2000)}`);
  return run.stdout;
}

const workspaceManifestOf = (dir) => JSON.parse(cargo(['locate-project', '--workspace', '--offline'], dir)).root;

const rootWorkspaceMembers = () => JSON.parse(cargo(['metadata', '--offline', '--no-deps', '--format-version', '1'], root)).packages.map((entry) => entry.name);

test(`${AC2} crates/deep-typeset is a standalone workspace with its own Cargo.lock, out of the root workspace`, () => {
  assert.equal(workspaceManifestOf(CRATE), join(CRATE, 'Cargo.toml'), `${AC2}: cargo places crates/deep-typeset in the workspace of ${workspaceManifestOf(CRATE)}, not its own`);
  assert.ok(existsSync(join(CRATE, 'Cargo.lock')), `${AC2}: crates/deep-typeset/Cargo.lock does not exist`);
  assert.ok(!rootWorkspaceMembers().includes('deep-typeset'), `${AC2}: the root workspace still has deep-typeset as a member`);
});

test(`${AC2} the typeset job's build step builds deep-typeset from its standalone workspace into the job tool's typeset.wasm`, { timeout: 45 * 60_000 }, () => {
  assert.equal(workspaceManifestOf(CRATE), join(CRATE, 'Cargo.toml'), `${AC2}: crates/deep-typeset is no standalone workspace, so the build step can't build it from one`);
  const committed = readFileSync(TOOL);
  const started = Date.now();
  try {
    const build = spawnSync(process.execPath, ['scripts/typeset-wasm.mjs'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    assert.equal(build.status, 0, `${AC2}: node scripts/typeset-wasm.mjs exited ${build.status}: ${(build.error?.message ?? build.stderr).slice(-4000)}`);
    assert.ok(statSync(TOOL).mtimeMs >= started - 1000, `${AC2}: node scripts/typeset-wasm.mjs exited 0 but did not write ${TOOL}`);
    const exports = WebAssembly.Module.exports(new WebAssembly.Module(readFileSync(TOOL))).map((entry) => entry.name);
    for (const name of ['memory', 'deep_typeset_alloc', 'deep_typeset_font', 'deep_typeset_call', 'deep_typeset_free']) {
      assert.ok(exports.includes(name), `${AC2}: the built typeset.wasm does not export ${name}; it exports ${exports.join(', ')}`);
    }
  } finally {
    writeFileSync(TOOL, committed);
  }
});
