import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { canvasLint, copyCheckout, lintLines, readText, tidy } from './helpers.mjs';

const COLOR_PATHS = {
  'deep-canvas': 'crates/deep-canvas/src/color.rs',
  'deep-canvas-scene3d': 'crates/deep-canvas-scene3d/src/sky.rs',
  'deep-scene3d-render': 'crates/deep-scene3d-render/src/backdrop.rs',
  'deep-codecs': 'crates/deep-codecs/src/maps.rs',
  'deep-gpu-layer': 'crates/deep-gpu-layer/src/golden.rs',
};

const POWER = '    ((c + 0.055) / 1.055).powf(2.4)';
const PLANT = ['', 'pub fn planted_platform_decode(c: f64) -> f64 {', POWER, '}', ''];

test('#1997.8a4b28f2 the canvas lint reaches the color paths in deep-canvas, deep-canvas-scene3d, deep-scene3d-render, deep-codecs and deep-gpu-layer: a platform power planted in each is a finding naming its file and line', () => {
  const copy = copyCheckout();
  try {
    const missed = [];
    const shown = [];
    for (const [crate, path] of Object.entries(COLOR_PATHS)) {
      const original = readText(copy, path);
      const line = original.split('\n').length - 1 + PLANT.indexOf(POWER) + 1;
      writeFileSync(join(copy, path), original + PLANT.join('\n'));
      const run = canvasLint(copy);
      writeFileSync(join(copy, path), original);
      const lines = lintLines(run.stdout);
      const blocked = lines.filter(({ state }) => state === 'BLOCKED');
      if (blocked.length) assert.fail(`BLOCKED: the canvas lint could not run with the plant in ${crate} (exit ${run.status})\n${tidy(blocked.map(({ line: text }) => text).join('\n'))}\n${tidy(run.stderr).slice(-2000)}`);
      const named = lines.filter(({ message }) => message.includes(path));
      shown.push(`${crate}, planted at ${path}:${line}: ${named.length ? tidy(named.map(({ line: text }) => text).join(' | ')) : 'no line names the file'}`);
      if (!named.some(({ state, message }) => state === 'FAIL' && message.startsWith(`${path}:${line}:`) && /powf/.test(message))) missed.push(`${crate} (${path}:${line})`);
    }
    if (missed.length) assert.fail(`the canvas lint finds no platform power planted in ${missed.join(', ')}\n${shown.join('\n')}`);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});
