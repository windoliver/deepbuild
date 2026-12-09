import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const FILES = [
  'crates/deep-canvas-marks/src/animator.rs',
  'crates/deep-canvas-marks/src/data.rs',
  'crates/deep-canvas-motion/src/held.rs',
  'crates/deep-canvas-effects/src/chrome_fx.rs',
  'crates/deep-canvas-effects/src/interp.rs',
];

const CRATES = ['deep-canvas-marks', 'deep-canvas-motion', 'deep-canvas-effects'];

const homeless = (text) => text.split(homedir()).join('~');

function canvasLintOfCheckout() {
  const run = spawnSync(process.execPath, [join(ROOT, 'scripts/throttle.mjs'), 'build', '--wait', '120', '--', process.execPath, join(ROOT, 'scripts/canvas-lint.mjs'), '--root', ROOT], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  const lines = (run.stdout ?? '').split('\n').map((line) => /^(FAIL|INVALID|BLOCKED|PASS) canvas-lint: (.*)$/.exec(line)).filter(Boolean);
  return { run, lines: lines.map(([line, state, message]) => ({ line, state, message })) };
}

test('#2138 criterion 7: the canvas lint reports no disallowed float method in animator.rs, data.rs, held.rs, chrome_fx.rs or interp.rs', () => {
  const { run, lines } = canvasLintOfCheckout();
  const blocked = lines.filter(({ state, message }) => (state === 'BLOCKED' || state === 'INVALID') && CRATES.some((name) => message.includes(name)));
  if (blocked.length || !lines.length) assert.fail(`BLOCKED: the canvas lint gave no reading of this checkout (exit ${run.status})\n${homeless(blocked.map(({ line }) => line).join('\n') || run.stdout)}\n${homeless(run.stderr ?? '').slice(-2000)}`);
  const found = lines.filter(({ state, message }) => state === 'FAIL' && /disallowed/i.test(message) && FILES.some((file) => message.includes(file)));
  assert.equal(found.length, 0, `${found.length} disallowed float methods in the five files:\n${homeless(found.map(({ line }) => line).join('\n'))}`);
});
