import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const MINUTE = 60_000;
const made = [];

function blocked(why) {
  throw new Error(`BLOCKED: ${why}`);
}

function inconclusive(why) {
  throw new Error(`INCONCLUSIVE: ${why}`);
}

function scratchFolder() {
  const folder = mkdtempSync(join(tmpdir(), 'deep-1995-ac2-b-'));
  made.push(folder);
  return folder;
}

export function removeScratchFolders() {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
}

function toolEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return { ...env, PATH: [process.env.PATH ?? '/usr/bin:/bin', join(homedir(), '.cargo/bin')].join(delimiter), CARGO_TERM_COLOR: 'never' };
}

function runTool(command, args, minutes, input) {
  const ran = spawnSync(command, args, { cwd: ROOT, env: toolEnv(), input, encoding: 'utf8', maxBuffer: 1 << 28, timeout: minutes * MINUTE, killSignal: 'SIGKILL' });
  if (ran.error?.code === 'ETIMEDOUT') inconclusive(`${command} ${args[0]} was stopped after ${minutes} minutes`);
  if (ran.error) blocked(`${command} did not run: ${ran.error.message}`);
  return ran;
}

function builtDeepGpu() {
  const args = ['build', '--locked', '--bin', 'deep-gpu'];
  const cargo = runTool('cargo', args, 90);
  if (cargo.status !== 0) blocked(`cargo ${args.join(' ')} failed, so the probe never ran:\n${String(cargo.stderr).slice(-3000)}`);
  const built = join(process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target'), 'debug', 'deep-gpu');
  if (!existsSync(built)) blocked(`cargo ${args.join(' ')} left no deep-gpu in its target folder`);
  const copy = join(scratchFolder(), 'deep-gpu');
  copyFileSync(built, copy);
  return copy;
}

export function probeEntryOf(glb, name) {
  const folder = scratchFolder();
  const file = join(folder, name);
  writeFileSync(file, glb);
  const sha = createHash('sha256').update(glb).digest('hex');
  const scenario = { out: scratchFolder(), calls: [{ call: 'probe', files: { [sha]: file } }] };
  const ran = runTool(builtDeepGpu(), ['run', '--backend', 'noop'], 30, `${JSON.stringify(scenario)}\n`);
  const lines = String(ran.stdout ?? '').split('\n').filter((line) => line !== '');
  let answer;
  try {
    answer = JSON.parse(lines[0] ?? '');
  } catch {
    answer = undefined;
  }
  if (ran.status !== 0 || lines.length !== 1 || answer?.ok !== true) {
    throw new Error(`deep-gpu run --backend noop crashed or refused the probe call (${ran.signal ?? `exit ${ran.status}`}): ${String(ran.stdout).slice(0, 1500)} ${String(ran.stderr).slice(-1500)}`);
  }
  const entry = answer.replies?.[0]?.probes?.find((probe) => probe?.sha256 === sha);
  if (!entry) throw new Error(`the probe call gave no entry for ${name}: ${JSON.stringify(answer.replies?.[0]).slice(0, 1500)}`);
  return entry;
}
