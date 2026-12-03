import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));

export const CRATES = ['deep-canvas', 'deep-canvas-scene3d', 'deep-scene3d-render', 'deep-codecs', 'deep-gpu-layer'];

export const withHomeAsTilde = (text) => String(text ?? '').split(homedir()).join('~');

export function runUnderBuildGrant(command, { cwd, env = {} }) {
  const result = spawnSync(process.execPath, [join(root, 'scripts/throttle.mjs'), 'build', '--wait', '30', '--', ...command], {
    cwd,
    encoding: 'utf8',
    timeout: 3_600_000,
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...env },
  });
  return { status: result.status, signal: result.signal, stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error };
}

export function describeRun(result, tail = 40) {
  const last = (text) => withHomeAsTilde(text).split('\n').slice(-tail).join('\n');
  return `exit ${result.status}${result.signal ? ` (${result.signal})` : ''}\nstdout (last ${tail} lines):\n${last(result.stdout)}\nstderr (last ${tail} lines):\n${last(result.stderr)}${result.error ? `\nerror: ${withHomeAsTilde(result.error.message)}` : ''}`;
}

export function assertTheRunWasGranted(result) {
  assert.ok(!result.error, `BLOCKED: the throttled command did not start\n${describeRun(result)}`);
  assert.notEqual(result.status, 3, `INCONCLUSIVE: no build grant came within 30 minutes, so nothing was checked\n${describeRun(result)}`);
  assert.doesNotMatch(result.stdout, /^BLOCKED throttle:/m, `BLOCKED: the throttle could not run the command\n${describeRun(result)}`);
}

export function runCanvasLint(checkout) {
  return runUnderBuildGrant([process.execPath, join(root, 'scripts/canvas-lint.mjs'), '--root', checkout], { cwd: checkout, env: { CARGO_TARGET_DIR: join(root, 'target') } });
}

export const lintLines = (stdout) => stdout.split('\n').map((line) => line.match(/^(FAIL|INVALID|BLOCKED|PASS) canvas-lint: (.*)$/)).filter(Boolean).map(([, state, message]) => ({ state, message }));

export function crateOfFinding(message) {
  return CRATES.find((name) => message.startsWith(`crates/${name}/`) || message.startsWith(`${name} `)) ?? CRATES.find((name) => message.includes(`crates/${name}/`)) ?? null;
}

export const knownFailureKey = (state, message) => `${state} canvas-lint: ${message}`.replace(/^(FAIL|BLOCKED|INVALID|INCONCLUSIVE) /, '').replace(/(\.\w+):\d+(?::\d+)?/g, '$1');
