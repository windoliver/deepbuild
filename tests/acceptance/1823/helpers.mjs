import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KIND, REGISTRY, cleanFindings, isObject, parsed, refusalFindings, registryRows, repliesOf } from './judges.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const blocked = (text) => Error(`BLOCKED: ${text}`);
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const supplied = process.env.DEEP_BIN_DIR;
const binDir = supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied);
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

const built = new Set();
export function binary(name) {
  const path = join(binDir, name);
  if (supplied === undefined && !built.has(name)) {
    const env = {
      ...process.env,
      CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
      CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
      ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env.PATH ?? ''}` } : {}),
    };
    delete env.CARGO_TARGET_DIR;
    const run = spawnSync('cargo', ['build', '--locked', '--bin', name], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.error || run.status !== 0) throw blocked(`cargo build --locked --bin ${name} failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
    built.add(name);
  }
  try {
    accessSync(path, constants.X_OK);
  } catch {
    throw blocked(`${name} is missing or not executable (${supplied === undefined ? 'target/debug' : 'DEEP_BIN_DIR'})`);
  }
  return path;
}

const ANSWER_MS = 2 * 60_000;
const YOUR_SHELL = { pid: 3002, start: 3_000 };

function answered(bin, calls, what) {
  const evidence = mkdtempSync(join(tmpdir(), 'da1823-'));
  const scenario = {
    evidence,
    sessions: {},
    processes: [{ pid: 1, ppid: 0, start: 0 }, { ...YOUR_SHELL, ppid: 1 }],
    panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs: Object.fromEntries(calls.filter((call) => typeof call.doc === 'string').map((call) => [call.doc, { panel: 'main' }])),
    calls,
  };
  let run;
  try {
    run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, maxBuffer: 1 << 28, timeout: ANSWER_MS, killSignal: 'SIGKILL' });
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
  if (run.error?.code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: deep-show run gave no answer to ${what} within ${ANSWER_MS / 60_000} minutes and was stopped`);
  if (run.error) throw blocked(`deep-show run didn't start for ${what}: ${run.error.message}`);
  const end = run.stdout.indexOf(0x0a);
  const line = end < 0 ? run.stdout : run.stdout.subarray(0, end);
  const answer = parsed(line);
  const said = line.toString('utf8').slice(0, 800);
  assert.ok(!(run.status === 2 && isObject(answer) && answer.code === 'seal_refused'), `this build's seal is refused, so it checks no document and lists no registry: ${said}`);
  if (run.status !== 0) throw blocked(`deep-show run ended ${run.status ?? run.signal} on ${what}: ${said} ${run.stderr.toString('utf8').trim().slice(-600)}`);
  if (!isObject(answer) || answer.ok !== true) throw blocked(`deep-show run didn't take the scenario of ${what}: ${said}`);
  return repliesOf(line);
}

const CONSTRAINT = 'sway';
const OTHER_KIND = 'follow_path';
const rect = (id, x) => ({ id, kind: 'rect@1', name: `Rect ${id}`, order: `a${id}`, params: { box: [0, 0, 20, 20], paint: { fill: { role: 'ink' } } }, at: { pos: [x, 60, 0] } });
const film = (constraints) => ({
  format: 1, profile: 'film', title: 'A tail that follows through', description: 'A head, and the tail that should lag and settle behind it.', size: [640, 480], transport: { span: '1s' },
  items: { head: rect('head', 40), tail: rect('tail', 150) }, ...(constraints ? { constraints } : {}),
});
const DOCUMENTS = [
  film({ [CONSTRAINT]: { owner: 'tail', kind: KIND, bones: ['tail'] } }),
  film({ [CONSTRAINT]: { owner: 'tail', kind: OTHER_KIND, path: [[0, 0], [10, 0]], fraction: 0.5 } }),
  film(),
];

export function shownDocuments(bin) {
  const calls = DOCUMENTS.map((document, n) => ({ call: 'deep show', peer: YOUR_SHELL, doc: `01JB1823D0000000000000000${n + 1}`, document, include: ['issues'] }));
  const [chained, other, bare] = answered(bin, calls, 'deep show of the three documents').map(parsed);
  return { chained, other, bare };
}

