import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const here = fileURLToPath(new URL('./', import.meta.url));
export const blocked = (why) => assert.fail(`BLOCKED: ${why}`);

export const scratch = (name) => mkdtempSync(join(tmpdir(), `deep-4375-${name}-`));

let built;
export function runtimeBinary() {
  if (built) return built;
  const result = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-panel-runtime', '--message-format=json'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (result.error || result.status !== 0) blocked(`cargo build --release --locked -p deep-panel-runtime failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-panel-runtime' && message.executable);
  if (!artifact) blocked('cargo built no deep-panel-runtime executable');
  built = artifact.executable;
  return built;
}

let app;
export function appWithRuntime() {
  if (app) return app;
  const result = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-panel-runtime', '-p', 'deep-app', '--features', 'deep-app/panel-check', '--message-format=json'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (result.error || result.status !== 0) blocked(`cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-app' && message.executable);
  if (!artifact) blocked('cargo built no deep-app executable');
  app = artifact.executable;
  return app;
}

export function childPids(pid) {
  return spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number);
}

export function serve(argv) {
  const child = spawn(argv[0], [...argv.slice(1), '--serve'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout });
  const seen = [];
  const waiters = [];
  lines.on('line', (line) => {
    let value;
    try { value = JSON.parse(line); } catch { return; }
    const at = { value, ms: performance.now() };
    const waiter = waiters.findIndex(({ match }) => match(value));
    if (waiter === -1) seen.push(at); else waiters.splice(waiter, 1)[0].resolve(at);
  });
  const exited = new Promise((resolve) => child.on('close', (status, signal) => resolve(status ?? signal)));
  const next = (match, ms = 15_000) => {
    const early = seen.findIndex(({ value }) => match(value));
    if (early !== -1) return Promise.resolve(seen.splice(early, 1)[0]);
    return new Promise((resolve) => {
      const entry = { match, resolve };
      waiters.push(entry);
      setTimeout(() => { const at = waiters.indexOf(entry); if (at !== -1) { waiters.splice(at, 1); resolve(null); } }, ms);
    });
  };
  const send = (command) => { child.stdin.write(`${JSON.stringify(command)}\n`); return performance.now(); };
  const close = async () => { child.stdin.end(); if (child.exitCode === null) child.kill('SIGTERM'); await exited; };
  return { child, next, send, close };
}

export function signedWithoutJit(binary) {
  if (process.platform !== 'darwin') blocked(`the hardened runtime is macOS's, not ${process.platform}'s`);
  const copy = join(scratch('signed'), binary.split('/').pop());
  copyFileSync(binary, copy);
  const signed = spawnSync('codesign', ['-f', '-s', '-', '--options', 'runtime', copy], { encoding: 'utf8' });
  if (signed.status !== 0) blocked(`codesign failed: ${signed.stderr}`);
  const entitlements = spawnSync('codesign', ['-d', '--entitlements', '-', '--xml', copy], { encoding: 'utf8' });
  assert.doesNotMatch(entitlements.stdout, /allow-jit|allow-unsigned-executable-memory|disable-executable-page-protection/);
  return copy;
}

export function runJson(argv, out, { timeoutMs = 300_000 } = {}) {
  const started = performance.now();
  const result = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 1024 ** 3 });
  const wallMs = performance.now() - started;
  let output;
  try { output = JSON.parse(readFileSync(out, 'utf8')); } catch { output = undefined; }
  return { status: result.status ?? result.signal, stderr: result.stderr ?? '', output, wallMs };
}

export function peakRssBytes(argv) {
  const result = spawnSync('/usr/bin/time', ['-l', ...argv], { encoding: 'utf8', timeout: 300_000, maxBuffer: 1024 ** 3 });
  assert.equal(result.status, 0, `${argv.join(' ')} exited ${result.status ?? result.signal}: ${result.stderr.slice(-800)}`);
  const bytes = Number(result.stderr.match(/^\s*(\d+)\s+maximum resident set size\s*$/m)?.[1]);
  assert.ok(Number.isSafeInteger(bytes) && bytes > 0, `no peak RSS in ${result.stderr.slice(-400)}`);
  return bytes;
}

export function percentile(samples, percent) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil((sorted.length * percent) / 100) - 1];
}

export const nodeCount = (node) => 1 + (node?.children ?? []).reduce((sum, child) => sum + nodeCount(child), 0);
export const textsOf = (node) => [...(node?.text !== undefined ? [node.text] : []), ...(node?.children ?? []).flatMap(textsOf)];

export function machine() {
  const read = (...argv) => spawnSync(argv[0], argv.slice(1), { encoding: 'utf8' }).stdout?.trim() ?? '';
  return {
    model: read('sysctl', '-n', 'hw.model'),
    power: /'AC Power'/.test(read('pmset', '-g', 'ps')) ? 'ac' : 'battery',
    thermal: ['nominal', 'fair', 'serious', 'critical'][Number(read('osascript', '-l', 'JavaScript', '-e', 'ObjC.import("Foundation"); $.NSProcessInfo.processInfo.thermalState'))] ?? null,
    load: loadavg()[0],
    cores: availableParallelism(),
  };
}

export function writeJson(dir, name, value) {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
