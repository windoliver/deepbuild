import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { holder, release, take } from '../3507/lease.mjs';
import { writeJson } from './fixtures.mjs';
import { EVIDENCE, RECORD, recordedFramesProblems, settle } from './judge.mjs';

if (globalThis.__vitest_worker__ !== undefined) throw Error('BLOCKED: tests/acceptance/3524/ holds node:test files, run with `node --test <file>`, one at a time; vitest loaded this one, and nothing of it was run');

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const SUITE_484 = 'tests/acceptance/484';
export const COUNTED_DISPATCH = 'counted-dispatch.test.ts';
export const NOT_PASSING_ON_THE_MERGE_BASE = ['forest.test.ts', 'taste.test.ts'];
export const RECORDING = join(HERE, 'merge-base-frames.json');
const RUN_MS = 5 * 60_000;
const ORBIT_MS = 8 * 60_000;

export const blocked = (text) => assert.fail(`BLOCKED: ${text}`);
export const inconclusive = (text) => assert.fail(`INCONCLUSIVE: ${text}; this is not a pass`);
const brief = (v, n = 1500) => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const quiet = (stderr) => String(stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating/.test(l)).join('\n').slice(-3000);
const executable = (path) => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
const benchmark = () => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href);

export function metalMac(what) {
  if (process.platform !== 'darwin') blocked(`${what} is read on the app's Metal device; this is ${process.platform}, with no GPU to draw on`);
}

export async function referenceMac(what) {
  metalMac(what);
  const { fingerprint, references } = await benchmark();
  const machine = fingerprint();
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) inconclusive(`${what} is read on a Mac of a reference model (${references.map((r) => r.name).join(' or ')}); this is ${machine.model ?? 'an unknown model'} (${machine.chip ?? 'unknown chip'}), where it is a reading`);
  return machine;
}

export const referenceMacs = async () => (await benchmark()).references;

