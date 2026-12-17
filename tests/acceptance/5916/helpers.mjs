import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const BUILD_MS = 3_600_000;
const RUN_MS = 600_000;
export const FLICKS = 705_600_000;
const DOC_ID = '01JD5916D00000000000000001';
const SESSION = 'sess-alpha';
const GALLERY = join(REPO, 'crates', 'deep-show', 'gallery');

const made = [];
function scratch(prefix) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  made.push(dir);
  return dir;
}
export function removeScratch() {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function childEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|CLAUDE|DEEP_)/.test(key) && !/PLANT/.test(key)) env[key] = value;
  return { ...env, NO_COLOR: '1', CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
}

let show;
export function deepShow() {
  if (show) return show;
  const args = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], {
    cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 28,
    timeout: BUILD_MS, // deadline: a hung build fails the file instead of holding the lane
  });
  assert.equal(r.status, 0, `BLOCKED: cargo ${args.join(' ')} did not build: ${(r.stderr ?? r.error?.message ?? '').slice(-3000)}`);
  const dir = scratch('deep-5916-bin-');
  show = join(dir, 'deep-show');
  copyFileSync(join(TARGET, 'debug', 'deep-show'), show);
  return show;
}

export function potterDrivingOutlinePoint() {
  const doc = JSON.parse(readFileSync(join(GALLERY, 'scene3d_02_potter.json'), 'utf8'));
  delete doc.drivers.rise;
  doc.drivers.swell = { target: 'items/vase/params/outline/2/0', expr: '0.27 + 0.1 * h', vars: { h: 'game.height' } };
  return doc;
}

function storeWithProgram() {
  const root = scratch('deep-5916-store-');
  const bytes = readFileSync(join(GALLERY, 'scene3d_02_potter.wasm'));
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  return root;
}

export const pulls = (n) => Array.from({ length: n }, (_, k) => ({ t: Math.round((k + 0.5) * FLICKS), seq: k, control: 'pull', value: 1, writer: 'you', player: 1 }));

export function evalCall(t, paths, track) {
  return { call: 'eval', doc: DOC_ID, t, paths, ...(track ? { track } : {}) };
}

export function presentThen(document, calls) {
  const evidence = storeWithProgram();
  const scenario = {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1000 }],
    panels: { main: { rect: [0, 0, 1200, 800] } },
    docs: { [DOC_ID]: { panel: 'main' } },
    calls: [{ call: 'deep_show', session: SESSION, doc: DOC_ID, document, include: ['issues'] }, ...calls],
  };
  const r = spawnSync(deepShow(), ['run'], {
    input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 28, env: childEnv(),
    timeout: RUN_MS, // deadline: a hung deep-show run fails the test instead of holding the lane
  });
  assert.equal(r.status, 0, `deep-show run exits 0: ${(r.stderr ?? r.error?.message ?? '').slice(-3000)}`);
  const replies = JSON.parse(r.stdout).replies;
  assert.ok(Array.isArray(replies) && replies.length === calls.length + 1, `one reply per call: ${r.stdout.slice(0, 3000)}`);
  return replies;
}

export function outlineIssues(reply) {
  return (reply.issues ?? []).filter((i) => JSON.stringify(i).includes('items/vase/params/outline'));
}

export const shown = (v) => JSON.stringify(v).slice(0, 3000);