export const refusalOf = (shown) => refusalFindings(shown.chained, CONSTRAINT, KIND, `the document whose constraint ${CONSTRAINT} on the item tail is a ${KIND}`);

export const controlsOf = (shown) => [
  ...cleanFindings(shown.other, `the same document with ${CONSTRAINT} a ${OTHER_KIND}, another of motion's kinds,`),
  ...cleanFindings(shown.bare, 'the same document without its constraint'),
];

export const constraintRows = (bin) => registryRows(answered(bin, [{ call: 'registries' }], 'registries')[0], REGISTRY);

const RECORDING = join(HERE, 'merge-base-registry.json');
export const PROGRAM = ['crates', 'vendor', 'Cargo.toml', 'Cargo.lock'];
const BUILT_MERGE_BASE = 'DEEP_1823_BASE';

export function git(...args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const run = spawnSync('git', ['--no-optional-locks', ...args], { env, encoding: 'utf8', maxBuffer: 1 << 26 });
  return { status: run.status, out: String(run.stdout ?? '').trim() };
}

function builtMergeBase(base) {
  const path = resolve(process.env[BUILT_MERGE_BASE]);
  if (!existsSync(join(path, '.git'))) throw blocked(`${BUILT_MERGE_BASE} names no git checkout`);
  if (realpathSync(path) === realpathSync(REPO)) throw blocked(`${BUILT_MERGE_BASE} names the checkout under test: what it prints would be the change's`);
  const at = git('-C', path, 'rev-parse', 'HEAD');
  if (at.status !== 0 || at.out !== base) throw blocked(`the ${BUILT_MERGE_BASE} checkout is at ${at.out || 'no commit git can read'}, and this checkout's merge base with origin/main is ${base}`);
  const changed = git('-C', path, 'status', '--porcelain', '--untracked-files=no', '--', ...PROGRAM.filter((part) => existsSync(join(path, part))));
  if (changed.status !== 0 || changed.out !== '') throw blocked(`the ${BUILT_MERGE_BASE} checkout holds changed files, so it isn't the merge base's program: ${changed.out.split('\n').slice(0, 5).join('; ')}`);
  const bin = join(path, 'target', 'debug', 'deep-show');
  try {
    accessSync(bin, constants.X_OK);
  } catch {
    throw blocked(`the ${BUILT_MERGE_BASE} checkout holds no debug build of deep-show (cargo build --locked --bin deep-show, there)`);
  }
  return bin;
}

export function mergeBaseListing() {
  const found = git('-C', REPO, 'merge-base', 'HEAD', 'origin/main');
  if (found.status !== 0 || !found.out) throw blocked('git can\'t read this checkout\'s merge base with origin/main (git merge-base HEAD origin/main)');
  const base = found.out;
  if (process.env[BUILT_MERGE_BASE]) {
    const rows = constraintRows(builtMergeBase(base));
    if (rows.length !== 1) throw blocked(`the merge base's build (${base.slice(0, 9)}) lists ${rows.length} registries named ${REGISTRY}`);
    return { bytes: rows[0], from: `printed now by the merge base's build at ${base.slice(0, 9)}` };
  }
  const recording = parsed(readFileSync(RECORDING));
  if (!isObject(recording) || typeof recording.listing !== 'string' || sha256(Buffer.from(recording.listing, 'utf8')) !== recording.sha256) throw Error('INVALID: this suite\'s recording of the merge base\'s listing can\'t be read, or its bytes aren\'t the ones it recorded');
  const sameProgram = recording.commit === base || git('-C', REPO, 'diff', '--quiet', String(recording.commit), base, '--', ...PROGRAM).status === 0;
  if (!sameProgram) throw blocked(`the merge base's listing was recorded at ${String(recording.commit).slice(0, 9)}, and this checkout's merge base ${base.slice(0, 9)} holds another program; name a built merge base with ${BUILT_MERGE_BASE}`);
  return { bytes: Buffer.from(recording.listing, 'utf8'), from: `recorded from the merge base's build at ${String(recording.commit).slice(0, 9)}` };
}