export function childEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith('CLAUDE') || k.startsWith('CODEX') || k.startsWith('DEEP_') || k === 'AI_AGENT' || k === 'NODE_TEST_CONTEXT') continue;
    env[k] = v;
  }
  return { ...env, ...extra };
}
const buildEnv = () => ({ CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' });

export function tempDir(name) {
  const dir = mkdtempSync(join(tmpdir(), `deep-3524-${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

function child(command, args, input, timeoutMs, env) {
  return new Promise((done) => {
    const proc = spawn(command, args, { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'], timeout: timeoutMs, killSignal: 'SIGKILL' });
    const out = [];
    let err = '';
    proc.stdout.on('data', (d) => out.push(d));
    proc.stderr.setEncoding('utf8').on('data', (d) => { err = (err + d).slice(-3000); });
    proc.stdin.on('error', () => undefined);
    proc.once('error', (error) => done({ status: null, signal: error.message, stdout: '', stderr: err }));
    proc.once('close', (status, signal) => done({ status, signal, stdout: Buffer.concat(out).toString('utf8'), stderr: err }));
    proc.stdin.end(input);
  });
}

export async function underLease(what, body) {
  const got = take(process.pid);
  if (!got.held) blocked(`${what} draws under the machine's GPU lease (~/.cache/deepbuild-gpu/lease), and ${got.why}; nothing was drawn`);
  try {
    const result = await body();
    if (holder() !== process.pid) blocked(`${what}: the machine's GPU lease was taken from this run while it drew, so what it read isn't under the lease`);
    return result;
  } finally { release(process.pid); }
}

export const ownDebug = () => join(process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target'), 'debug');
function found(path) {
  if (!executable(path)) blocked(`${path} is missing or not executable`);
  return path;
}
export function builtHere() {
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], { cwd: REPO, env: { ...process.env, ...buildEnv() }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error || run.status !== 0) blocked(`cargo build --locked --bin deep-gpu failed: ${run.error?.message ?? quiet(run.stderr)}`);
  return found(join(ownDebug(), 'deep-gpu'));
}
export function gpuBinary() {
  if (process.env.DEEP_BIN_DIR !== undefined) return found(join(resolve(process.env.DEEP_BIN_DIR), 'deep-gpu'));
  return builtHere();
}

export async function gpuRun(bin, out, calls, { planted = null, what = 'deep-gpu run', timeoutMs = RUN_MS } = {}) {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const run = await child(bin, args, `${JSON.stringify({ out, calls })}\n`, timeoutMs, childEnv());
  if (run.signal === 'SIGKILL') inconclusive(`${what} hadn't ended after ${Math.round(timeoutMs / 1000)} s and was stopped`);
  if (planted && run.status !== 0 && run.stdout.includes('"bad_input"')) blocked(`this build has no planted program \`${planted}\` to run (${what} answered ${run.stdout.trim().slice(0, 300)}), so the planted run wasn't made; that is not the planted program failing the check`);
  if (run.status !== 0) blocked(`${what} exited ${run.status ?? run.signal}; stdout: ${run.stdout.slice(0, 800)}; stderr: ${run.stderr.slice(-1500)}`);
  const lines = run.stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== 1) blocked(`${what} printed ${lines.length} lines, not one answer`);
  let answer;
  try { answer = JSON.parse(lines[0]); } catch (error) { blocked(`${what}'s answer isn't JSON: ${error.message}`); }
  if (answer.ok !== true) blocked(`${what} refused the scenario: ${brief(answer)}`);
  const replies = Array.isArray(answer.replies) ? answer.replies : [];
  if (replies.length !== calls.length) blocked(`${what} gave ${replies.length} replies to ${calls.length} calls`);
  for (const r of replies) {
    if (r?.code === 'unsupported_platform') blocked(`${what} reports unsupported_platform: there is no GPU to draw on`);
    if (r?.code !== undefined) blocked(`${what} refused a call: ${brief(r, 800)}`);
  }
  return replies;
}

export function wordsOf(out, reply, key, what) {
  const file = reply?.dispatches?.[0]?.read?.[key]?.file;
  if (typeof file !== 'string' || !existsSync(join(out, `${file}.u32`))) blocked(`${what}: the frame read back no ${key}: ${brief(reply, 600)}`);
  const bytes = readFileSync(join(out, `${file}.u32`));
  return new Uint32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

let loaded484;
export const fixtures484 = () => (loaded484 ??= import(pathToFileURL(join(REPO, SUITE_484, 'helpers.ts')).href));

export async function forestCall(dir, extra = {}) {
  const { forest, view3dCall, FOREST_SIZE, ORBIT } = await fixtures484();
  return view3dCall({ doc: writeJson(dir, 'forest', forest().doc), size: FOREST_SIZE, fps: ORBIT.fps, ...extra });
}

const hashesOf = (reply) => (Array.isArray(reply?.frames) ? reply.frames.map((f) => (typeof f?.pixel_hash === 'string' ? f.pixel_hash : null)) : []);

export async function forestAndCrowdFrames(bin, what) {
  const { crowdDoc, view3dCall, CROWD_SIZE, ORBIT } = await fixtures484();
  const dir = tempDir('frames');
  try {
    const [orbit] = await gpuRun(bin, dir.dir, [await forestCall(dir.dir, { frames: ORBIT.frames })], { what: `${what}: the forest's ${ORBIT.frames} frames`, timeoutMs: ORBIT_MS });
    const [still] = await gpuRun(bin, dir.dir, [view3dCall({ doc: crowdDoc(bin, dir.dir), size: CROWD_SIZE })], { what: `${what}: the crowd's frame` });
    return { forest: hashesOf(orbit), crowd: hashesOf(still) };
  } finally { dir.remove(); }
}

export function git(...args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const run = spawnSync('git', ['-C', REPO, ...args], { env, encoding: 'utf8', maxBuffer: 1 << 26 });
  return { status: run.status, out: String(run.stdout ?? '').trim() };
}
export function mergeBaseCommit() {
  const base = git('merge-base', 'HEAD', 'origin/main');
  if (base.status !== 0 || !base.out) blocked('git can\'t read this checkout\'s merge base with origin/main (git merge-base HEAD origin/main)');
  return base.out;
}
export function changedUnder(path) {
  const base = mergeBaseCommit();
  const tracked = git('diff', '--name-status', '--no-renames', base, '--', path);
  const untracked = git('ls-files', '--others', '--exclude-standard', '--', path);
  if (tracked.status !== 0 || untracked.status !== 0) blocked(`git can't compare ${path} with the merge base ${base}`);
  return { base, tracked: tracked.out, untracked: untracked.out };
}

const PROGRAM = ['crates', 'vendor', 'Cargo.toml', 'Cargo.lock'];

function builtMergeBase(base) {
  const path = resolve(process.env.DEEP_3524_BASE);
  if (!existsSync(join(path, '.git'))) blocked('DEEP_3524_BASE names no git checkout');
  if (realpathSync(path) === realpathSync(REPO)) blocked('DEEP_3524_BASE names the checkout under test: what it drew would be the change\'s');
  const at = spawnSync('git', ['-C', path, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  if (at.status !== 0 || at.stdout.trim() !== base) blocked(`the DEEP_3524_BASE checkout is at ${at.stdout.trim() || 'no commit git can read'}, and this checkout's merge base with origin/main is ${base}`);
  const changed = spawnSync('git', ['-C', path, 'status', '--porcelain', '--untracked-files=no', '--', ...PROGRAM.filter((p) => existsSync(join(path, p)))], { encoding: 'utf8' });
  if (changed.status !== 0 || changed.stdout.trim() !== '') blocked(`the DEEP_3524_BASE checkout holds changed files, so it isn't the merge base's program: ${changed.stdout.trim().split('\n').slice(0, 5).join('; ')}`);
  return found(join(path, 'target', 'debug', 'deep-gpu'));
}

export async function mergeBaseFrames(machine, tag) {
  const base = mergeBaseCommit();
  if (process.env.DEEP_3524_BASE) return { ...await forestAndCrowdFrames(builtMergeBase(base), `the merge base's build (${base.slice(0, 9)})`), from: `drawn now by the merge base's build at ${base.slice(0, 9)}` };
  let recording = null;
  try { recording = JSON.parse(readFileSync(RECORDING, 'utf8')); } catch { recording = null; }
  const sameProgram = recording?.commit === base || git('diff', '--quiet', String(recording?.commit), base, '--', ...PROGRAM).status === 0;
  settle(tag, recordedFramesProblems(recording, { machine, sameProgram, mergeBase: base }));
  return { forest: recording.forest.frames, crowd: recording.crowd.frames, from: `recorded from the merge base's build at ${recording.commit.slice(0, 9)}` };
}

export async function suiteRun(files, timeoutMs) {
  const vitest = join(REPO, 'node_modules', 'vitest', 'vitest.mjs');
  if (!existsSync(vitest)) blocked('vitest is not installed in this checkout (npm ci)');
  const cache = join(REPO, SUITE_484, 'node_modules');
  const hadCache = existsSync(cache);
  const dir = tempDir('suite');
  try {
    const report = join(dir.dir, 'report.json');
    const args = [vitest, 'run', '--root', SUITE_484, '--no-file-parallelism', '--reporter=json', '--outputFile', report, ...files];
    const run = await child(process.execPath, args, '', timeoutMs, childEnv(buildEnv()));
    if (run.signal === 'SIGKILL') inconclusive(`the run of ${SUITE_484}/ hadn't ended after ${Math.round(timeoutMs / 60_000)} minutes and was stopped`);
    let parsed = null;
    try { parsed = JSON.parse(readFileSync(report, 'utf8')); } catch { parsed = null; }
    const seconds = (parsed?.testResults ?? []).map((r) => `${String(r.name).split(`${SUITE_484}/`).pop()} ${Math.round((r.endTime - r.startTime) / 1000)} s`);
    return { exit: run.status, report: parsed, seconds };
  } finally {
    dir.remove();
    if (!hadCache) rmSync(cache, { recursive: true, force: true });
  }
}

export function suiteFiles() {
  const listed = git('ls-files', '--', SUITE_484);
  if (listed.status !== 0) blocked(`git can't list ${SUITE_484}/`);
  return listed.out.split('\n').filter((f) => f.endsWith('.test.ts')).map((f) => f.slice(SUITE_484.length + 1)).sort();
}

export function recordOfRounds() {
  const path = join(REPO, RECORD);
  if (!existsSync(path)) return null;
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch (error) { return `not JSON: ${error.message}`; }
}
export function evidenceBytes(file) {
  const path = join(REPO, EVIDENCE, file);
  try { return readFileSync(path); } catch { return null; }
}
export const commitsOfCheckout = () => ({
  head: git('rev-parse', 'HEAD').out,
  has: (commit) => git('cat-file', '-e', `${commit}^{commit}`).status === 0,
  ancestor: (older, newer) => git('merge-base', '--is-ancestor', older, newer).status === 0,
  onMain: (commit) => git('merge-base', '--is-ancestor', commit, 'origin/main').status === 0,
});
