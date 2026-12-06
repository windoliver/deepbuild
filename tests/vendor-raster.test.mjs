import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const proof = () => spawnSync('cargo', ['run', '--locked', '--offline', '--manifest-path', join(root, 'tests/vendor-raster/Cargo.toml')], {
  cwd: root, encoding: 'utf8', timeout: 900_000, maxBuffer: 64 * 1024 * 1024,
});

test('the vendored resvg, tiny-skia and nalgebra decode and convert on the one png, gif, zune-jpeg and glam', { timeout: 900_000 }, () => {
  const run = proof();
  assert.equal(run.status, 0, `vendored raster proof failed: ${run.error?.message ?? run.stderr.slice(-2000)}`);
  for (const line of ['resvg draws blue.png blue', 'resvg draws blue.jpg blue', 'resvg draws blue.gif blue', 'tiny-skia decodes and re-encodes blue.png', 'tiny-skia decodes gray.png as a mask of 200', 'nalgebra converts to and from glam 0.33']) {
    assert.ok(run.stdout.includes(line), `missing: ${line}`);
  }
});

test('the vendored fontdb reads each face\'s names, style, weight, width and collection index as upstream fontdb on ttf-parser does', { timeout: 900_000 }, () => {
  const run = proof();
  assert.equal(run.status, 0, `vendored raster proof failed: ${run.error?.message ?? run.stderr.slice(-2000)}`);
  assert.ok(run.stdout.includes('fontdb reads faces as fontdb 0.23.0 on ttf-parser 0.25.1 does'), run.stdout);
});
