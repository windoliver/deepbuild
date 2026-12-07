import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const BASE = '17595a62f5acf9040837b71d43bae0378b709319';
export const REFERENCE_MACS = ['Mac15,12', 'Mac17,10'];
export const blocked = (why) => assert.fail(`BLOCKED: ${why}`);
export const scratch = (name) => mkdtempSync(join(tmpdir(), `deep-4382-${name}-`));
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

export function cleanGitEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return env;
}

export const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3, env: cleanGitEnv() });

export function lockPackages(text) {
  return text.split('[[package]]').slice(1).map((block) => ({
    name: block.match(/^name = "([^"]+)"/m)?.[1],
    version: block.match(/^version = "([^"]+)"/m)?.[1],
    dependencies: [...(block.match(/^dependencies = \[([\s\S]*?)\]/m)?.[1] ?? '').matchAll(/"([^" ]+)[^"]*"/g)].map((m) => m[1]),
  }));
}

export function retiredPackages(packages) {
  return packages.filter(({ name, version }) => name.startsWith('gpui-') || name === 'gpui'
    || (name === 'wgpu' && version.startsWith('29.')) || (name === 'cocoa' && /^0\.2[56]\./.test(version))
    || (name === 'objc2' && version.startsWith('0.5.')) || name === 'cosmic-text'
    || (name === 'taffy' && version.startsWith('0.13.')) || name === 'resvg')
    .map(({ name, version }) => `${name}@${version}`);
}

export function retiredVendorFolders(names) {
  return names.filter((name) => name.startsWith('gpui-') || name === 'gpui' || name === 'accesskit_macos' || name === 'resvg');
}

export function retiredPatches(configText) {
  return [...configText.matchAll(/^\s*([A-Za-z0-9_-]+)\s*=\s*\{[^}]*path\s*=\s*"vendor\/([^"]+)"/gm)]
    .filter(([, , folder]) => retiredVendorFolders([folder]).length).map(([, name]) => name);
}

