import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const blocked = (why) => assert.fail(`BLOCKED: ${why}`);
export const scratch = (name) => mkdtempSync(join(tmpdir(), `deep-358r-${name}-`));
export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
export const WINDOW = { size: [1512, 982], scale: 2 };

const env = () => { const copy = { ...process.env }; delete copy.DISPLAY; delete copy.WAYLAND_DISPLAY; delete copy.CI; return copy; };

export function requireMacos() {
  if (process.platform !== 'darwin') blocked(`the check draws through macOS's text system and signs with codesign; this is ${process.platform}`);
}

const built = new Map();
function cargoExecutable(target, packages) {
  if (built.has(target)) return built.get(target);
  const argv = ['build', '--release', '--locked', ...packages, '--message-format=json'];
  const result = spawnSync('cargo', argv, { cwd: root, env: env(), encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (result.error || result.status !== 0) blocked(`cargo ${argv.slice(0, -1).join(' ')} failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === target && message.executable);
  if (!artifact) blocked(`cargo built no ${target} executable`);
  built.set(target, artifact.executable);
  return artifact.executable;
}

export const appWithRuntime = () => cargoExecutable('deep-app', ['-p', 'deep-panel-runtime', '-p', 'deep-app', '--features', 'deep-app/panel-check']);
export const runtimeBinary = () => cargoExecutable('deep-panel-runtime', ['-p', 'deep-panel-runtime']);

export function run(argv, { out } = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(argv[0], argv.slice(1), { cwd: root, env: env(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stdout.resume();
    child.stderr.on('data', (data) => { stderr += data; });
    child.on('error', (error) => resolve({ status: null, error, stderr, wallMs: performance.now() - started }));
    child.on('close', (status, signal) => {
      let output;
      if (out && existsSync(out)) { try { output = JSON.parse(readFileSync(out, 'utf8')); } catch { output = undefined; } }
      resolve({ status: status ?? signal, output, stderr, wallMs: performance.now() - started });
    });
  });
}

export function checkArgv(app, panel, { area, card, question, updates = 1, out, png, extra = [] }) {
  return [
    app, 'panel-check', '--panel', panel, '--origin', 'agent_built', '--window', WINDOW.size.join('x'), '--scale', String(WINDOW.scale),
    '--panel-area', area.join(','), ...(card ? ['--card', card.join(','), '--question', question] : []),
    '--updates', String(updates), '--out', out, ...(png ? ['--png', png] : []), ...extra,
  ];
}

export function serve(argv) {
  const child = spawn(argv[0], [...argv.slice(1), '--serve'], { cwd: root, env: env(), stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-4000); });
  child.stdin.on('error', () => {});
  const lines = createInterface({ input: child.stdout });
  const waiting = [], early = [];
  const exited = new Promise((resolve) => child.on('close', (status, signal) => { resolve(status ?? signal); for (const each of waiting.splice(0)) each(null); }));
  lines.on('line', (line) => {
    let value;
    try { value = JSON.parse(line); } catch { return; }
    if (waiting.length) waiting.shift()(value); else early.push(value);
  });
  const next = (ms = 60_000) => new Promise((resolve) => {
    if (early.length) { resolve(early.shift()); return; }
    const deliver = (value) => { clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => { waiting.splice(waiting.indexOf(deliver), 1); resolve(null); }, ms);
    waiting.push(deliver);
  });
  const finish = async () => {
    child.stdin.end();
    const stop = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }, 60_000);
    const status = await exited;
    clearTimeout(stop);
    return status;
  };
  const close = () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); return exited; };
  return { child, next, exited, finish, close, stderr: () => stderr, send: (command, ms) => { child.stdin.write(`${JSON.stringify(command)}\n`); return next(ms); } };
}

export function childPids(pid) {
  return spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number);
}

export function readSignature(path) {
  return {
    entitlements: spawnSync('codesign', ['-d', '--entitlements', '-', '--xml', path], { encoding: 'utf8' }).stdout,
    details: spawnSync('codesign', ['-d', '--verbose=4', path], { encoding: 'utf8' }).stderr,
    verified: spawnSync('codesign', ['--verify', '--strict', path], { encoding: 'utf8' }).status === 0,
  };
}

export function signedCopy(binary) {
  requireMacos();
  const copy = join(scratch('signed'), binary.split('/').pop());
  copyFileSync(binary, copy);
  const signed = spawnSync('codesign', ['-f', '-s', '-', '--options', 'runtime', copy], { encoding: 'utf8' });
  if (signed.status !== 0) blocked(`codesign failed: ${signed.stderr}`);
  return copy;
}
