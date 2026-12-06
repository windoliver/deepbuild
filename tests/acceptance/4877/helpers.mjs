import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const KIT = join(REPO, 'packages/conformance/dist/bin.js');
export const PLAYER = join(REPO, 'packages/conformance/dist/gate-play.js');
export const CORPUS = join(REPO, 'packages/conformance/fixtures/gate');
export const CASE = 'mode-hub-killed';
export const AC = { 1: 'AC1 #4877.1c128f09', 2: 'AC2 #4877.58d43912' };
const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
const BUILT = [
  ['packages/conformance/dist/bin.js', 'npm run build --workspaces'],
  ['packages/conformance/dist/gate-play.js', 'npm run build --workspaces'],
  ['packages/cli/dist/main.js', 'npm run build --workspaces'],
  ['target/debug/deep-hook', 'cargo build -p deep-hook'],
  ['target/debug/deep-evidence', 'cargo build -p deep-evidence'],
  ['target/debug/deep-js-list', 'cargo build -p deep-js-list'],
];

export function inconclusive(reason) {
  assert.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function blocked(reason) {
  assert.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export function requireReferenceMac() {
  let model = null;
  try { model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim(); } catch {}
  if (process.platform !== 'darwin' || !REFERENCE_MODELS.includes(model)) inconclusive(`the criterion is read on a reference Mac (${REFERENCE_MODELS.join(', ')}); this is ${process.platform} ${model}`);
  return model;
}

export function requireBuilt() {
  const missing = BUILT.filter(([path]) => !existsSync(join(REPO, path)));
  if (missing.length) blocked(`not built: ${missing.map(([path, how]) => `${path} (${how})`).join(', ')}`);
}

export const manifest = () => JSON.parse(readFileSync(join(CORPUS, 'manifest.json'), 'utf8'));

export const load = () => loadavg().map((v) => v.toFixed(1)).join(' ');

export function shortTemp(prefix) {
  return realpathSync(mkdtempSync(join('/tmp', prefix)));
}

export function removeTemp(dir) {
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

export function kitEnv(tmp) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'NODE_OPTIONS' && !key.startsWith('NODE_TEST')) env[key] = value;
  mkdirSync(join(tmp, 'h'), { recursive: true });
  return { ...env, HOME: join(tmp, 'h'), TMPDIR: tmp };
}
