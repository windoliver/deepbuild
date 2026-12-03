import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const CHECKOUT = resolve(HERE, '../../..');
export const AC3 = '#1997.8a4b28f2';

const TARGET_DIR = 'target/acceptance-1997-redraft-ac3';
const COPY = `${TARGET_DIR}/table`;
const NAME = 'acceptance-1997-redraft-ac3-table';
const TARGETS = { arm64: 'aarch64-apple-darwin', x86_64: 'x86_64-apple-darwin', wasm32: 'wasm32-unknown-unknown' };
const tail = (text, n = 3000) => String(text ?? '').slice(-n);

function cargoEnv() {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  for (const key of Object.keys(env)) if (/^(RUSTFLAGS|CARGO_ENCODED_RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS)$/.test(key)) delete env[key];
  const rustup = '/opt/homebrew/opt/rustup/bin';
  if (existsSync(rustup) && !String(env.PATH).split(':').includes(rustup)) env.PATH = `${rustup}:${env.PATH}`;
  return env;
}

function layTableCopy() {
  const to = join(CHECKOUT, COPY);
  mkdirSync(join(to, 'src'), { recursive: true });
  const manifest = readFileSync(join(HERE, 'table/Cargo.toml'), 'utf8');
  writeIfChanged(join(to, 'Cargo.toml'), manifest.replaceAll('path = "../../../../crates/', 'path = "../../../crates/'));
  for (const file of ['lib.rs', 'main.rs']) writeIfChanged(join(to, 'src', file), readFileSync(join(HERE, 'table/src', file), 'utf8'));
  if (!existsSync(join(to, 'Cargo.lock'))) cpSync(join(CHECKOUT, 'Cargo.lock'), join(to, 'Cargo.lock'));
}

function writeIfChanged(path, text) {
  if (!existsSync(path) || readFileSync(path, 'utf8') !== text) writeFileSync(path, text);
}

function buildUnderThrottle(arch) {
  const kind = arch === 'wasm32' ? ['--lib'] : ['--bin', NAME];
  const cargo = ['cargo', 'build', '--release', '--quiet', '--manifest-path', `${COPY}/Cargo.toml`, '--target-dir', TARGET_DIR, '--target', TARGETS[arch], ...kind];
  const r = spawnSync(process.execPath, ['scripts/throttle.mjs', 'build', '--wait', '60', '--', ...cargo], {
    cwd: CHECKOUT, env: cargoEnv(), encoding: 'utf8', timeout: 5_400_000, maxBuffer: 1 << 26,
  });
  const said = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (/INCONCLUSIVE no grant/.test(said)) assert.fail(`INCONCLUSIVE: the throttle gave no build grant for the ${arch} table: ${tail(said, 800)}`);
  if (r.error) assert.fail(`BLOCKED: the ${arch} build did not run: ${r.error.message}`);
  if (r.status !== 0) assert.fail(`BLOCKED: the table does not build for ${TARGETS[arch]} (exit ${r.status}):\n${tail(said)}`);
}

function runNative(arch) {
  const binary = join(CHECKOUT, TARGET_DIR, TARGETS[arch], 'release', NAME);
  if (!existsSync(binary)) assert.fail(`BLOCKED: the ${arch} build left no ${binary.replace(CHECKOUT, '')}`);
  const command = arch === 'x86_64' ? ['arch', ['-x86_64', binary]] : [binary, []];
  const r = spawnSync(command[0], command[1], { cwd: CHECKOUT, encoding: 'utf8', timeout: 600_000, maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0) assert.fail(`BLOCKED: the ${arch} table did not run (${r.error?.message ?? `exit ${r.status}`}): ${tail(r.stderr, 800)}`);
  return r.stdout;
}

function runWasm() {
  const file = join(CHECKOUT, TARGET_DIR, TARGETS.wasm32, 'release', `${NAME.replaceAll('-', '_')}.wasm`);
  if (!existsSync(file)) assert.fail(`BLOCKED: the wasm32 build left no ${file.replace(CHECKOUT, '')}`);
  const module = new WebAssembly.Module(readFileSync(file));
  const imports = WebAssembly.Module.imports(module);
  if (imports.length) assert.fail(`BLOCKED: the wasm32 table imports ${imports.map((i) => `${i.module}.${i.name}`).join(', ')}, so it cannot run with nothing given`);
  const { exports } = new WebAssembly.Instance(module, {});
  const at = exports.acceptance_table_ptr();
  const length = exports.acceptance_table_len();
  return new TextDecoder().decode(new Uint8Array(exports.memory.buffer, at, length));
}

export function tableOn(arch) {
  layTableCopy();
  buildUnderThrottle(arch);
  const text = arch === 'wasm32' ? runWasm() : runNative(arch);
  const [head, ...rest] = text.replace(/\n$/, '').split('\n');
  let said;
  try {
    said = JSON.parse(head);
  } catch {
    assert.fail(`BLOCKED: the ${arch} table printed no head line: ${head.slice(0, 200)}`);
  }
  return { arch, ran: said.arch, rows: rest, count: said.rows };
}

export function hashOfResults(rows) {
  return createHash('sha256').update(`${rows.join('\n')}\n`).digest('hex');
}

export function firstDifferingRow(a, b) {
  const at = a.rows.findIndex((row, i) => row !== b.rows[i]);
  if (at === -1) return a.rows.length === b.rows.length ? null : `row ${Math.min(a.rows.length, b.rows.length) + 1}: one table is longer`;
  const [definition, name] = a.rows[at].split('\t');
  return `${definition} ${name}: ${a.arch} gives ${a.rows[at].split('\t')[2]}, ${b.arch} gives ${String(b.rows[at]).split('\t')[2]}`;
}
