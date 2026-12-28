import assert from 'node:assert/strict';
import { appendFileSync, constants, cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assertTheRunWasGranted, describeRun, lintLines, root, runUnderBuildGrant } from './helpers.mjs';

const COLOR_PATHS = [
  ['deep-gpu-layer', 'crates/deep-gpu-layer/src/golden.rs'],
  ['deep-scene3d-render', 'crates/deep-scene3d-render/src/backdrop.rs'],
  ['deep-codecs', 'crates/deep-codecs/src/maps.rs'],
  ['deep-canvas-scene3d', 'crates/deep-canvas-scene3d/src/light.rs'],
  ['deep-canvas', 'crates/deep-canvas/src/color.rs'],
];
const PLANT = ['', 'pub fn planted_decode_1997(v: f64) -> f64 {', '    ((v + 0.055) / 1.055).powf(2.4)', '}', ''];
const LEFT_OUT = new Set(['target', '.git', 'node_modules']);

function copyOfTheCheckout(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1997-reach-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(root, dir, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE, filter: (path) => !LEFT_OUT.has(path.slice(root.length + 1).split('/')[0]) && !path.split('/').includes('node_modules') });
  return dir;
}

function plantPlatformPower(dir, file) {
  const original = readFileSync(join(dir, file), 'utf8');
  const before = original.endsWith('\n') ? original.split('\n').length - 1 : original.split('\n').length;
  appendFileSync(join(dir, file), PLANT.join('\n'));
  return { line: before + PLANT.indexOf('    ((v + 0.055) / 1.055).powf(2.4)') + (original.endsWith('\n') ? 1 : 0), restore: () => writeFileSync(join(dir, file), original) };
}

test('#1997.8a4b28f2 a platform power planted in a color path of each of deep-canvas, deep-canvas-scene3d, deep-scene3d-render, deep-codecs and deep-gpu-layer is a canvas lint finding naming that file and line', (t) => {
  const dir = copyOfTheCheckout(t);
  const missed = [];
  for (const [crate, file] of COLOR_PATHS) {
    const { line, restore } = plantPlatformPower(dir, file);
    const run = runUnderBuildGrant([process.execPath, join(root, 'scripts/canvas-lint.mjs'), '--root', dir], { cwd: dir, env: { CARGO_TARGET_DIR: join(root, 'target', 'acceptance-1997-lint-reach') } });
    restore();
    assertTheRunWasGranted(run);
    const lines = lintLines(run.stdout);
    const at = new RegExp(`^${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:${line}:\\d+ .*powf`);
    if (!lines.some(({ state, message }) => state === 'FAIL' && at.test(message))) missed.push({ crate, file, line, run });
  }
  assert.deepEqual(missed.map(({ crate }) => crate), [], missed.length
    ? `the canvas lint does not reach the color paths of ${missed.map(({ crate }) => crate).join(', ')}: a platform power planted at ${missed[0].file}:${missed[0].line} is no finding\n${describeRun(missed[0].run)}`
    : '');
});
