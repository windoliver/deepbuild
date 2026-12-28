import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const CHECKOUT = resolve(HERE, '../../..');
export const AC3 = '#1997.8a4b28f2';
export const ARM64 = 'aarch64-apple-darwin';
export const X86_64 = 'x86_64-apple-darwin';
export const WASM32 = 'wasm32-unknown-unknown';
export const ROWS = 276;

const TARGET = 'target/acceptance-1997-redraft-ac3-b';
const COPY = `${TARGET}/probe`;
const NAME = 'acceptance-1997-ac3b-probe';
const FROM_PROBE = '../../../../crates/';
const FROM_COPY = '../../../crates/';
const tail = (text, n = 3000) => String(text ?? '').slice(-n);

function layProbeCopy() {
  const put = (path, text) => {
    const to = join(CHECKOUT, COPY, path);
    mkdirSync(dirname(to), { recursive: true });
    if (!existsSync(to) || readFileSync(to, 'utf8') !== text) writeFileSync(to, text);
  };
  const manifest = readFileSync(join(HERE, 'probe/Cargo.toml'), 'utf8');
  if (!manifest.includes(FROM_PROBE)) return `BLOCKED: probe/Cargo.toml names no crate under ${FROM_PROBE}`;
  put('Cargo.toml', manifest.replaceAll(FROM_PROBE, FROM_COPY));
  for (const file of ['src/lib.rs', 'src/main.rs']) put(file, readFileSync(join(HERE, 'probe', file), 'utf8'));
  if (!existsSync(join(CHECKOUT, COPY, 'Cargo.lock'))) put('Cargo.lock', readFileSync(join(CHECKOUT, 'Cargo.lock'), 'utf8'));
  return null;
}

export function crossBuildUnavailable() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return `this is ${process.platform} ${process.arch}, not an arm64 Mac that runs x86_64 under Rosetta 2`;
  const installed = spawnSync('rustup', ['target', 'list', '--installed'], { cwd: CHECKOUT, encoding: 'utf8' });
  if (installed.error) return `rustup did not run: ${installed.error.message}`;
  const targets = installed.stdout.split('\n').map((line) => line.trim());
  const missing = [ARM64, X86_64, WASM32].filter((target) => !targets.includes(target));
  if (missing.length) return `the pinned toolchain has no ${missing.join(', ')} target (rustup target add ${missing.join(' ')})`;
  if (spawnSync('arch', ['-x86_64', '/usr/bin/true']).status !== 0) return 'Rosetta 2 does not run an x86_64 binary here';
  return null;
}

let built = null;
export function buildProbeForThreeTargets() {
  if (built) return built;
  const unavailable = crossBuildUnavailable();
  if (unavailable) return (built = { stopped: `INCONCLUSIVE: ${unavailable}` });
  let laid;
  try {
    laid = layProbeCopy();
  } catch (error) {
    laid = `BLOCKED: the probe could not be laid under ${COPY}: ${error.message}`;
  }
  if (laid) return (built = { stopped: laid });
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  for (const key of Object.keys(env)) if (/^(RUSTFLAGS|CARGO_ENCODED_RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS|CARGO_TARGET_DIR)$/.test(key)) delete env[key];
  const cargo = ['cargo', 'build', '--release', '--quiet', '--manifest-path', `${COPY}/Cargo.toml`, '--target-dir', TARGET, '--target', ARM64, '--target', X86_64, '--target', WASM32];
  const r = spawnSync(process.execPath, ['scripts/throttle.mjs', 'build', '--wait', '60', '--', ...cargo], { cwd: CHECKOUT, env, encoding: 'utf8', timeout: 4_800_000, maxBuffer: 1 << 26 });
  const said = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.error) return (built = { stopped: `BLOCKED: ${cargo.join(' ')} under the throttle did not run: ${r.error.message}` });
  if (/INCONCLUSIVE no grant/.test(said)) return (built = { stopped: `INCONCLUSIVE: the throttle gave no build grant: ${tail(said, 600)}` });
  if (r.status !== 0) return (built = { stopped: `BLOCKED: the probe does not build for ${ARM64}, ${X86_64} and ${WASM32} (${cargo.join(' ')} exited ${r.status}):\n${tail(said)}` });
  const out = (target, file) => join(CHECKOUT, TARGET, target, 'release', file);
  return (built = { arm64: out(ARM64, NAME), x86_64: out(X86_64, NAME), wasm32: out(WASM32, 'acceptance_1997_ac3b_probe.wasm') });
}

function tableFromBinary(binary, prefix = []) {
  const r = spawnSync(prefix[0] ?? binary, [...prefix.slice(1), ...(prefix.length ? [binary] : [])], { encoding: 'utf8', timeout: 600_000, maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0) assert.fail(`BLOCKED: ${[...prefix, binary].join(' ')} exited ${r.status ?? r.signal}: ${r.error?.message ?? tail(r.stderr)}`);
  return r.stdout;
}

function tableFromWasmWithNoImports(file) {
  const { exports } = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(file)), {});
  const ptr = exports.table_ptr(), len = exports.table_len();
  return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(exports.memory.buffer, ptr, len));
}

export function tablesOnThreeArchitectures() {
  const made = buildProbeForThreeTargets();
  if (made.stopped) assert.fail(made.stopped);
  return {
    arm64: tableFromBinary(made.arm64),
    x86_64: tableFromBinary(made.x86_64, ['arch', '-x86_64']),
    wasm32: tableFromWasmWithNoImports(made.wasm32),
  };
}

export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

export function firstRowThatDiffers(a, b) {
  const left = a.split('\n'), right = b.split('\n');
  const k = left.findIndex((line, i) => line !== right[i]);
  return k < 0 ? null : `row ${k + 1}: ${left[k]} | ${right[k]}`;
}
