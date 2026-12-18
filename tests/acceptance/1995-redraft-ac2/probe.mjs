import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const MINUTE = 60_000;

function toolEnv() {
  const env = { ...process.env, CARGO_TERM_COLOR: 'never' };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return env;
}

function blocked(why) {
  throw new Error(`BLOCKED: ${why}`);
}

function builtDeepGpu(folder) {
  const cargo = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], { cwd: ROOT, env: toolEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 90 * MINUTE });
  if (cargo.error || cargo.status !== 0) blocked(`cargo build --bin deep-gpu failed, so the probe never ran: ${cargo.error?.message ?? String(cargo.stderr).trim().slice(-3000)}`);
  const made = join(process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target'), 'debug', 'deep-gpu');
  if (!existsSync(made)) blocked('cargo build left no deep-gpu in its target folder');
  const copy = join(folder, 'deep-gpu');
  copyFileSync(made, copy);
  return copy;
}

export function probeEntryFor(glb, name) {
  const folder = mkdtempSync(join(tmpdir(), 'deep-1995-ac2-'));
  try {
    const file = join(folder, `${name}.glb`);
    writeFileSync(file, glb);
    const sha = createHash('sha256').update(glb).digest('hex');
    const input = `${JSON.stringify({ out: folder, calls: [{ call: 'probe', files: { [sha]: file } }] })}\n`;
    const ran = spawnSync(builtDeepGpu(folder), ['run', '--backend', 'noop'], { cwd: ROOT, env: toolEnv(), input, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 10 * MINUTE });
    const lines = String(ran.stdout ?? '').split('\n').filter(Boolean);
    let answer;
    try {
      answer = JSON.parse(lines[0] ?? '');
    } catch {
      answer = undefined;
    }
    assert.ok(ran.status === 0 && answer?.ok === true && Array.isArray(answer.replies?.[0]?.probes),
      `deep-gpu run --backend noop crashed or refused the probe call (${ran.signal ?? `exit ${ran.status}`}): ${String(ran.stdout).slice(0, 1500)} ${String(ran.stderr).slice(-1500)}`);
    const entry = answer.replies[0].probes.find((probe) => probe?.sha256 === sha);
    assert.ok(entry && typeof entry === 'object', `the probe gave no entry for ${name}.glb: ${JSON.stringify(answer.replies[0]).slice(0, 1500)}`);
    return entry;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export function eightInfluenceRefusalProblems(entry) {
  const shown = JSON.stringify(entry).slice(0, 1200);
  const errors = Array.isArray(entry?.errors) ? entry.errors.map(String) : [];
  const refused = typeof entry?.code === 'string' && entry.code !== '' && errors.length > 0;
  if (!refused) return [`the probe admitted the 8-influence file rather than refusing it: ${shown}`];
  const said = [String(entry.what ?? ''), ...errors].join(' | ');
  const problems = [];
  if (!/\b(JOINTS_1|WEIGHTS_1)\b/.test(`${entry.path ?? ''} ${said}`)) problems.push(`the refusal names neither JOINTS_1 nor WEIGHTS_1: ${shown}`);
  if (!/(?<![\d.])8(?![\d.])/.test(said)) problems.push(`the refusal doesn't name the count 8: ${shown}`);
  return problems;
}