function cargoExecutable(args, target, env = process.env) {
  const result = spawnSync('cargo', [...args, '--message-format=json'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3, env, timeout: 5_400_000 });
  if (result.error || result.status !== 0) blocked(`cargo ${args.join(' ')} failed: ${result.error?.message ?? result.stderr.trim().split('\n').filter((line) => /error/.test(line)).slice(0, 6).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === target && message.executable);
  if (!artifact) blocked(`cargo ${args.join(' ')} built no ${target} executable`);
  return artifact.executable;
}

const built = new Map();
const once = (key, make) => { if (!built.has(key)) built.set(key, make()); return built.get(key); };

export const releaseApp = () => once('app', () => cargoExecutable(['build', '--release', '--locked', '-p', 'deep-app', '--bin', 'deep-app'], 'deep-app'));
export const replica = () => once('replica', () => cargoExecutable(['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-replica'], 'deep-replica'));
export const plantedReplica = () => once('planted', () => cargoExecutable(['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-replica', '--features', 'env-plants'], 'deep-replica'));

export function runReplica(binary, args, { plant } = {}) {
  const out = scratch('replica');
  const env = { ...process.env, HOME: join(out, 'home') };
  if (plant) env.DEEP_SHELL_PLANT = plant;
  const result = spawnSync(binary, [...args, '--out', out], { encoding: 'utf8', env, timeout: 600_000, maxBuffer: 1024 ** 3 });
  const read = (name) => { try { return JSON.parse(readFileSync(join(out, name), 'utf8')); } catch { return undefined; } };
  return { status: result.status ?? result.signal, stderr: result.stderr ?? '', out, read };
}

export function machine() {
  return { ...fingerprint(), load: loadavg()[0] };
}

export function coldStartMs(argv, env = {}) {
  return new Promise((done, fail) => {
    const started = performance.now();
    const child = spawn(argv[0], argv.slice(1), { env: { ...process.env, ...env, DEEP_APP_EXIT_AFTER_FIRST_FRAME: '1' }, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let ms = null;
    const timer = setTimeout(() => { child.kill(); setTimeout(() => child.kill('SIGKILL'), 5000).unref(); }, 30000);
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (ms === null && /first-frame-ms /.test(stderr)) ms = performance.now() - started;
    });
    child.on('error', fail);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (ms === null) fail(Error(`no first-frame-ms line: ${stderr.slice(-600)}`));
      else if (code !== 0 || signal) fail(Error(`ended with ${signal ?? `exit code ${code}`} after its first frame: ${stderr.slice(-600)}`));
      else done(ms);
    });
  });
}

function cpuAndRss(pid) {
  const ps = spawnSync('ps', ['-o', 'time=,rss=', '-p', String(pid)], { encoding: 'utf8' });
  const [time, rss] = ps.stdout.trim().split(/\s+/);
  if (ps.status !== 0 || !time || !rss) throw Error(`pid ${pid} is not running`);
  const [days, clock] = time.includes('-') ? time.split('-') : ['0', time];
  return { cpu: Number(days) * 86400 + clock.split(':').map(Number).reduce((total, part) => total * 60 + part, 0), rssBytes: Number(rss) * 1024 };
}

export async function idleReading(argv, { settleMs = 5000, windowMs = 20000 } = {}) {
  const child = spawn(argv[0], argv.slice(1), { stdio: 'ignore' });
  const exited = new Promise((done) => { child.on('exit', done); });
  try {
    await sleep(settleMs);
    const start = cpuAndRss(child.pid);
    await sleep(windowMs);
    const end = cpuAndRss(child.pid);
    if (child.exitCode !== null || child.signalCode !== null) throw Error('the program exited during the idle window');
    return { cpuPercent: ((end.cpu - start.cpu) / (windowMs / 1000)) * 100, rssBytes: end.rssBytes };
  } finally {
    child.kill();
    await exited;
  }
}

export async function fiveAfterWarmUp(once) {
  await once();
  const runs = [];
  const idle = [];
  const loads = [];
  for (let k = 0; k < 5; k += 1) {
    const start = loadavg()[0];
    const mark = idleMark();
    runs.push(await once());
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
  }
  return { runs, idle, loads };
}

export function judgeOnModel(t, model, { limit, runs, idle, loads }, what) {
  const box = fingerprint();
  if (box.model !== model) return t.skip(`BLOCKED: ${what} is judged on ${model}; this Mac is ${box.model}`);
  const result = judgeLimit({ limit, runs, fingerprint: box, loads, idle });
  t.diagnostic(`${what}: ${runs.map((run) => run.toFixed(3)).join(', ')} against ${limit} on ${box.model}, thermal ${box.thermalState}, idle ${JSON.stringify(idle)}: ${result.status}`);
  if (result.status === 'BLOCKED') blocked(result.reason);
  if (result.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${result.reason}; this is not a pass`);
  assert.equal(result.status, 'PASS', `${what} reads ${runs.join(', ')} against ${limit}: ${result.reason}`);
}

export function strippedBytes(binary) {
  const copy = join(scratch('strip'), 'deep-app');
  execFileSync('cp', [binary, copy]);
  const strip = spawnSync('strip', [copy], { encoding: 'utf8' });
  if (strip.status !== 0) blocked(`strip failed: ${strip.stderr}`);
  return readFileSync(copy).length;
}

export function cleanReleaseBuildSeconds(commit) {
  const tree = scratch(`tree-${commit.slice(0, 8)}`);
  const archive = spawnSync('sh', ['-c', `git archive ${commit} | tar -x -C "$0"`, tree], { cwd: root, env: cleanGitEnv(), encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (archive.status !== 0) blocked(`git archive ${commit} failed: ${archive.stderr}`);
  const env = { ...cleanGitEnv(), CARGO_TARGET_DIR: join(tree, 'target') };
  const started = performance.now();
  const result = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-app', '--bin', 'deep-app'], { cwd: tree, env, encoding: 'utf8', timeout: 7_200_000, maxBuffer: 1024 ** 3 });
  const seconds = (performance.now() - started) / 1000;
  if (result.status !== 0) blocked(`a clean release build of deep-app at ${commit} failed: ${result.stderr.trim().split('\n').slice(-4).join(' | ')}`);
  assert.ok(existsSync(join(tree, 'target', 'release', 'deep-app')), `the clean build at ${commit} left no target/release/deep-app`);
  return seconds;
}
